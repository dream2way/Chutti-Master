import { describe, expect, it } from 'vitest';
import {
  findMatchingKnowledgeConcept,
  getBundledRecordsForClassLevel,
} from '@/modules/curriculum/knowledge-bank';
import { buildGroundedExamQuestionsFromKnowledgeBank } from '@/modules/assessments/class10-exams';
import { getEligibleSubjectsForProfile } from '@/modules/users/profile-service';
import type { ClassLevel } from '@/types/domain';

const EXPECTED_COUNTS: Record<'2' | '3' | '4' | '5' | '6' | '7' | '8', number> = {
  '2': 63,
  '3': 73,
  '4': 106,
  '5': 101,
  '6': 134,
  '7': 138,
  '8': 126,
};

describe('Classes 2 to 8 Bundled Knowledge Bank & Curriculum Wiring', () => {
  it('loads all 741 enriched bilingual lessons across Classes 2 to 8', () => {
    let total = 0;
    for (const [cls, count] of Object.entries(EXPECTED_COUNTS) as Array<[ClassLevel, number]>) {
      const records = getBundledRecordsForClassLevel(cls);
      expect(records).toHaveLength(count);
      expect(records.every((r) => Boolean(r.explanationTa) && Boolean(r.explanationEn))).toBe(true);
      total += records.length;
    }
    expect(total).toBe(741);
  });

  it('populates subject chapters for Classes 2 to 7 from ingested textbooks in both Tamil and English mediums', () => {
    for (const cls of ['2', '3', '4', '5', '6', '7'] as const) {
      for (const medium of ['tamil', 'english'] as const) {
        const eligible = getEligibleSubjectsForProfile({
          userId: `00000000-0000-4000-8000-00000000009${cls}`,
          email: `class${cls}.${medium}@chuttimaster.local`,
          fullName: `Student ${cls}`,
          boardCode: 'TN_STATE',
          academicYear: '2026-27',
          classLevel: cls,
          medium,
          preferences: {
            preferSimpleExplanations: true,
            slowLearningMode: false,
            enableReminders: true,
            reduceAnimations: false,
            preferredExplanationLanguage: medium === 'tamil' ? 'Tamil + English' : 'English',
          },
          verifiedParentNames: [],
        });
        expect(eligible.subjects.length).toBeGreaterThanOrEqual(4);
        expect(eligible.subjects.some((s) => s.chapters.length >= 4)).toBe(true);
      }
    }
  });

  it('matches bilingual concepts and builds grounded daily practice quizzes for Classes 2 to 8', async () => {
    const match5 = await findMatchingKnowledgeConcept({
      boardCode: 'TN_STATE',
      academicYear: '2026-27',
      classLevel: '5',
      medium: 'tamil',
      subject: 'Science',
      question: 'Organ Systems human body',
    });
    expect(match5).not.toBeNull();
    expect(match5!.concept.subjectName).toBe('Science');

    const match7 = await findMatchingKnowledgeConcept({
      boardCode: 'TN_STATE',
      academicYear: '2026-27',
      classLevel: '7',
      medium: 'tamil',
      subject: 'Mathematics',
      question: 'Number System integers',
    });
    expect(match7).not.toBeNull();
    expect(match7!.concept.subjectName).toBe('Mathematics');

    for (const cls of ['2', '3', '4', '5', '6', '7', '8'] as const) {
      const questions = buildGroundedExamQuestionsFromKnowledgeBank({
        classLevel: cls,
        subject: 'Mathematics',
        examKind: 'daily_quiz',
        examId: `test-c${cls}-math`,
        questionCount: 4,
        includeDescriptive: false,
      });
      expect(questions).not.toBeNull();
      expect(questions!).toHaveLength(4);
    }
  });
});
