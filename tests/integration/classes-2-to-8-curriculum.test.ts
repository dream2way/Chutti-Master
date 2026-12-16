import { describe, expect, it } from 'vitest';
import {
  findMatchingKnowledgeConcept,
  getBundledRecordsForClassLevel,
} from '@/modules/curriculum/knowledge-bank';
import { buildGroundedExamQuestionsFromKnowledgeBank } from '@/modules/assessments/class10-exams';
import { getEligibleSubjectsForProfile } from '@/modules/users/profile-service';
import type { ClassLevel } from '@/types/domain';

const EXPECTED_COUNTS: Record<'2' | '3' | '4' | '5' | '6' | '7' | '8', number> = {
  '2': 31,
  '3': 35,
  '4': 69,
  '5': 63,
  '6': 77,
  '7': 79,
  '8': 71,
};

describe('Classes 2 to 8 Bundled Knowledge Bank & Curriculum Wiring', () => {
  it('loads all 425 enriched bilingual lessons across Classes 2 to 8', () => {
    let total = 0;
    for (const [cls, count] of Object.entries(EXPECTED_COUNTS) as Array<[ClassLevel, number]>) {
      const records = getBundledRecordsForClassLevel(cls);
      expect(records).toHaveLength(count);
      expect(records.every((r) => Boolean(r.explanationTa) && Boolean(r.explanationEn))).toBe(true);
      total += records.length;
    }
    expect(total).toBe(425);
  });

  it('populates subject chapters for Classes 2 to 7 from ingested textbooks', () => {
    for (const cls of ['2', '3', '4', '5', '6', '7'] as const) {
      const eligible = getEligibleSubjectsForProfile({
        userId: `00000000-0000-4000-8000-00000000009${cls}`,
        email: `class${cls}@chuttimaster.local`,
        fullName: `Student ${cls}`,
        boardCode: 'TN_STATE',
        academicYear: '2026-27',
        classLevel: cls,
        medium: 'tamil',
        preferences: {
          preferSimpleExplanations: true,
          slowLearningMode: false,
          enableReminders: true,
          reduceAnimations: false,
          preferredExplanationLanguage: 'Tamil + English',
        },
        verifiedParentNames: [],
      });
      expect(eligible.subjects.length).toBeGreaterThanOrEqual(4);
      expect(eligible.subjects.some((s) => s.chapters.length >= 4)).toBe(true);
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
