import { randomUUID } from 'crypto';
import type {
  ClassLevel,
  CurriculumWorkflowStatus,
  LicenceStatus,
  Medium,
  SourceCitation,
} from '@/types/domain';
import { getServerEnv, isSupabaseAdminConfigured } from '@/config/env';
import { computeDeterministicEmbedding } from '@/lib/ai/embeddings';
import { isAutoSubject } from '@/lib/ai/grade-scope';
import { filterPermittedSources, type GroundedSourceCandidate } from '@/lib/ai/grounding';
import {
  assertLocalDevDatabaseFallback,
  supabaseRestFetch,
} from '@/lib/database/supabase';
import { validatePdfPayload } from '@/lib/storage/media';
import {
  BadRequestError,
  NotFoundError,
  ServiceUnavailableError,
} from '@/lib/security/api-response';
import { logServerEvent } from '@/lib/security/logger';
import { TEXTBOOK_CATALOGUE_SEED, type TextbookCatalogueRow } from './data';
import {
  getBundledChunksForClassLevel,
  getBundledClasses1To7AllChunks,
  getBundledClasses9To12AllChunks,
  getBundledClass10AllChunks,
  isBilingualStemKnowledgeSubject,
  resetKnowledgeBankCache,
  resolveSubjectMedium,
  scoreBilingualTextMatch,
} from './knowledge-bank';

export interface CurriculumChunkRecord extends GroundedSourceCandidate {
  id: string;
  subjectName: string;
  content: string;
  embedding?: number[];
}

export interface ExtractedChapterSummary {
  chapterTitle: string;
  pageNumber: number;
  topics: string[];
  learningObjective: string;
}

export interface CurriculumIngestionReport {
  documentId: string;
  fileName: string;
  sizeBytes: number;
  pageCount: number;
  missingPages: number[];
  ocrWarnings: string[];
  extractedChapters: ExtractedChapterSummary[];
  stagedChunkCount: number;
}

const VALID_TRANSITIONS: Record<CurriculumWorkflowStatus, CurriculumWorkflowStatus[]> = {
  draft: ['processing', 'archived'],
  processing: ['review_required', 'draft'],
  review_required: ['approved', 'draft', 'archived'],
  approved: ['published', 'review_required', 'archived'],
  published: ['archived'],
  archived: ['draft'],
};

const localCatalogue: TextbookCatalogueRow[] = [];
const localChunks: CurriculumChunkRecord[] = [];
const localIngestionReports = new Map<string, CurriculumIngestionReport>();
const CHUNK_CACHE_TTL_MS = 5 * 60 * 1000;
const supabaseChunkCache = new Map<
  string,
  { expiresAt: number; chunks: CurriculumChunkRecord[] }
>();

function seedLocalCurriculum(): void {
  if (localCatalogue.length > 0) return;

  localCatalogue.push(
    {
      id: '11111111-1111-4111-8111-111111111101',
      classLevel: '8',
      mediumLabel: 'English',
      subject: 'Mathematics (Pilot Open Sample)',
      editionYear: '2026-27',
      workflowStatus: 'published',
      licenceStatus: 'cleared',
      sourceNote: 'Open-licence pilot sample cleared for grounded AI retrieval',
    },
    ...TEXTBOOK_CATALOGUE_SEED,
  );

  localChunks.push(
    {
      id: '22222222-2222-4222-8222-222222222201',
      sourceDocumentId: '11111111-1111-4111-8111-111111111101',
      textbookTitle: 'TN State Board Class 8 Mathematics (Open Pilot)',
      edition: '2026-27',
      chapterTitle: 'Algebra — Algebraic Identities',
      pageNumber: 45,
      licenceStatus: 'cleared',
      workflowStatus: 'published',
      boardCode: 'TN_STATE',
      academicYear: '2026-27',
      classLevel: '8',
      medium: 'english',
      subjectName: 'Mathematics',
      content:
        'Standard algebraic identity: (a + b)^2 = a^2 + 2ab + b^2. Geometric verification splits a square of side (a + b) into four areas: a^2, ab, ab, and b^2.',
    },
    {
      id: '22222222-2222-4222-8222-222222222202',
      sourceDocumentId: '11111111-1111-4111-8111-111111111102',
      textbookTitle: 'TN State Board Class 8 Science (Unverified Draft)',
      edition: '2026-27',
      chapterTitle: 'Plant Kingdom & Photosynthesis',
      pageNumber: 42,
      licenceStatus: 'pending_verification',
      workflowStatus: 'review_required',
      boardCode: 'TN_STATE',
      academicYear: '2026-27',
      classLevel: '8',
      medium: 'english',
      subjectName: 'Science',
      content:
        'Unverified draft sample; must not be retrieved or cited until licenceStatus is cleared and workflowStatus is published.',
    },
  );
}

function assertLocalModeAllowed(): void {
  const env = getServerEnv();
  if (env.nodeEnv === 'production') {
    throw new ServiceUnavailableError('Curriculum database is not configured for production.');
  }
}

export async function listCatalogueRows(classFilter?: ClassLevel): Promise<TextbookCatalogueRow[]> {
  if (isSupabaseAdminConfigured()) {
    const query = classFilter
      ? `source_documents?select=*&class_level=eq.${encodeURIComponent(classFilter)}&order=created_at.desc`
      : 'source_documents?select=*&order=created_at.desc';
    const res = await supabaseRestFetch<
      Array<{
        id: string;
        class_level: ClassLevel;
        medium: Medium;
        subject_name: string;
        edition: string;
        workflow_status: CurriculumWorkflowStatus;
        licence_status: LicenceStatus;
        source_url?: string;
      }>
    >(query, { method: 'GET', useServiceRole: true });

    if (Array.isArray(res.data)) {
      return res.data.map((row) => ({
        id: row.id,
        classLevel: row.class_level,
        mediumLabel: row.medium === 'tamil' ? 'Tamil' : 'English',
        subject: row.subject_name,
        editionYear: row.edition,
        workflowStatus: row.workflow_status,
        licenceStatus: row.licence_status,
        sourceNote: row.source_url || 'Awaiting source verification',
      }));
    }
  }

  assertLocalModeAllowed();
  seedLocalCurriculum();
  return classFilter ? localCatalogue.filter((r) => r.classLevel === classFilter) : [...localCatalogue];
}

export async function createCatalogueDraft(
  input: {
    classLevel: ClassLevel;
    medium: Medium;
    subject: string;
    editionYear: string;
    sourceUrl: string;
  },
  actorUserId: string,
  requestId: string,
): Promise<TextbookCatalogueRow> {
  if (isSupabaseAdminConfigured()) {
    const id = randomUUID();
    const docRes = await supabaseRestFetch('source_documents', {
      method: 'POST',
      useServiceRole: true,
      body: {
        id,
        board_code: 'TN_STATE',
        academic_year: input.editionYear,
        class_level: input.classLevel,
        medium: input.medium,
        subject_name: input.subject,
        edition: input.editionYear,
        source_url: input.sourceUrl || null,
        licence_status: 'pending_verification',
        workflow_status: 'draft',
      },
    });
    if (docRes.status >= 400) {
      throw new ServiceUnavailableError('Unable to create curriculum draft in Supabase.');
    }
    await supabaseRestFetch('audit_logs', {
      method: 'POST',
      useServiceRole: true,
      body: {
        actor_user_id: actorUserId,
        action: 'curriculum.draft_created',
        resource_type: 'source_documents',
        resource_id: id,
        metadata: input,
      },
    }).catch(() => undefined);

    return {
      id,
      classLevel: input.classLevel,
      mediumLabel: input.medium === 'tamil' ? 'Tamil' : 'English',
      subject: input.subject,
      editionYear: input.editionYear,
      workflowStatus: 'draft',
      licenceStatus: 'pending_verification',
      sourceNote: input.sourceUrl || 'Draft awaiting rights verification',
    };
  }

  assertLocalModeAllowed();
  seedLocalCurriculum();

  const row: TextbookCatalogueRow = {
    id: `cat-${randomUUID().slice(0, 8)}`,
    classLevel: input.classLevel,
    mediumLabel: input.medium === 'tamil' ? 'Tamil' : 'English',
    subject: input.subject,
    editionYear: input.editionYear,
    workflowStatus: 'draft',
    licenceStatus: 'pending_verification',
    sourceNote: input.sourceUrl || 'Draft awaiting rights verification',
  };
  localCatalogue.unshift(row);
  logServerEvent('info', 'curriculum.draft_created', { requestId, actorUserId, id: row.id });
  return row;
}

export async function transitionCatalogueWorkflow(
  documentId: string,
  input: {
    workflowStatus: CurriculumWorkflowStatus;
    licenceStatus?: LicenceStatus;
    decisionNotes?: string;
  },
  reviewerUserId: string,
  requestId: string,
): Promise<TextbookCatalogueRow> {
  if (isSupabaseAdminConfigured()) {
    const existingRes = await supabaseRestFetch<
      Array<{
        id: string;
        class_level: ClassLevel;
        medium: Medium;
        subject_name: string;
        edition: string;
        workflow_status: CurriculumWorkflowStatus;
        licence_status: LicenceStatus;
        source_url?: string | null;
      }>
    >(`source_documents?select=*&id=eq.${encodeURIComponent(documentId)}&limit=1`, {
      method: 'GET',
      useServiceRole: true,
    });
    const existing = existingRes.data?.[0];
    if (!existing) {
      throw new NotFoundError('Curriculum entry not found.');
    }

    const nextLicence = input.licenceStatus ?? existing.licence_status;
    if (input.workflowStatus === 'published' && nextLicence !== 'cleared') {
      throw new BadRequestError(
        'Cannot publish curriculum content until licence_status is verified as cleared.',
      );
    }

    if (
      existing.workflow_status !== input.workflowStatus &&
      !VALID_TRANSITIONS[existing.workflow_status].includes(input.workflowStatus)
    ) {
      throw new BadRequestError(
        `Invalid workflow transition from ${existing.workflow_status} to ${input.workflowStatus}.`,
      );
    }

    const docRes = await supabaseRestFetch(
      `source_documents?id=eq.${encodeURIComponent(documentId)}`,
      {
        method: 'PATCH',
        useServiceRole: true,
        body: {
          workflow_status: input.workflowStatus,
          licence_status: nextLicence,
        },
      },
    );
    if (docRes.status >= 400) {
      throw new ServiceUnavailableError('Unable to update curriculum workflow status in Supabase.');
    }

    const chunkPatchRes = await supabaseRestFetch(
      `curriculum_chunks?source_document_id=eq.${encodeURIComponent(documentId)}`,
      {
        method: 'PATCH',
        useServiceRole: true,
        body: {
          workflow_status: input.workflowStatus,
          licence_status: nextLicence,
        },
      },
    );
    if (chunkPatchRes.status >= 400) {
      logServerEvent('warn', 'curriculum.chunks_sync_failed', {
        requestId,
        documentId,
        status: chunkPatchRes.status,
      });
    }

    await supabaseRestFetch('curriculum_approvals', {
      method: 'POST',
      useServiceRole: true,
      body: {
        source_document_id: documentId,
        reviewer_user_id: reviewerUserId,
        from_status: existing.workflow_status,
        to_status: input.workflowStatus,
        decision_notes: input.decisionNotes ?? null,
      },
    }).catch(() => undefined);

    logServerEvent('info', 'curriculum.workflow_transitioned', {
      requestId,
      documentId,
      reviewerUserId,
      workflowStatus: input.workflowStatus,
      licenceStatus: nextLicence,
      provider: 'supabase',
    });

    return {
      id: existing.id,
      classLevel: existing.class_level,
      mediumLabel: existing.medium === 'tamil' ? 'Tamil' : 'English',
      subject: existing.subject_name,
      editionYear: existing.edition,
      workflowStatus: input.workflowStatus,
      licenceStatus: nextLicence,
      sourceNote: input.decisionNotes || existing.source_url || 'Status updated',
    };
  }

  assertLocalModeAllowed();
  seedLocalCurriculum();

  const row = localCatalogue.find((r) => r.id === documentId);
  if (!row) {
    throw new NotFoundError('Curriculum entry not found.');
  }

  const nextLicence = input.licenceStatus ?? row.licenceStatus;
  if (input.workflowStatus === 'published' && nextLicence !== 'cleared') {
    throw new BadRequestError(
      'Cannot publish curriculum content until licence_status is verified as cleared.',
    );
  }

  if (
    row.workflowStatus !== input.workflowStatus &&
    !VALID_TRANSITIONS[row.workflowStatus].includes(input.workflowStatus)
  ) {
    throw new BadRequestError(
      `Invalid workflow transition from ${row.workflowStatus} to ${input.workflowStatus}.`,
    );
  }

  row.workflowStatus = input.workflowStatus;
  row.licenceStatus = nextLicence;
  if (input.decisionNotes) {
    row.sourceNote = input.decisionNotes;
  }

  for (const chunk of localChunks) {
    if (chunk.sourceDocumentId === documentId) {
      chunk.workflowStatus = row.workflowStatus;
      chunk.licenceStatus = row.licenceStatus;
    }
  }

  logServerEvent('info', 'curriculum.workflow_transitioned', {
    requestId,
    documentId,
    reviewerUserId,
    workflowStatus: row.workflowStatus,
    licenceStatus: row.licenceStatus,
  });

  return row;
}

export async function uploadAndProcessCurriculumPdf(
  input: {
    classLevel: ClassLevel;
    medium: Medium;
    subject: string;
    editionYear: string;
    subjectGroup?: string;
    sourceUrl?: string;
    fileName: string;
    base64Pdf: string;
    extractedPages?: Array<{
      pageNumber: number;
      chapterTitle: string;
      topics: string[];
      learningObjective?: string;
      text: string;
    }>;
  },
  actorUserId: string,
  requestId: string,
): Promise<{ row: TextbookCatalogueRow; report: CurriculumIngestionReport }> {
  const bytes = validatePdfPayload(input.base64Pdf);

  const pages =
    input.extractedPages && input.extractedPages.length > 0
      ? input.extractedPages
      : [
          {
            pageNumber: 1,
            chapterTitle: `${input.subject} — Unit 1`,
            topics: ['Core concepts & definitions'],
            learningObjective: `Understand foundational ${input.subject} concepts for Class ${input.classLevel}`,
            text: Buffer.from(bytes)
              .toString('utf8')
              .replace(/[^\x20-\x7E\n]/g, ' ')
              .slice(0, 1200)
              .trim(),
          },
        ];

  const seenPages = new Set(pages.map((p) => p.pageNumber));
  const maxPage = Math.max(...pages.map((p) => p.pageNumber), 1);
  const missingPages: number[] = [];
  for (let p = 1; p <= maxPage; p += 1) {
    if (!seenPages.has(p)) {
      missingPages.push(p);
    }
  }

  const ocrWarnings: string[] = [];
  if (missingPages.length > 0) {
    ocrWarnings.push(`Missing page numbers detected: ${missingPages.join(', ')}`);
  }
  for (const page of pages) {
    if (page.text.trim().length < 25) {
      ocrWarnings.push(
        `Low OCR text density on page ${page.pageNumber} (${page.chapterTitle}); manual reviewer check required.`,
      );
    }
  }

  const documentId = isSupabaseAdminConfigured()
    ? randomUUID()
    : `cat-${randomUUID().slice(0, 8)}`;

  const extractedChapters: ExtractedChapterSummary[] = pages.map((page) => ({
    chapterTitle: page.chapterTitle,
    pageNumber: page.pageNumber,
    topics: page.topics.length > 0 ? page.topics : ['General concepts'],
    learningObjective:
      page.learningObjective || `Master ${page.chapterTitle} (${input.subject})`,
  }));

  // Uploaded PDFs ALWAYS enter review_required + pending_verification (never auto-published)
  const row: TextbookCatalogueRow = {
    id: documentId,
    classLevel: input.classLevel,
    mediumLabel: input.medium === 'tamil' ? 'Tamil' : 'English',
    subject: input.subjectGroup ? `${input.subject} (${input.subjectGroup})` : input.subject,
    editionYear: input.editionYear,
    workflowStatus: 'review_required',
    licenceStatus: 'pending_verification',
    sourceNote:
      input.sourceUrl ||
      `Private PDF "${input.fileName}" extracted (${pages.length} page(s)); awaiting rights & quality review`,
  };

  if (isSupabaseAdminConfigured()) {
    const docInsertRes = await supabaseRestFetch('source_documents', {
      method: 'POST',
      useServiceRole: true,
      body: {
        id: documentId,
        board_code: 'TN_STATE',
        academic_year: input.editionYear,
        class_level: input.classLevel,
        medium: input.medium,
        subject_name: input.subject,
        edition: input.editionYear,
        source_url: input.sourceUrl || null,
        licence_status: 'pending_verification',
        workflow_status: 'review_required',
      },
    });
    if (docInsertRes.status >= 400) {
      throw new ServiceUnavailableError('Unable to persist curriculum source document in Supabase.');
    }
    for (let idx = 0; idx < pages.length; idx += 1) {
      const page = pages[idx];
      const chunkRes = await supabaseRestFetch('curriculum_chunks', {
        method: 'POST',
        useServiceRole: true,
        body: {
          source_document_id: documentId,
          board_code: 'TN_STATE',
          academic_year: input.editionYear,
          class_level: input.classLevel,
          medium: input.medium,
          subject_name: input.subject,
          page_number: page.pageNumber,
          chunk_index: idx + 1,
          content: page.text,
          licence_status: 'pending_verification',
          workflow_status: 'review_required',
        },
      });
      if (chunkRes.status >= 400) {
        throw new ServiceUnavailableError('Unable to persist extracted curriculum chunks in Supabase.');
      }
    }
  } else {
    assertLocalModeAllowed();
    seedLocalCurriculum();
    localCatalogue.unshift(row);
    for (const page of pages) {
      localChunks.push({
        id: `chunk-${randomUUID().slice(0, 8)}`,
        sourceDocumentId: documentId,
        textbookTitle: `TN State Board Class ${input.classLevel} ${input.subject}`,
        edition: input.editionYear,
        chapterTitle: page.chapterTitle,
        pageNumber: page.pageNumber,
        licenceStatus: 'pending_verification',
        workflowStatus: 'review_required',
        boardCode: 'TN_STATE',
        academicYear: input.editionYear,
        classLevel: input.classLevel,
        medium: input.medium,
        subjectName: input.subject,
        content: page.text,
        embedding: computeDeterministicEmbedding(`${page.chapterTitle} ${page.text}`),
      });
    }
  }

  const report: CurriculumIngestionReport = {
    documentId,
    fileName: input.fileName,
    sizeBytes: bytes.byteLength,
    pageCount: pages.length,
    missingPages,
    ocrWarnings,
    extractedChapters,
    stagedChunkCount: pages.length,
  };
  localIngestionReports.set(documentId, report);

  logServerEvent('info', 'curriculum.pdf_ingested', {
    requestId,
    documentId,
    actorUserId,
    pageCount: pages.length,
    ocrWarningCount: ocrWarnings.length,
  });

  return { row, report };
}

export function getCurriculumIngestionReport(documentId: string): CurriculumIngestionReport | null {
  return localIngestionReports.get(documentId) ?? null;
}

export async function createNewTextbookEdition(
  documentId: string,
  input: { editionYear: string; archivePrevious: boolean },
  reviewerUserId: string,
  requestId: string,
): Promise<{ previousRow: TextbookCatalogueRow; newEditionRow: TextbookCatalogueRow }> {
  if (isSupabaseAdminConfigured()) {
    const prevRes = await supabaseRestFetch<
      Array<{
        id: string;
        board_code: string;
        class_level: ClassLevel;
        medium: Medium;
        subject_name: string;
        edition: string;
        workflow_status: CurriculumWorkflowStatus;
        licence_status: LicenceStatus;
        source_url?: string | null;
      }>
    >(`source_documents?select=*&id=eq.${encodeURIComponent(documentId)}&limit=1`, {
      method: 'GET',
      useServiceRole: true,
    });
    const prev = prevRes.data?.[0];
    if (!prev) {
      throw new NotFoundError('Original curriculum entry not found.');
    }
    if (prev.edition === input.editionYear) {
      throw new BadRequestError('New edition year must differ from the existing edition.');
    }

    let prevWorkflowStatus = prev.workflow_status;
    if (input.archivePrevious && prev.workflow_status === 'published') {
      prevWorkflowStatus = 'archived';
      await supabaseRestFetch(`source_documents?id=eq.${encodeURIComponent(prev.id)}`, {
        method: 'PATCH',
        useServiceRole: true,
        body: { workflow_status: 'archived' },
      });
      await supabaseRestFetch(`curriculum_chunks?source_document_id=eq.${encodeURIComponent(prev.id)}`, {
        method: 'PATCH',
        useServiceRole: true,
        body: { workflow_status: 'archived' },
      });
    }

    const newId = randomUUID();
    const insertRes = await supabaseRestFetch('source_documents', {
      method: 'POST',
      useServiceRole: true,
      body: {
        id: newId,
        board_code: prev.board_code || 'TN_STATE',
        academic_year: input.editionYear,
        class_level: prev.class_level,
        medium: prev.medium,
        subject_name: prev.subject_name,
        edition: input.editionYear,
        source_url: prev.source_url ?? null,
        licence_status: 'pending_verification',
        workflow_status: 'draft',
      },
    });
    if (insertRes.status >= 400) {
      throw new ServiceUnavailableError('Unable to create new textbook edition in Supabase.');
    }

    logServerEvent('info', 'curriculum.edition_created', {
      requestId,
      previousDocumentId: prev.id,
      newDocumentId: newId,
      editionYear: input.editionYear,
      reviewerUserId,
      provider: 'supabase',
    });

    return {
      previousRow: {
        id: prev.id,
        classLevel: prev.class_level,
        mediumLabel: prev.medium === 'tamil' ? 'Tamil' : 'English',
        subject: prev.subject_name,
        editionYear: prev.edition,
        workflowStatus: prevWorkflowStatus,
        licenceStatus: prev.licence_status,
        sourceNote: prev.source_url || 'Previous edition preserved',
      },
      newEditionRow: {
        id: newId,
        classLevel: prev.class_level,
        mediumLabel: prev.medium === 'tamil' ? 'Tamil' : 'English',
        subject: prev.subject_name,
        editionYear: input.editionYear,
        workflowStatus: 'draft',
        licenceStatus: 'pending_verification',
        sourceNote: `New edition (${input.editionYear}) branched from ${prev.edition}; old edition preserved.`,
      },
    };
  }

  assertLocalModeAllowed();
  seedLocalCurriculum();

  const previousRow = localCatalogue.find((r) => r.id === documentId);
  if (!previousRow) {
    throw new NotFoundError('Original curriculum entry not found.');
  }
  if (previousRow.editionYear === input.editionYear) {
    throw new BadRequestError('New edition year must differ from the existing edition.');
  }

  if (input.archivePrevious && previousRow.workflowStatus === 'published') {
    previousRow.workflowStatus = 'archived';
    for (const chunk of localChunks) {
      if (chunk.sourceDocumentId === previousRow.id) {
        chunk.workflowStatus = 'archived';
      }
    }
  }

  const newEditionRow: TextbookCatalogueRow = {
    id: `cat-${randomUUID().slice(0, 8)}`,
    classLevel: previousRow.classLevel,
    mediumLabel: previousRow.mediumLabel,
    subject: previousRow.subject,
    editionYear: input.editionYear,
    workflowStatus: 'draft',
    licenceStatus: 'pending_verification',
    sourceNote: `New edition (${input.editionYear}) branched from ${previousRow.editionYear}; old edition preserved.`,
  };
  localCatalogue.unshift(newEditionRow);

  logServerEvent('info', 'curriculum.edition_created', {
    requestId,
    previousDocumentId: previousRow.id,
    newDocumentId: newEditionRow.id,
    editionYear: input.editionYear,
    reviewerUserId,
  });

  return { previousRow, newEditionRow };
}

export async function retrievePermittedChunks(params: {
  boardCode: string;
  academicYear: string;
  classLevel: string;
  medium: Medium;
  subject: string;
  question: string;
  eligibleSubjects?: readonly string[];
}): Promise<{ chunks: CurriculumChunkRecord[]; citations: SourceCitation[] }> {
  const autoSubject = isAutoSubject(params.subject);
  const effectiveMedium = resolveSubjectMedium(params.subject, params.medium);
  const supportedBilingualClasses = new Set(['1', '2', '3', '4', '5', '6', '7', '8', '10']);
  const acceptBilingualStem =
    supportedBilingualClasses.has(params.classLevel) &&
    effectiveMedium === 'english' &&
    isBilingualStemKnowledgeSubject(params.subject);
  let candidates: CurriculumChunkRecord[] = [];
  const queryText = autoSubject ? params.question : `${params.subject} ${params.question}`;
  const localQueryEmbedding = computeDeterministicEmbedding(queryText);

  if (isSupabaseAdminConfigured()) {
    const cacheKey = autoSubject
      ? `${params.boardCode}|${params.academicYear}|${params.classLevel}|auto`
      : `${params.boardCode}|${params.academicYear}|${params.classLevel}|${effectiveMedium}|${params.subject.toLowerCase()}`;
    const cached = supabaseChunkCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      candidates = cached.chunks;
    } else {
      const mediumFilter =
        autoSubject || acceptBilingualStem
          ? `medium=in.(english,tamil)`
          : `medium=eq.${encodeURIComponent(effectiveMedium)}`;
      const subjectFilter = autoSubject
        ? ''
        : `&subject_name=eq.${encodeURIComponent(params.subject)}`;
      const res = await supabaseRestFetch<
        Array<{
          id: string;
          source_document_id: string;
          board_code: string;
          academic_year: string;
          class_level: string;
          medium: Medium;
          subject_name: string;
          page_number?: number;
          content: string;
          licence_status: LicenceStatus;
          workflow_status: CurriculumWorkflowStatus;
        }>
      >(
        `curriculum_chunks?select=*&board_code=eq.${encodeURIComponent(params.boardCode)}&academic_year=eq.${encodeURIComponent(params.academicYear)}&class_level=eq.${encodeURIComponent(params.classLevel)}&${mediumFilter}${subjectFilter}&workflow_status=eq.published&licence_status=eq.cleared&limit=500`,
        { method: 'GET', useServiceRole: true },
      );

      if (Array.isArray(res.data)) {
        candidates = res.data.map((c) => {
          const firstLine = c.content.split('\n')[0]?.trim() ?? '';
          const cleanChapterTitle =
            firstLine.length > 4 && firstLine.length <= 120
              ? firstLine
              : firstLine.length > 120
                ? `${firstLine.slice(0, 117)}...`
                : c.subject_name;
          return {
            id: c.id,
            sourceDocumentId: c.source_document_id,
            textbookTitle: `TN State Board Class ${c.class_level} ${c.subject_name}`,
            edition: c.academic_year,
            chapterTitle: cleanChapterTitle,
            pageNumber: c.page_number,
            licenceStatus: c.licence_status,
            workflowStatus: c.workflow_status,
            boardCode: c.board_code,
            academicYear: c.academic_year,
            classLevel: c.class_level,
            medium: c.medium,
            subjectName: c.subject_name,
            content: c.content,
            embedding: computeDeterministicEmbedding(`${cleanChapterTitle} ${c.content}`),
          };
        });
        if (candidates.length === 0) {
          candidates = getBundledChunksForClassLevel(params.classLevel as ClassLevel);
        }
        supabaseChunkCache.set(cacheKey, {
          expiresAt: Date.now() + CHUNK_CACHE_TTL_MS,
          chunks: candidates,
        });
      } else if (getServerEnv().nodeEnv !== 'production') {
        seedLocalCurriculum();
        candidates = [
          ...localChunks,
          ...getBundledClass10AllChunks(),
          ...getBundledClasses1To7AllChunks(),
          ...getBundledClasses9To12AllChunks(),
        ];
      } else {
        assertLocalDevDatabaseFallback('Curriculum chunks');
      }
    }
  } else {
    seedLocalCurriculum();
    candidates = [
      ...localChunks,
      ...getBundledClass10AllChunks(),
      ...getBundledClasses1To7AllChunks(),
      ...getBundledClasses9To12AllChunks(),
    ];
  }

  const scored = candidates
    .filter((c) => {
      if (autoSubject) {
        if (
          params.eligibleSubjects &&
          params.eligibleSubjects.length > 0 &&
          !params.eligibleSubjects.some((s) => s.toLowerCase() === c.subjectName.toLowerCase())
        ) {
          return false;
        }
      } else if (c.subjectName.toLowerCase() !== params.subject.toLowerCase()) {
        return false;
      }

      if (
        c.workflowStatus !== 'published' ||
        c.licenceStatus !== 'cleared' ||
        c.boardCode !== params.boardCode ||
        c.academicYear !== params.academicYear ||
        c.classLevel !== params.classLevel
      ) {
        return false;
      }

      const chunkMedium = resolveSubjectMedium(c.subjectName, params.medium);
      const chunkBilingualStem =
        supportedBilingualClasses.has(params.classLevel) &&
        chunkMedium === 'english' &&
        isBilingualStemKnowledgeSubject(c.subjectName);

      return c.medium === chunkMedium || (chunkBilingualStem && c.medium === 'tamil');
    })
    .map((chunk) => ({
      chunk,
      similarity: scoreBilingualTextMatch({
        question: params.question,
        searchable: `${chunk.chapterTitle} ${chunk.content}`,
        questionVec: localQueryEmbedding,
        docVec: chunk.embedding,
        chapterTitles: [chunk.chapterTitle],
      }),
    }))
    .sort((a, b) => b.similarity - a.similarity);

  const topScore = scored[0]?.similarity ?? 0;
  const subjectMatches = scored
    .filter(
      (entry, idx) =>
        idx === 0 || scored.length <= 6 || topScore < 0.45 || entry.similarity >= 0.25,
    )
    .slice(0, 3)
    .map((entry) => entry.chunk);

  // Double-check every citation through the pure grounding invariant
  const citations =
    autoSubject || acceptBilingualStem
      ? subjectMatches.flatMap((c) => {
          const chunkMedium = resolveSubjectMedium(c.subjectName, params.medium);
          const chunkBilingualStem =
            supportedBilingualClasses.has(params.classLevel) &&
            chunkMedium === 'english' &&
            isBilingualStemKnowledgeSubject(c.subjectName);
          const allowedMedium =
            chunkBilingualStem && c.medium === 'tamil' ? 'tamil' : chunkMedium;
          return filterPermittedSources([c], {
            boardCode: params.boardCode,
            academicYear: params.academicYear,
            classLevel: params.classLevel,
            medium: allowedMedium,
          });
        })
      : filterPermittedSources(subjectMatches, {
          boardCode: params.boardCode,
          academicYear: params.academicYear,
          classLevel: params.classLevel,
          medium: effectiveMedium,
        });

  const allowedIds = new Set(citations.map((c) => c.sourceDocumentId));
  const safeChunks = subjectMatches.filter((c) => allowedIds.has(c.sourceDocumentId));

  return { chunks: safeChunks, citations };
}

export function resetLocalCurriculumState(): void {
  localCatalogue.length = 0;
  localChunks.length = 0;
  localIngestionReports.clear();
  supabaseChunkCache.clear();
  resetKnowledgeBankCache();
}
