import { describe, expect, it } from 'vitest';
import { filterPermittedSources, type GroundedSourceCandidate } from '@/lib/ai/grounding';

const BASE_CANDIDATE: GroundedSourceCandidate = {
  sourceDocumentId: 'doc-1',
  textbookTitle: 'TN State Board Class 8 Science',
  edition: '2026-27',
  chapterTitle: 'Plant Kingdom',
  pageNumber: 42,
  licenceStatus: 'cleared',
  workflowStatus: 'published',
  boardCode: 'TN_STATE',
  academicYear: '2026-27',
  classLevel: '8',
  medium: 'english',
};

describe('AI curriculum grounding filter', () => {
  it('permits published, licence-cleared sources matching exact student curriculum', () => {
    const result = filterPermittedSources([BASE_CANDIDATE], {
      boardCode: 'TN_STATE',
      academicYear: '2026-27',
      classLevel: '8',
      medium: 'english',
    });
    expect(result).toHaveLength(1);
    expect(result[0]?.sourceDocumentId).toBe('doc-1');
  });

  it('blocks unapproved or unlicensed sources from citations', () => {
    const candidates: GroundedSourceCandidate[] = [
      { ...BASE_CANDIDATE, sourceDocumentId: 'doc-review', workflowStatus: 'review_required' },
      { ...BASE_CANDIDATE, sourceDocumentId: 'doc-approved-only', workflowStatus: 'approved' },
      { ...BASE_CANDIDATE, sourceDocumentId: 'doc-unlicensed', licenceStatus: 'pending_verification' },
      { ...BASE_CANDIDATE, sourceDocumentId: 'doc-restricted', licenceStatus: 'restricted' },
    ];

    const result = filterPermittedSources(candidates, {
      boardCode: 'TN_STATE',
      academicYear: '2026-27',
      classLevel: '8',
      medium: 'english',
    });
    expect(result).toEqual([]);
  });

  it('blocks sources from mismatched class or medium', () => {
    const candidates: GroundedSourceCandidate[] = [
      { ...BASE_CANDIDATE, sourceDocumentId: 'doc-class9', classLevel: '9' },
      { ...BASE_CANDIDATE, sourceDocumentId: 'doc-tamil', medium: 'tamil' },
    ];

    const result = filterPermittedSources(candidates, {
      boardCode: 'TN_STATE',
      academicYear: '2026-27',
      classLevel: '8',
      medium: 'english',
    });
    expect(result).toEqual([]);
  });
});
