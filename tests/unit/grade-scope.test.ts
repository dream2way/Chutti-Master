import { describe, expect, it } from 'vitest';
import { checkGradeAndStudyScope, getEligibleSubjectNamesForGrade } from '@/lib/ai/grade-scope';

describe('Grade-only and study-only AI scope guard', () => {
  it('allows subjects belonging to the student enrolled grade', () => {
    const class4Subjects = getEligibleSubjectNamesForGrade('4');
    expect(class4Subjects).toContain('Mathematics');
    expect(class4Subjects).not.toContain('Physics');

    const ok = checkGradeAndStudyScope({
      question: 'How do we multiply two-digit numbers?',
      subject: 'Mathematics',
      classLevel: '4',
      medium: 'tamil',
    });
    expect(ok.allowed).toBe(true);
  });

  it('blocks subjects outside the student enrolled grade', () => {
    const blocked = checkGradeAndStudyScope({
      question: 'Explain Newton second law',
      subject: 'Physics',
      classLevel: '4',
      medium: 'english',
    });
    expect(blocked.allowed).toBe(false);
    expect(blocked.reason).toBe('subject_not_in_grade');
    expect(blocked.refusalMessage).toContain('Class 4');
  });

  it('blocks questions asking about a different grade or competitive/college exams', () => {
    const otherGrade = checkGradeAndStudyScope({
      question: 'Teach me Class 12 integration formulas',
      subject: 'Mathematics',
      classLevel: '8',
      medium: 'english',
    });
    expect(otherGrade.allowed).toBe(false);
    expect(otherGrade.reason).toBe('other_grade_requested');

    const jee = checkGradeAndStudyScope({
      question: 'Solve this JEE advanced calculus question',
      subject: 'Mathematics',
      classLevel: '8',
      medium: 'english',
    });
    expect(jee.allowed).toBe(false);
    expect(jee.reason).toBe('other_grade_requested');
  });

  it('blocks general non-study knowledge outside school curriculum', () => {
    const nonStudy = checkGradeAndStudyScope({
      question: 'Who won yesterday IPL cricket match score and bitcoin price?',
      subject: 'English',
      classLevel: '8',
      medium: 'english',
    });
    expect(nonStudy.allowed).toBe(false);
    expect(nonStudy.reason).toBe('non_study_knowledge');
    expect(nonStudy.refusalMessage).toContain('Class 8');
  });
});
