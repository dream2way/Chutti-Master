import { createHash } from 'crypto';
import { isSupabaseAdminConfigured } from '@/config/env';
import { computeDeterministicEmbedding, cosineSimilarity } from '@/lib/ai/embeddings';
import { supabaseRestFetch } from '@/lib/database/supabase';
import type { ClassLevel, Medium } from '@/types/domain';
import class1Term1Bundle from './class1-term1-knowledge.json';
import class10MathsBundle from './class10-maths-ta-knowledge.json';
import class10SubjectsBundle from './class10-subjects-knowledge.json';

export interface KnowledgeConceptRecord {
  conceptSlug: string;
  chapterNumber: number;
  chapterTitleTa: string;
  chapterTitleEn: string;
  conceptTitleTa: string;
  conceptTitleEn: string;
  keywords: string[];
  chunkText: string;
  explanationTa: string;
  explanationEn: string;
  workedExampleTa?: string | null;
  workedExampleEn?: string | null;
  quickCheckTa?: string | null;
  quickCheckEn?: string | null;
  pageStart: number;
  pageEnd: number;
  subjectName?: string;
  medium?: Medium;
  sourceDocumentId?: string;
  textbookTitle?: string;
}

export interface MatchedConceptResult {
  concept: KnowledgeConceptRecord;
  score: number;
  sourceDocumentId: string;
  textbookTitle: string;
}

let supabaseConceptTableMissing = false;
let supabaseAudioTableMissing = false;
const CONCEPT_CACHE_TTL_MS = 5 * 60 * 1000;
const supabaseConceptCache = new Map<
  string,
  { expiresAt: number; records: KnowledgeConceptRecord[] }
>();

export function resetKnowledgeBankCache(): void {
  supabaseConceptCache.clear();
}

export function resolveSubjectMedium(subject: string, studentMedium: Medium): Medium {
  const s = subject.trim().toLowerCase();
  if (s === 'english') return 'english';
  if (s === 'tamil') return 'tamil';
  return studentMedium;
}

export function isBilingualStemKnowledgeSubject(subject: string): boolean {
  const s = subject.trim().toLowerCase();
  return (
    s === 'mathematics' ||
    s === 'science' ||
    s === 'social science' ||
    s === 'environmental studies'
  );
}

export function tokenizeBilingual(input: string): string[] {
  return input
    .toLowerCase()
    .split(/[^\p{L}\p{N}\u0B80-\u0BFF]+/u)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
}

const STOP_WORDS = new Set([
  'what',
  'which',
  'when',
  'where',
  'how',
  'why',
  'the',
  'and',
  'for',
  'with',
  'from',
  'that',
  'this',
  'எது',
  'என்ன',
  'யாது',
  'எப்படி',
  'எங்கே',
  'சரி',
  'செய்ய',
  'உதவுவது',
]);

export function scoreBilingualTextMatch(params: {
  question: string;
  searchable: string;
  questionVec: readonly number[];
  docVec?: readonly number[];
  keywords?: readonly string[];
  chapterTitles?: readonly string[];
}): number {
  const qLower = params.question.toLowerCase();
  const qTokens = tokenizeBilingual(params.question).filter((t) => !STOP_WORDS.has(t));
  let score = 0;

  for (const kw of params.keywords ?? []) {
    const kwLower = kw.toLowerCase().trim();
    if (kwLower && qLower.includes(kwLower)) {
      score += kwLower.length > 5 ? 0.45 : 0.25;
    }
  }

  for (const title of params.chapterTitles ?? []) {
    const tLower = title.toLowerCase().trim();
    if (tLower && qLower.includes(tLower)) {
      score += 0.35;
    }
  }

  const docTokenList = tokenizeBilingual(params.searchable);
  const docTokens = new Set(docTokenList);
  let overlapScore = 0;
  for (const tok of qTokens) {
    if (docTokens.has(tok)) {
      overlapScore += 1;
    } else if (tok.length >= 5) {
      const stem = tok.slice(0, 5);
      if (docTokenList.some((dt) => dt.length >= 5 && (dt.startsWith(stem) || tok.startsWith(dt.slice(0, 5))))) {
        overlapScore += 0.55;
      }
    }
  }
  if (qTokens.length > 0) {
    score += (overlapScore / qTokens.length) * 0.65;
  }

  const docVec = params.docVec ?? computeDeterministicEmbedding(params.searchable);
  score += cosineSimilarity(params.questionVec, docVec) * 0.45;
  return score;
}

function scoreConceptMatch(
  question: string,
  concept: KnowledgeConceptRecord,
  questionVec: readonly number[],
): number {
  const searchable = [
    concept.chapterTitleTa,
    concept.chapterTitleEn,
    concept.conceptTitleTa,
    concept.conceptTitleEn,
    (concept.keywords ?? []).join(' '),
    concept.chunkText,
    concept.workedExampleTa ?? '',
    concept.workedExampleEn ?? '',
  ].join(' ');
  return scoreBilingualTextMatch({
    question,
    searchable,
    questionVec,
    keywords: concept.keywords,
    chapterTitles: [concept.chapterTitleTa, concept.chapterTitleEn],
  });
}

export function getAllBundledClass1Records(): KnowledgeConceptRecord[] {
  return (class1Term1Bundle.concepts ?? []) as KnowledgeConceptRecord[];
}

export function getBundledRecordsForClassLevel(classLevel: ClassLevel): KnowledgeConceptRecord[] {
  if (classLevel === '1') return getAllBundledClass1Records();
  if (classLevel === '10') return getAllBundledClass10Records();
  return [];
}

export function getBundledClass1AllChunks(): Array<{
  id: string;
  sourceDocumentId: string;
  textbookTitle: string;
  edition: string;
  chapterTitle: string;
  pageNumber: number;
  licenceStatus: 'cleared';
  workflowStatus: 'published';
  boardCode: string;
  academicYear: string;
  classLevel: ClassLevel;
  medium: Medium;
  subjectName: string;
  content: string;
}> {
  return getAllBundledClass1Records().map((c) => {
    const subj = c.subjectName || 'Tamil';
    const med: Medium = c.medium ?? resolveSubjectMedium(subj, 'tamil');
    return {
      id: `c1-${subj.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${c.conceptSlug}`,
      sourceDocumentId: c.sourceDocumentId || '11111111-1111-4111-8111-111111110110',
      textbookTitle: c.textbookTitle || `TN State Board Class 1 ${subj}`,
      edition: '2026-27',
      chapterTitle: `${c.chapterTitleTa} (${c.chapterTitleEn})`,
      pageNumber: c.pageStart,
      licenceStatus: 'cleared',
      workflowStatus: 'published',
      boardCode: 'TN_STATE',
      academicYear: '2026-27',
      classLevel: '1',
      medium: med,
      subjectName: subj,
      content: c.chunkText,
    };
  });
}

export function getAllBundledClass10Records(): KnowledgeConceptRecord[] {
  const maths = ((class10MathsBundle.concepts ?? []) as KnowledgeConceptRecord[]).map((c) => ({
    ...c,
    subjectName: 'Mathematics',
    medium: 'tamil' as const,
    sourceDocumentId: class10MathsBundle.sourceDocumentId,
    textbookTitle: class10MathsBundle.textbookTitle,
  }));

  const others = (class10SubjectsBundle.concepts ?? []) as KnowledgeConceptRecord[];
  return [...maths, ...others];
}

export function getBundledClass10AllChunks(): Array<{
  id: string;
  sourceDocumentId: string;
  textbookTitle: string;
  edition: string;
  chapterTitle: string;
  pageNumber: number;
  licenceStatus: 'cleared';
  workflowStatus: 'published';
  boardCode: string;
  academicYear: string;
  classLevel: ClassLevel;
  medium: Medium;
  subjectName: string;
  content: string;
}> {
  return getAllBundledClass10Records().map((c) => {
    const subj = c.subjectName || 'Mathematics';
    const med: Medium = c.medium ?? resolveSubjectMedium(subj, 'tamil');
    return {
      id: `c10-${subj.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${c.conceptSlug}`,
      sourceDocumentId: c.sourceDocumentId || class10MathsBundle.sourceDocumentId,
      textbookTitle: c.textbookTitle || `TN State Board Class 10 ${subj}`,
      edition: '2026-27',
      chapterTitle: `${c.chapterTitleTa} (${c.chapterTitleEn}) — ${c.conceptTitleTa}`,
      pageNumber: c.pageStart,
      licenceStatus: 'cleared',
      workflowStatus: 'published',
      boardCode: 'TN_STATE',
      academicYear: '2026-27',
      classLevel: '10',
      medium: med,
      subjectName: subj,
      content: c.chunkText,
    };
  });
}

export function getBundledClass10MathsChunks() {
  return getBundledClass10AllChunks().filter((c) => c.subjectName === 'Mathematics');
}

export async function findMatchingKnowledgeConcept(params: {
  boardCode: string;
  academicYear: string;
  classLevel: ClassLevel;
  medium: Medium;
  subject: string;
  question: string;
}): Promise<MatchedConceptResult | null> {
  if (params.boardCode !== 'TN_STATE' || (params.classLevel !== '10' && params.classLevel !== '1')) {
    return null;
  }

  const effectiveMedium = resolveSubjectMedium(params.subject, params.medium);
  const acceptBilingualStemFallback =
    effectiveMedium === 'english' && isBilingualStemKnowledgeSubject(params.subject);
  let pool: KnowledgeConceptRecord[] = [];

  if (isSupabaseAdminConfigured() && !supabaseConceptTableMissing) {
    const cacheKey = `${params.boardCode}|${params.academicYear}|${params.classLevel}|${effectiveMedium}|${params.subject.toLowerCase()}`;
    const cached = supabaseConceptCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      pool = cached.records;
    } else {
      try {
        const mediumFilter = acceptBilingualStemFallback
          ? `medium=in.(english,tamil)`
          : `medium=eq.${encodeURIComponent(effectiveMedium)}`;
        const res = await supabaseRestFetch<
          Array<{
            source_document_id: string;
            subject_name: string;
            medium: Medium;
            concept_slug: string;
            chapter_number: number;
            chapter_title_ta: string;
            chapter_title_en: string;
            concept_title_ta: string;
            concept_title_en: string;
            keywords: string[];
            explanation_ta: string;
            explanation_en: string;
            worked_example_ta?: string;
            worked_example_en?: string;
            quick_check_ta?: string;
            quick_check_en?: string;
            page_start?: number;
            page_end?: number;
          }>
        >(
          `curriculum_concepts?select=*&board_code=eq.${encodeURIComponent(params.boardCode)}&academic_year=eq.${encodeURIComponent(params.academicYear)}&class_level=eq.${encodeURIComponent(params.classLevel)}&${mediumFilter}&subject_name=eq.${encodeURIComponent(params.subject)}&workflow_status=eq.published&licence_status=eq.cleared&limit=100`,
          { method: 'GET', useServiceRole: true },
        );

        if (res.status === 404) {
          supabaseConceptTableMissing = true;
        } else if (Array.isArray(res.data) && res.data.length > 0) {
          pool = res.data.map((r) => ({
            conceptSlug: r.concept_slug,
            chapterNumber: r.chapter_number,
            chapterTitleTa: r.chapter_title_ta,
            chapterTitleEn: r.chapter_title_en,
            conceptTitleTa: r.concept_title_ta,
            conceptTitleEn: r.concept_title_en,
            keywords: r.keywords ?? [],
            chunkText: [
              r.explanation_ta,
              r.worked_example_ta ?? '',
              r.quick_check_ta ?? '',
              r.explanation_en,
              r.worked_example_en ?? '',
              r.quick_check_en ?? '',
            ]
              .filter(Boolean)
              .join('\n'),
            explanationTa: r.explanation_ta,
            explanationEn: r.explanation_en,
            workedExampleTa: r.worked_example_ta,
            workedExampleEn: r.worked_example_en,
            quickCheckTa: r.quick_check_ta,
            quickCheckEn: r.quick_check_en,
            pageStart: r.page_start ?? 1,
            pageEnd: r.page_end ?? 1,
            subjectName: r.subject_name,
            medium: r.medium,
            sourceDocumentId: r.source_document_id,
            textbookTitle: `TN State Board Class ${params.classLevel} ${r.subject_name}`,
          }));
          supabaseConceptCache.set(cacheKey, {
            expiresAt: Date.now() + CONCEPT_CACHE_TTL_MS,
            records: pool,
          });
        }
      } catch {
        // Fall back silently to bundled JSON bank
      }
    }
  }

  if (pool.length === 0) {
    pool = getBundledRecordsForClassLevel(params.classLevel).filter((r) => {
      if ((r.subjectName ?? 'Mathematics').toLowerCase() !== params.subject.toLowerCase()) {
        return false;
      }
      const recordMedium = r.medium ?? effectiveMedium;
      return recordMedium === effectiveMedium || (acceptBilingualStemFallback && recordMedium === 'tamil');
    });
  }
  if (pool.length === 0) return null;

  const qVec = computeDeterministicEmbedding(params.question);
  let best: KnowledgeConceptRecord | null = null;
  let bestScore = 0;

  for (const concept of pool) {
    const score = scoreConceptMatch(params.question, concept, qVec);
    if (score > bestScore) {
      bestScore = score;
      best = concept;
    }
  }

  if (!best || bestScore < 0.2) {
    return null;
  }

  return {
    concept: best,
    score: bestScore,
    sourceDocumentId: best.sourceDocumentId || class10MathsBundle.sourceDocumentId,
    textbookTitle: best.textbookTitle || `TN State Board Class ${params.classLevel} ${params.subject}`,
  };
}

export function buildTtsCacheHash(language: 'ta-IN' | 'en-IN', slow: boolean, text: string): string {
  return createHash('sha256').update(`${language}|${slow ? '1' : '0'}|${text}`).digest('hex');
}

export async function getPersistentTtsAudio(
  cacheKey: string,
): Promise<{ audioBuffer: Buffer; mimeType: string; modelUsed: string } | null> {
  if (!isSupabaseAdminConfigured() || supabaseAudioTableMissing) {
    return null;
  }

  try {
    const res = await supabaseRestFetch<
      Array<{
        mime_type: string;
        audio_base64: string;
        model_used: string;
      }>
    >(
      `tts_audio_cache?select=mime_type,audio_base64,model_used&cache_key=eq.${encodeURIComponent(cacheKey)}&limit=1`,
      { method: 'GET', useServiceRole: true },
    );
    if (res.status === 404) {
      supabaseAudioTableMissing = true;
      return null;
    }
    const row = res.data?.[0];
    if (!row?.audio_base64) return null;
    return {
      audioBuffer: Buffer.from(row.audio_base64, 'base64'),
      mimeType: row.mime_type || 'audio/wav',
      modelUsed: `${row.model_used || 'gemini-tts'} (cached)`,
    };
  } catch {
    return null;
  }
}

export async function savePersistentTtsAudio(params: {
  cacheKey: string;
  language: 'ta-IN' | 'en-IN';
  slow: boolean;
  textPreview: string;
  modelUsed: string;
  mimeType: string;
  audioBuffer: Buffer;
}): Promise<void> {
  if (!isSupabaseAdminConfigured() || supabaseAudioTableMissing) {
    return;
  }

  try {
    const res = await supabaseRestFetch('tts_audio_cache?on_conflict=cache_key', {
      method: 'POST',
      useServiceRole: true,
      prefer: 'resolution=merge-duplicates,return=minimal',
      body: {
        cache_key: params.cacheKey,
        language: params.language,
        slow_mode: params.slow,
        text_preview: params.textPreview.slice(0, 160),
        model_used: params.modelUsed,
        mime_type: params.mimeType,
        audio_base64: params.audioBuffer.toString('base64'),
        last_used_at: new Date().toISOString(),
      },
    });
    if (res.status === 404) {
      supabaseAudioTableMissing = true;
    }
  } catch {
    // Non-blocking cache write
  }
}
