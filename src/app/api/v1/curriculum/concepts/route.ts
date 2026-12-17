import { requireRequestSession } from '@/lib/auth/session';
import { jsonSuccess, withApiHandler } from '@/lib/security/api-response';
import {
  getBundledRecordsForClassLevel,
  resolveSubjectMedium,
} from '@/modules/curriculum/knowledge-bank';
import { retrievePermittedChunks } from '@/modules/curriculum/repository';
import {
  getEligibleSubjectsForProfile,
  getStudentProfileForViewer,
} from '@/modules/users/profile-service';

export interface LessonConceptCard {
  conceptSlug: string;
  chapterNumber: number;
  chapterTitleTa: string;
  chapterTitleEn: string;
  conceptTitleTa: string;
  conceptTitleEn: string;
  keywords: string[];
  explanationTa: string;
  explanationEn: string;
  workedExampleTa?: string | null;
  workedExampleEn?: string | null;
  quickCheckTa?: string | null;
  quickCheckEn?: string | null;
  pageStart: number;
  pageEnd: number;
  subjectName: string;
  textbookTitle: string;
}

export const GET = withApiHandler(async (request, { requestId }) => {
  const session = await requireRequestSession(request);
  const { profile } = await getStudentProfileForViewer(session.userId, session, requestId);
  const eligible = getEligibleSubjectsForProfile(profile);

  const params = request.nextUrl.searchParams;
  const rawSubject = (params.get('subject') ?? '').trim();
  const rawChapter = (params.get('chapter') ?? '').trim();
  const chapterFilter =
    rawChapter && Number.isInteger(Number(rawChapter)) && Number(rawChapter) > 0
      ? Number(rawChapter)
      : null;
  const query = (params.get('q') ?? '').trim().toLowerCase();

  let matchedSubjectName = rawSubject;
  if (rawSubject) {
    const eligibleMatch = eligible.subjects.find(
      (s) => s.name.toLowerCase() === rawSubject.toLowerCase(),
    );
    if (!eligibleMatch) {
      return jsonSuccess(
        {
          classLevel: profile.classLevel,
          medium: profile.medium,
          subject: rawSubject,
          concepts: [],
          totalCount: 0,
          scopeNotice: eligible.scopeNotice,
        },
        { status: 200, requestId },
      );
    }
    matchedSubjectName = eligibleMatch.name;
  }

  let concepts: LessonConceptCard[] = [];

  const allRecords = getBundledRecordsForClassLevel(profile.classLevel);
  if (allRecords.length > 0) {
    let pool = matchedSubjectName
      ? allRecords.filter(
          (r) => (r.subjectName || 'Mathematics').toLowerCase() === matchedSubjectName.toLowerCase(),
        )
      : allRecords;

    const mediumPool = pool.filter((r) => {
      const subj = r.subjectName || matchedSubjectName || 'Mathematics';
      const targetMedium = resolveSubjectMedium(subj, profile.medium);
      return (r.medium ?? targetMedium) === targetMedium;
    });
    if (mediumPool.length > 0) {
      pool = mediumPool;
    }

    if (chapterFilter !== null) {
      if (profile.classLevel === '10' && matchedSubjectName === 'Social Science') {
        const rangeBySection: Record<number, [number, number]> = {
          1: [1, 10],
          2: [11, 17],
          3: [18, 22],
          4: [23, 27],
        };
        const range = rangeBySection[chapterFilter];
        pool = range
          ? pool.filter((r) => r.chapterNumber >= range[0] && r.chapterNumber <= range[1])
          : pool.filter((r) => r.chapterNumber === chapterFilter);
      } else {
        pool = pool.filter((r) => r.chapterNumber === chapterFilter);
      }
    }

    if (query) {
      pool = pool.filter((r) => {
        const searchable = [
          r.chapterTitleTa,
          r.chapterTitleEn,
          r.conceptTitleTa,
          r.conceptTitleEn,
          r.explanationTa,
          r.explanationEn,
          ...(r.keywords ?? []),
        ]
          .join(' ')
          .toLowerCase();
        return searchable.includes(query);
      });
    }

    concepts = pool.slice(0, 30).map((r) => ({
      conceptSlug: r.conceptSlug,
      chapterNumber: r.chapterNumber,
      chapterTitleTa: r.chapterTitleTa,
      chapterTitleEn: r.chapterTitleEn,
      conceptTitleTa: r.conceptTitleTa,
      conceptTitleEn: r.conceptTitleEn,
      keywords: r.keywords ?? [],
      explanationTa: r.explanationTa,
      explanationEn: r.explanationEn,
      workedExampleTa: r.workedExampleTa ?? null,
      workedExampleEn: r.workedExampleEn ?? null,
      quickCheckTa: r.quickCheckTa ?? null,
      quickCheckEn: r.quickCheckEn ?? null,
      pageStart: r.pageStart,
      pageEnd: r.pageEnd,
      subjectName: r.subjectName || 'Mathematics',
      textbookTitle:
        r.textbookTitle || `TN State Board Class ${profile.classLevel} ${r.subjectName || 'Mathematics'}`,
    }));
  } else {
    const targetSubject = matchedSubjectName || eligible.subjects[0]?.name || 'Mathematics';
    const chapterHint =
      chapterFilter !== null
        ? eligible.subjects
            .find((s) => s.name === targetSubject)
            ?.chapters.find((c) => c.number === chapterFilter)?.title ?? `Unit ${chapterFilter}`
        : '';
    const { chunks } = await retrievePermittedChunks({
      boardCode: profile.boardCode,
      academicYear: profile.academicYear,
      classLevel: profile.classLevel,
      medium: profile.medium,
      subject: targetSubject,
      question: [query, chapterHint].filter(Boolean).join(' ') || targetSubject || 'lesson',
    });

    const filteredChunks =
      chapterFilter !== null
        ? chunks.filter(
            (chunk) =>
              chunk.chapterTitle.toLowerCase().includes(`unit ${chapterFilter}`) ||
              chunk.chapterTitle.toLowerCase().includes(`chapter ${chapterFilter}`) ||
              (chapterHint &&
                chunk.chapterTitle.toLowerCase().includes(chapterHint.toLowerCase().slice(0, 12))),
          )
        : chunks;
    const activeChunks = filteredChunks.length > 0 ? filteredChunks : chunks;

    concepts = activeChunks.map((chunk, idx) => ({
      conceptSlug: chunk.id,
      chapterNumber: chapterFilter ?? idx + 1,
      chapterTitleTa: chunk.chapterTitle,
      chapterTitleEn: chunk.chapterTitle,
      conceptTitleTa: chunk.chapterTitle,
      conceptTitleEn: chunk.chapterTitle,
      keywords: [],
      explanationTa: '',
      explanationEn: chunk.content,
      workedExampleTa: null,
      workedExampleEn: null,
      quickCheckTa: null,
      quickCheckEn: null,
      pageStart: chunk.pageNumber ?? 1,
      pageEnd: chunk.pageNumber ?? 1,
      subjectName: chunk.subjectName,
      textbookTitle: chunk.textbookTitle,
    }));
  }

  return jsonSuccess(
    {
      classLevel: profile.classLevel,
      medium: profile.medium,
      subject: matchedSubjectName || 'All',
      concepts,
      totalCount: concepts.length,
      scopeNotice: eligible.scopeNotice,
    },
    { status: 200, requestId },
  );
});
