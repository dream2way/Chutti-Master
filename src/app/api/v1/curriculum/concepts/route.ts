import { requireRequestSession } from '@/lib/auth/session';
import { jsonSuccess, withApiHandler } from '@/lib/security/api-response';
import { getAllBundledClass10Records } from '@/modules/curriculum/knowledge-bank';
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

  if (profile.classLevel === '10') {
    const allRecords = getAllBundledClass10Records();
    let pool = matchedSubjectName
      ? allRecords.filter(
          (r) => (r.subjectName || 'Mathematics').toLowerCase() === matchedSubjectName.toLowerCase(),
        )
      : allRecords;

    if (chapterFilter !== null) {
      const chapterMatches = pool.filter((r) => r.chapterNumber === chapterFilter);
      if (chapterMatches.length > 0) {
        pool = chapterMatches;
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
      textbookTitle: r.textbookTitle || `TN State Board Class 10 ${r.subjectName || 'Mathematics'}`,
    }));
  } else {
    const targetSubject = matchedSubjectName || eligible.subjects[0]?.name || 'Mathematics';
    const { chunks } = await retrievePermittedChunks({
      boardCode: profile.boardCode,
      academicYear: profile.academicYear,
      classLevel: profile.classLevel,
      medium: profile.medium,
      subject: targetSubject,
      question: query || targetSubject || 'lesson',
    });

    concepts = chunks.map((chunk) => ({
      conceptSlug: chunk.id,
      chapterNumber: 1,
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
