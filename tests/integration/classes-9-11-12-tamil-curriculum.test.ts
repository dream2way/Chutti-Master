import { describe, expect, it } from 'vitest';
import {
  findMatchingKnowledgeConcept,
  getBundledRecordsForClassLevel,
} from '@/modules/curriculum/knowledge-bank';
import { getEligibleSubjectsForProfile } from '@/modules/users/profile-service';
import { buildGroundedExamQuestionsFromKnowledgeBank } from '@/modules/assessments/class10-exams';

type ProfileInput = Parameters<typeof getEligibleSubjectsForProfile>[0];

function makeProfile(classLevel: '9' | '11' | '12', medium: 'tamil' | 'english' = 'tamil'): ProfileInput {
  return {
    userId: `stu-cls-${classLevel}`,
    fullName: `Class ${classLevel} Student`,
    email: `cls${classLevel}@chuttimaster.local`,
    boardCode: 'TN_STATE',
    academicYear: '2026-27',
    classLevel,
    medium,
    preferences: {
      preferSimpleExplanations: true,
      slowLearningMode: false,
      enableReminders: true,
      reduceAnimations: false,
      preferredExplanationLanguage: medium === 'tamil' ? 'Tamil + English' : 'English',
    },
    verifiedParentNames: [],
  };
}

describe('Classes 9, 11, and 12 Tamil-medium knowledge bank integration', () => {
  it('loads expected unit counts and continuous volume numbering across Classes 9, 11, and 12', () => {
    const c9 = getBundledRecordsForClassLevel('9');
    const c11 = getBundledRecordsForClassLevel('11');
    const c12 = getBundledRecordsForClassLevel('12');

    expect(c9).toHaveLength(142);
    expect(c11).toHaveLength(512);
    expect(c12).toHaveLength(459);

    expect(c9.filter((r) => r.medium === 'tamil')).toHaveLength(71);
    expect(c9.filter((r) => r.medium === 'english')).toHaveLength(71);
    expect(c11.filter((r) => r.medium === 'tamil')).toHaveLength(251);
    expect(c11.filter((r) => r.medium === 'english')).toHaveLength(261);
    expect(c12.filter((r) => r.medium === 'tamil')).toHaveLength(227);
    expect(c12.filter((r) => r.medium === 'english')).toHaveLength(232);

    // Ensure every conceptSlug across 9, 11, 12 is unique
    const slugs = [...c9, ...c11, ...c12].map((r) => r.conceptSlug);
    expect(new Set(slugs).size).toBe(slugs.length);

    // Ensure multi-part books have continuous non-colliding chapter numbers per medium
    const c11Bio = c11.filter((r) => r.subjectName === 'Biology' && r.medium === 'tamil').map((r) => r.chapterNumber);
    expect(new Set(c11Bio).size).toBe(c11Bio.length);
    expect(Math.max(...c11Bio)).toBe(c11Bio.length);

    const c12Physics = c12.filter((r) => r.subjectName === 'Physics' && r.medium === 'tamil').map((r) => r.chapterNumber);
    expect(new Set(c12Physics).size).toBe(11);
    expect(Math.max(...c12Physics)).toBe(11);
  });

  it('builds eligible syllabus subjects filtered by medium for Classes 9, 11, and 12', () => {
    const c9Eligible = getEligibleSubjectsForProfile(makeProfile('9', 'tamil'));
    const c9Social = c9Eligible.subjects.find((s) => s.name === 'Social Science');
    expect(c9Social?.chaptersTotal).toBe(30);

    const c9EnglishMed = getEligibleSubjectsForProfile(makeProfile('9', 'english'));
    expect(c9EnglishMed.subjects.find((s) => s.name === 'Social Science')?.chaptersTotal).toBe(30);

    const c11Eligible = getEligibleSubjectsForProfile(makeProfile('11', 'tamil'));
    const c11Physics = c11Eligible.subjects.find((s) => s.name === 'Physics');
    expect(c11Physics?.chaptersTotal).toBe(11);

    const c12Eligible = getEligibleSubjectsForProfile(makeProfile('12', 'tamil'));
    const c12Commerce = c12Eligible.subjects.find((s) => s.name === 'Commerce');
    expect(c12Commerce?.chaptersTotal).toBe(28);
  });

  it('matches bilingual Tamil/English concepts and generates grounded exam questions for Classes 9, 11, and 12', async () => {
    const c9Match = await findMatchingKnowledgeConcept({
      boardCode: 'TN_STATE',
      academicYear: '2026-27',
      classLevel: '9',
      medium: 'tamil',
      subject: 'Science',
      question: 'இயக்கம் மற்றும் அளவீடு விளக்கம்',
    });
    expect(c9Match).not.toBeNull();

    const c11Match = await findMatchingKnowledgeConcept({
      boardCode: 'TN_STATE',
      academicYear: '2026-27',
      classLevel: '11',
      medium: 'tamil',
      subject: 'Accountancy',
      question: 'கணக்கியல் அறிமுகம்',
    });
    expect(c11Match).not.toBeNull();

    const c12Match = await findMatchingKnowledgeConcept({
      boardCode: 'TN_STATE',
      academicYear: '2026-27',
      classLevel: '12',
      medium: 'tamil',
      subject: 'Physics',
      question: 'நிலை மின்னியல் கதிர் ஒளியியல்',
    });
    expect(c12Match).not.toBeNull();

    const c9Exam = buildGroundedExamQuestionsFromKnowledgeBank({
      classLevel: '9',
      subject: 'Mathematics',
      examKind: 'daily_quiz',
      examId: 'test-c9-maths',
      questionCount: 4,
    });
    expect(c9Exam?.length).toBeGreaterThan(0);

    const c12Exam = buildGroundedExamQuestionsFromKnowledgeBank({
      classLevel: '12',
      subject: 'Computer Science',
      examKind: 'weekly_test',
      examId: 'test-c12-cs',
      questionCount: 4,
    });
    expect(c12Exam?.length).toBeGreaterThan(0);
  });
});
