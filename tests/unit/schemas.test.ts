import { describe, expect, it } from 'vitest';
import {
  aiPromptSchema,
  curriculumDraftSchema,
  registerSchema,
  studyTaskSchema,
} from '@/lib/validation/schemas';

describe('Validation schemas', () => {
  it('validates AI teacher prompts and rejects empty input', () => {
    expect(
      aiPromptSchema.safeParse({
        question: 'Explain photosynthesis simply',
        mode: 'slow',
        subject: 'Science',
      }).success,
    ).toBe(true);

    expect(
      aiPromptSchema.safeParse({
        question: ' ',
        mode: 'simple',
        subject: 'Science',
      }).success,
    ).toBe(false);
  });

  it('enforces strong passwords on registration', () => {
    expect(
      registerSchema.safeParse({
        fullName: 'Ananya K',
        email: 'ananya@example.com',
        role: 'student',
        password: 'weak',
        guardianConsent: true,
      }).success,
    ).toBe(false);

    expect(
      registerSchema.safeParse({
        fullName: 'Ananya K',
        email: 'ananya@example.com',
        role: 'student',
        password: 'StrongPass@2026',
        guardianConsent: true,
      }).success,
    ).toBe(true);
  });

  it('validates study task duration bounds and curriculum drafts', () => {
    expect(
      studyTaskSchema.safeParse({
        title: 'Revise Chapter 3',
        subject: 'Mathematics',
        durationMinutes: 20,
      }).success,
    ).toBe(true);

    expect(
      curriculumDraftSchema.safeParse({
        classLevel: 'UKG',
        medium: 'tamil',
        subject: 'Early Learning',
        editionYear: '2026-27',
        sourceUrl: '',
      }).success,
    ).toBe(true);
  });
});
