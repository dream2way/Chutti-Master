import type { CurriculumWorkflowStatus, SourceCitation } from '@/types/domain';

export interface GroundedSourceCandidate extends SourceCitation {
  workflowStatus: CurriculumWorkflowStatus;
  boardCode: string;
  academicYear: string;
  classLevel: string;
  medium: string;
}

/**
 * Filters retrieved curriculum sources so only published, licence-cleared
 * items matching the student's exact curriculum can appear in AI context or citations.
 */
export function filterPermittedSources(
  candidates: readonly GroundedSourceCandidate[],
  expected: {
    boardCode: string;
    academicYear: string;
    classLevel: string;
    medium: string;
  },
): SourceCitation[] {
  return candidates
    .filter(
      (item) =>
        item.workflowStatus === 'published' &&
        item.licenceStatus === 'cleared' &&
        item.boardCode === expected.boardCode &&
        item.academicYear === expected.academicYear &&
        item.classLevel === expected.classLevel &&
        item.medium === expected.medium,
    )
    .map((item) => ({
      sourceDocumentId: item.sourceDocumentId,
      textbookTitle: item.textbookTitle,
      edition: item.edition,
      chapterTitle: item.chapterTitle,
      pageNumber: item.pageNumber,
      licenceStatus: item.licenceStatus,
    }));
}
