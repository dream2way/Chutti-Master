import { createHash } from 'crypto';
import { isSupabaseAdminConfigured } from '@/config/env';
import { computeDeterministicEmbedding, cosineSimilarity } from '@/lib/ai/embeddings';
import { isAutoSubject } from '@/lib/ai/grade-scope';
import { supabaseRestFetch } from '@/lib/database/supabase';
import type { ClassLevel, Medium } from '@/types/domain';
import class1Term1Bundle from './class1-term1-knowledge.json';
import class1Term2Bundle from './class1-term2-knowledge.json';
import class1Term3Bundle from './class1-term3-knowledge.json';
import class2Bundle from './class2-knowledge.json';
import class3Bundle from './class3-knowledge.json';
import class4Bundle from './class4-knowledge.json';
import class5Bundle from './class5-knowledge.json';
import class6Bundle from './class6-knowledge.json';
import class7Bundle from './class7-knowledge.json';
import class8Bundle from './class8-knowledge.json';
import class9Bundle from './class9-knowledge.json';
import class10MathsBundle from './class10-maths-ta-knowledge.json';
import class10SubjectsBundle from './class10-subjects-knowledge.json';
import class11Bundle from './class11-knowledge.json';
import class12Bundle from './class12-knowledge.json';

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
    s === 'environmental studies' ||
    s === 'physics' ||
    s === 'chemistry' ||
    s === 'biology' ||
    s === 'botany' ||
    s === 'zoology' ||
    s === 'computer science' ||
    s === 'computer applications' ||
    s === 'business maths and statistics' ||
    s === 'statistics' ||
    s === 'accountancy' ||
    s === 'commerce' ||
    s === 'economics' ||
    s === 'geography' ||
    s === 'history' ||
    s === 'political science'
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

  // When a student asks about a poem, boost actual textbook verse/poem pages over table-of-contents or summary cards
  if (/\b(poem|poetry|sonnet|stanzas?)\b|கவிதை|செய்யுள்|திருக்குறள்/i.test(qLower)) {
    const isContentsOrGlossaryOnly = /\bContents\b[\s\S]{0,120}\bProse\b/i.test(params.searchable);
    const hasPoemHeader = /\nPoem\s*\n\d+\s*\n/i.test(params.searchable) || /\bAbout the Poet\b/i.test(params.searchable);
    const hasVerseLines = params.searchable
      .split('\n')
      .filter((line) => {
        const trimmed = line.trim();
        return trimmed.length >= 18 && trimmed.length <= 75 && /[,;:.!?]$/.test(trimmed);
      }).length >= 6;

    if (!isContentsOrGlossaryOnly && (hasPoemHeader || hasVerseLines)) {
      score += 0.55;
      const nonPoemTokens = qTokens.filter((t) => !['poem', 'poetry', 'sonnet', 'teach', 'explain', 'show', 'full'].includes(t));
      const matchedLineTitle = nonPoemTokens.some((tok) =>
        new RegExp(`(^|\\n)${tok}\\*?\\s*(\\n|$)`, 'i').test(params.searchable),
      );
      if (matchedLineTitle) {
        score += 0.35;
      }
    }
  }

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
  const term1 = (class1Term1Bundle.concepts ?? []) as KnowledgeConceptRecord[];
  const term2 = (class1Term2Bundle.concepts ?? []) as KnowledgeConceptRecord[];
  const term3 = (class1Term3Bundle.concepts ?? []) as KnowledgeConceptRecord[];
  return [...term1, ...term2, ...term3];
}

const BUNDLED_CLASS_MAP: Partial<Record<ClassLevel, () => KnowledgeConceptRecord[]>> = {
  '1': getAllBundledClass1Records,
  '2': () => (class2Bundle.concepts ?? []) as KnowledgeConceptRecord[],
  '3': () => (class3Bundle.concepts ?? []) as KnowledgeConceptRecord[],
  '4': () => (class4Bundle.concepts ?? []) as KnowledgeConceptRecord[],
  '5': () => (class5Bundle.concepts ?? []) as KnowledgeConceptRecord[],
  '6': () => (class6Bundle.concepts ?? []) as KnowledgeConceptRecord[],
  '7': () => (class7Bundle.concepts ?? []) as KnowledgeConceptRecord[],
  '8': () => (class8Bundle.concepts ?? []) as KnowledgeConceptRecord[],
  '9': () => (class9Bundle.concepts ?? []) as KnowledgeConceptRecord[],
  '10': getAllBundledClass10Records,
  '11': () => (class11Bundle.concepts ?? []) as KnowledgeConceptRecord[],
  '12': () => (class12Bundle.concepts ?? []) as KnowledgeConceptRecord[],
};

export function getBundledRecordsForClassLevel(classLevel: ClassLevel): KnowledgeConceptRecord[] {
  const getter = BUNDLED_CLASS_MAP[classLevel];
  return getter ? getter() : [];
}

export interface BundledCurriculumChunk {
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
}

function mapKnowledgeRecordsToChunks(
  classLevel: ClassLevel,
  records: KnowledgeConceptRecord[],
): BundledCurriculumChunk[] {
  const prefix = `c${classLevel}`;
  return records.map((c) => {
    const subj = c.subjectName || 'Tamil';
    const med: Medium = c.medium ?? resolveSubjectMedium(subj, 'tamil');
    return {
      id: `${prefix}-${subj.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${c.conceptSlug}`,
      sourceDocumentId: c.sourceDocumentId || '11111111-1111-4111-8111-111111110110',
      textbookTitle: c.textbookTitle || `TN State Board Class ${classLevel} ${subj}`,
      edition: '2026-27',
      chapterTitle: `${c.chapterTitleTa} (${c.chapterTitleEn})`,
      pageNumber: c.pageStart,
      licenceStatus: 'cleared',
      workflowStatus: 'published',
      boardCode: 'TN_STATE',
      academicYear: '2026-27',
      classLevel,
      medium: med,
      subjectName: subj,
      content: c.chunkText,
    };
  });
}

export function getBundledChunksForClassLevel(classLevel: ClassLevel): BundledCurriculumChunk[] {
  if (classLevel === '10') return getBundledClass10AllChunks();
  const records = getBundledRecordsForClassLevel(classLevel);
  if (records.length === 0) return [];
  return mapKnowledgeRecordsToChunks(classLevel, records);
}

export function getBundledClass1AllChunks(): BundledCurriculumChunk[] {
  return mapKnowledgeRecordsToChunks('1', getAllBundledClass1Records());
}

export function getBundledClasses1To7AllChunks(): BundledCurriculumChunk[] {
  const levels: ClassLevel[] = ['1', '2', '3', '4', '5', '6', '7'];
  return levels.flatMap((lvl) => getBundledChunksForClassLevel(lvl));
}

export function getBundledClasses1To8AllChunks(): BundledCurriculumChunk[] {
  const levels: ClassLevel[] = ['1', '2', '3', '4', '5', '6', '7', '8'];
  return levels.flatMap((lvl) => getBundledChunksForClassLevel(lvl));
}

export function getBundledClasses9To12AllChunks(): BundledCurriculumChunk[] {
  const levels: ClassLevel[] = ['9', '11', '12'];
  return levels.flatMap((lvl) => getBundledChunksForClassLevel(lvl));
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
  eligibleSubjects?: readonly string[];
}): Promise<MatchedConceptResult | null> {
  const supportedConceptClasses = new Set(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12']);
  if (params.boardCode !== 'TN_STATE' || !supportedConceptClasses.has(params.classLevel)) {
    return null;
  }

  const autoSubject = isAutoSubject(params.subject);
  const effectiveMedium = resolveSubjectMedium(params.subject, params.medium);
  const acceptBilingualStemFallback =
    effectiveMedium === 'english' && isBilingualStemKnowledgeSubject(params.subject);
  let pool: KnowledgeConceptRecord[] = [];

  if (isSupabaseAdminConfigured() && !supabaseConceptTableMissing) {
    const cacheKey = autoSubject
      ? `${params.boardCode}|${params.academicYear}|${params.classLevel}|auto`
      : `${params.boardCode}|${params.academicYear}|${params.classLevel}|${effectiveMedium}|${params.subject.toLowerCase()}`;
    const cached = supabaseConceptCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      pool = cached.records;
    } else {
      try {
        const mediumFilter =
          autoSubject || acceptBilingualStemFallback
            ? `medium=in.(english,tamil)`
            : `medium=eq.${encodeURIComponent(effectiveMedium)}`;
        const subjectFilter = autoSubject
          ? ''
          : `&subject_name=eq.${encodeURIComponent(params.subject)}`;
        const limit = autoSubject ? 250 : 100;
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
          `curriculum_concepts?select=*&board_code=eq.${encodeURIComponent(params.boardCode)}&academic_year=eq.${encodeURIComponent(params.academicYear)}&class_level=eq.${encodeURIComponent(params.classLevel)}&${mediumFilter}${subjectFilter}&workflow_status=eq.published&licence_status=eq.cleared&limit=${limit}`,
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

  if (pool.length === 0 && (params.classLevel !== '8' || isSupabaseAdminConfigured())) {
    pool = getBundledRecordsForClassLevel(params.classLevel);
  }

  pool = pool.filter((r) => {
    const subj = r.subjectName ?? 'Mathematics';
    if (autoSubject) {
      if (
        params.eligibleSubjects &&
        params.eligibleSubjects.length > 0 &&
        !params.eligibleSubjects.some((s) => s.toLowerCase() === subj.toLowerCase())
      ) {
        return false;
      }
    } else if (subj.toLowerCase() !== params.subject.toLowerCase()) {
      return false;
    }

    const subjMedium = resolveSubjectMedium(subj, params.medium);
    const subjBilingualStem = subjMedium === 'english' && isBilingualStemKnowledgeSubject(subj);
    const recordMedium = r.medium ?? subjMedium;
    return recordMedium === subjMedium || (subjBilingualStem && recordMedium === 'tamil');
  });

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
    textbookTitle:
      best.textbookTitle ||
      `TN State Board Class ${params.classLevel} ${best.subjectName || params.subject}`,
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
