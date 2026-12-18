import { z } from 'zod';

export const classLevelSchema = z.enum([
  'UKG',
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  '11',
  '12',
]);

export const mediumSchema = z.enum(['tamil', 'english']);

export const aiPromptSchema = z.object({
  question: z
    .string()
    .trim()
    .min(2, 'Please type at least 2 characters so your AI teacher can help.')
    .max(1500, 'Please keep your question under 1,500 characters.'),
  mode: z.enum(['simple', 'slow', 'hint_first', 'practice']),
  subject: z.string().trim().min(1).default('auto'),
  chapter: z.string().trim().optional(),
});

export const studyTaskSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, 'Enter a task name with at least 3 characters.')
    .max(120, 'Keep the task name under 120 characters.'),
  subject: z.string().trim().min(1, 'Select a subject.'),
  durationMinutes: z.number().int().min(5).max(180),
});

export const loginSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(3, 'Enter a valid email address or mobile number.'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters.'),
});

export const registerSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, 'Enter your full name (at least 2 characters).')
    .max(100),
  email: z.string().trim().email('Enter an email address in the format you@example.com.'),
  role: z.enum(['student', 'parent', 'teacher', 'school_admin']),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .regex(
      /^(?=.*\d)(?=.*[a-z])(?=.*[A-Z])(?=.*[\W_]).{8,}$/,
      'Use uppercase, lowercase, a number, and a special character.',
    ),
  guardianConsent: z.boolean(),
});

export const studentPreferencesSchema = z.object({
  preferSimpleExplanations: z.boolean(),
  slowLearningMode: z.boolean().optional().default(false),
  enableReminders: z.boolean(),
  reduceAnimations: z.boolean(),
  preferredExplanationLanguage: z.enum(['Tamil + English', 'Tamil', 'English']),
});

export const boardCodeSchema = z.enum(['TN_STATE', 'CBSE', 'ICSE']);

export const profileChangeRequestSchema = z
  .object({
    boardCode: boardCodeSchema.optional(),
    academicYear: z.string().trim().regex(/^\d{4}-\d{2}$/, 'Use format YYYY-YY (e.g. 2026-27).').optional(),
    classLevel: classLevelSchema.optional(),
    medium: mediumSchema.optional(),
    subjectGroup: z.string().trim().max(80).optional(),
    reason: z.string().trim().min(3, 'Briefly explain why you need this change.').max(240),
  })
  .refine(
    (val) =>
      Boolean(val.boardCode || val.academicYear || val.classLevel || val.medium || val.subjectGroup),
    { message: 'Select at least one curriculum profile field to change.' },
  );

export const parentApprovalDecisionSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
});

export const parentLinkStudentSchema = z.object({
  studentEmail: z.string().trim().email('Enter the student account email address.'),
});

export const workflowStatusSchema = z.enum([
  'draft',
  'processing',
  'review_required',
  'approved',
  'published',
  'archived',
]);

export const licenceStatusSchema = z.enum(['pending_verification', 'cleared', 'restricted']);

export const curriculumTransitionSchema = z.object({
  workflowStatus: workflowStatusSchema,
  licenceStatus: licenceStatusSchema.optional(),
  decisionNotes: z.string().trim().max(500).optional(),
});

export const curriculumEditionSchema = z.object({
  editionYear: z.string().trim().regex(/^\d{4}-\d{2}$/, 'Use format YYYY-YY (e.g. 2027-28).'),
  archivePrevious: z.boolean().default(false),
});

export const curriculumDraftSchema = z.object({
  classLevel: classLevelSchema,
  medium: mediumSchema,
  subject: z.string().trim().min(2, 'Enter a subject name.'),
  editionYear: z.string().trim().min(4, 'Enter the textbook edition year (e.g. 2026-27).'),
  sourceUrl: z.string().trim().url('Enter a valid official source URL.').or(z.literal('')),
});

export const curriculumPdfUploadSchema = z.object({
  classLevel: classLevelSchema,
  medium: mediumSchema,
  subject: z.string().trim().min(2, 'Enter a subject name.').max(100),
  editionYear: z.string().trim().regex(/^\d{4}-\d{2}$/, 'Use format YYYY-YY (e.g. 2026-27).'),
  subjectGroup: z.string().trim().max(80).optional(),
  sourceUrl: z.string().trim().url('Enter a valid official source URL.').or(z.literal('')).default(''),
  fileName: z
    .string()
    .trim()
    .min(5)
    .max(160)
    .refine((name) => name.toLowerCase().endsWith('.pdf'), 'File must have a .pdf extension.'),
  base64Pdf: z.string().min(8, 'Upload a valid PDF file.'),
  extractedPages: z
    .array(
      z.object({
        pageNumber: z.number().int().min(1),
        chapterTitle: z.string().trim().min(2).max(160),
        topics: z.array(z.string().trim().min(1).max(120)).default([]),
        learningObjective: z.string().trim().max(240).optional(),
        text: z.string().trim().max(8000),
      }),
    )
    .max(50)
    .optional(),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Enter an email address in the format you@example.com.'),
});

export const resetPasswordSchema = z.object({
  accessToken: z.string().trim().min(10, 'A valid recovery token is required.'),
  newPassword: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .regex(
      /^(?=.*\d)(?=.*[a-z])(?=.*[A-Z])(?=.*[\W_]).{8,}$/,
      'Use uppercase, lowercase, a number, and a special character.',
    ),
});

export const verifyOtpSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.'),
  token: z.string().trim().min(6, 'Enter the 6-digit verification code.').max(12),
  type: z.enum(['signup', 'recovery', 'email']).default('signup'),
});

export const homeworkImageSchema = z.object({
  subject: z.string().trim().min(1).default('auto'),
  mimeType: z.enum(['image/png', 'image/jpeg', 'image/webp']),
  fileName: z.string().trim().min(1).max(120),
  base64Data: z.string().min(8, 'Upload a valid homework photo.'),
  promptNote: z.string().trim().max(400).optional(),
});

export const voiceTeacherSchema = z.object({
  subject: z.string().trim().min(1).default('auto'),
  transcript: z.string().trim().min(2, 'Speak or enter your question.').max(1000),
  durationSeconds: z.number().int().min(1).max(90).default(10),
  mode: z.enum(['simple', 'slow', 'hint_first', 'practice']).default('simple'),
});

export const englishPracticeSchema = z.object({
  track: z.enum(['speaking', 'pronunciation', 'vocabulary', 'grammar']),
  promptTitle: z.string().trim().min(2).max(160),
  responseText: z.string().trim().min(4, 'Write or speak at least a short sentence.').max(1200),
});

export const examGenerateSchema = z.object({
  examKind: z.enum(['daily_quiz', 'weekly_test', 'monthly_test', 'model_exam']),
  title: z.string().trim().min(3, 'Enter an exam title.').max(120),
  subject: z.string().trim().min(2),
  classLevel: classLevelSchema,
  medium: mediumSchema,
  durationMinutes: z.number().int().min(5).max(180),
});

export const studentPracticeQuizSchema = z.object({
  subject: z.string().trim().min(1, 'Select a subject.').max(80).default('auto'),
  chapterNumber: z.number().int().min(1).max(30).optional(),
  questionCount: z.number().int().min(3).max(8).default(4),
});

export const examAutosaveSchema = z.object({
  submissionId: z.string().trim().min(3),
  answers: z.record(z.string(), z.string().max(4000)),
});

export const teacherGradingDecisionSchema = z.object({
  finalScore: z.number().min(0).max(100),
  teacherNotes: z.string().trim().min(2, 'Add brief teacher feedback.').max(500),
});

export const schoolSyllabusSchema = z.object({
  title: z.string().trim().min(3, 'Enter a syllabus title.').max(140),
  classLevel: classLevelSchema,
  subject: z.string().trim().min(2, 'Enter the subject name.').max(80),
  notes: z.string().trim().max(400).optional(),
});

export const adminApprovalSchema = z.object({
  action: z.enum(['approve', 'suspend', 'reinstate']),
  confirmed: z.literal(true, {
    error: 'Explicit confirmation is required for privileged admin actions.',
  }),
  reason: z.string().trim().min(3, 'Provide an audit reason.').max(240),
});

export const paymentOrderSchema = z.object({
  planCode: z.enum(['free-starter', 'student-monthly', 'parent-yearly', 'school-annual']),
  method: z.enum(['upi', 'card']),
});

export const notificationPreferencesSchema = z.object({
  inAppEnabled: z.boolean(),
  emailEnabled: z.boolean(),
  whatsappConsented: z.boolean(),
  pushEnabled: z.boolean(),
});

export const accountInvitationCreateSchema = z.object({
  email: z.string().trim().email('Enter a valid invitee email address.'),
  targetRole: z.enum([
    'principal',
    'school_admin',
    'teacher',
    'curriculum_reviewer',
    'super_admin',
  ]),
  schoolId: z.string().trim().min(3).max(80).optional(),
  confirmed: z.boolean().optional(),
});

export const accountInvitationAcceptSchema = z.object({
  token: z.string().trim().min(12, 'Invalid invitation token.'),
  fullName: z
    .string()
    .trim()
    .min(2, 'Enter your full name (at least 2 characters).')
    .max(100),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .regex(
      /^(?=.*\d)(?=.*[a-z])(?=.*[A-Z])(?=.*[\W_]).{8,}$/,
      'Use uppercase, lowercase, a number, and a special character.',
    ),
});

export const studentProfileUpdateSchema = z.object({
  dateOfBirth: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format for date of birth.')
    .refine((value) => {
      const [yearStr, monthStr, dayStr] = value.split('-');
      const year = Number(yearStr);
      const month = Number(monthStr);
      const day = Number(dayStr);
      const parsed = new Date(Date.UTC(year, month - 1, day));
      if (
        Number.isNaN(parsed.getTime()) ||
        parsed.getUTCFullYear() !== year ||
        parsed.getUTCMonth() + 1 !== month ||
        parsed.getUTCDate() !== day
      ) {
        return false;
      }
      const now = new Date();
      const age = (now.getTime() - parsed.getTime()) / (365.25 * 24 * 60 * 60 * 1000);
      return age >= 3 && age <= 25;
    }, 'Enter a valid date of birth (student age must be between 3 and 25 years).'),
});

export const teacherAssignmentCreateSchema = z.object({
  classId: z.string().trim().min(2, 'Select an assigned class.'),
  title: z.string().trim().min(3, 'Enter an assignment title.').max(140),
  subject: z.string().trim().min(2, 'Enter a subject.').max(80),
  dueDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format.'),
  instructions: z.string().trim().min(4).max(600),
});

export const homeworkSubmissionReviewSchema = z.object({
  submissionId: z.string().trim().min(2),
  teacherRemarks: z.string().trim().min(2).max(400),
  status: z.enum(['reviewed', 'needs_revision']),
});

export const schoolRegistrationSchema = z.object({
  name: z.string().trim().min(3, 'Enter the official school name.').max(140),
  code: z.string().trim().min(3, 'Enter the school code or UDISE ID.').max(40),
  city: z.string().trim().min(2).max(80),
  mediums: z.array(mediumSchema).min(1),
});

export const schoolMemberActionSchema = z.object({
  action: z.enum(['verify_teacher', 'assign_class', 'add_student']),
  memberName: z.string().trim().min(2).max(100),
  memberEmail: z.string().trim().email(),
  className: z.string().trim().min(2).max(60).optional(),
  subject: z.string().trim().min(2).max(80).optional(),
});

export const schoolSettingsSchema = z.object({
  academicYear: z.string().trim().regex(/^\d{4}-\d{2}$/, 'Use YYYY-YY format.'),
  allowSchoolSyllabus: z.boolean(),
  principalAlertsEnabled: z.boolean(),
  defaultExplanationLanguage: z.enum(['Tamil + English', 'Tamil', 'English']),
});

export const adminAiConfigSchema = z.object({
  defaultModel: z.enum([
    'gemini-3.8-flash',
    'gemini-3.5-flash',
    'gemini-3.5-flash-lite',
    'gpt-4o-mini',
    'gpt-4.1-mini',
  ]),
  maxTokensPerTurn: z.number().int().min(150).max(2000),
  dailyFreeQuota: z.number().int().min(5).max(100),
  strictGroundingRequired: z.boolean(),
  confirmed: z.literal(true, {
    error: 'Explicit confirmation is required to update AI configuration.',
  }),
  reason: z.string().trim().min(3, 'Provide an audit reason.').max(240),
});

export const adminUserRoleUpdateSchema = z.object({
  role: z.enum([
    'student',
    'parent',
    'teacher',
    'principal',
    'school_admin',
    'curriculum_reviewer',
    'super_admin',
  ]),
  action: z.enum(['grant', 'revoke']),
  confirmed: z.literal(true, {
    error: 'Explicit confirmation is required for role changes.',
  }),
  reason: z.string().trim().min(3, 'Provide an audit reason.').max(240),
});

export const adminBillingRefundSchema = z.object({
  orderId: z.string().trim().min(3, 'Select a valid payment order ID.'),
  confirmed: z.literal(true, {
    error: 'Explicit confirmation is required to issue a refund.',
  }),
  reason: z.string().trim().min(3, 'Provide an audit reason.').max(240),
});

export const adminSchoolCreateSchema = z.object({
  name: z.string().trim().min(3, 'Enter the official school name.').max(140),
  code: z.string().trim().min(3, 'Enter the school code or UDISE ID.').max(40),
  autoVerify: z.boolean().default(true),
  confirmed: z.literal(true, {
    error: 'Explicit confirmation is required to create a school tenant.',
  }),
  reason: z.string().trim().min(3, 'Provide an audit reason.').max(240),
});

export const adminSchoolMemberLinkSchema = z.object({
  email: z.string().trim().email('Enter the registered user email address.'),
  memberRole: z.enum(['principal', 'school_admin', 'teacher', 'student']),
  active: z.boolean().default(true),
  confirmed: z.literal(true, {
    error: 'Explicit confirmation is required to link a user to a school.',
  }),
  reason: z.string().trim().min(3, 'Provide an audit reason.').max(240),
});

export const subscriptionLifecycleSchema = z.object({
  action: z.enum(['renew', 'cancel', 'refund']),
  orderId: z.string().trim().min(3).optional(),
  reason: z.string().trim().max(240).optional(),
});

export const notificationTemplateDispatchSchema = z.object({
  templateCode: z.enum([
    'exam_reminder',
    'homework_reminder',
    'parent_weekly_alert',
    'principal_alert',
  ]),
  channel: z.enum(['in_app', 'email', 'whatsapp', 'push']),
  targetUserId: z.string().trim().min(3),
  variables: z.record(z.string(), z.string().max(160)).default({}),
});
