export type UserRole =
  | 'student'
  | 'parent'
  | 'teacher'
  | 'principal'
  | 'school_admin'
  | 'curriculum_reviewer'
  | 'super_admin';

export type EducationBoardCode = 'TN_STATE' | 'CBSE' | 'ICSE';

export type Medium = 'tamil' | 'english';

export type ClassLevel =
  | 'UKG'
  | '1'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | '10'
  | '11'
  | '12';

export type CurriculumWorkflowStatus =
  | 'draft'
  | 'processing'
  | 'review_required'
  | 'approved'
  | 'published'
  | 'archived';

export type LicenceStatus = 'pending_verification' | 'cleared' | 'restricted';

export type TutorMode = 'simple' | 'slow' | 'hint_first' | 'practice';

export type PortalGroup =
  | 'public'
  | 'auth'
  | 'student'
  | 'parent'
  | 'teacher'
  | 'principal'
  | 'curriculum'
  | 'admin';

export interface CurriculumContext {
  boardCode: EducationBoardCode;
  boardName: string;
  academicYear: string;
  classLevel: ClassLevel;
  medium: Medium;
  subjectGroup?: string;
}

export interface SourceCitation {
  sourceDocumentId: string;
  textbookTitle: string;
  edition: string;
  chapterTitle: string;
  pageNumber?: number;
  licenceStatus: LicenceStatus;
}

export interface SubjectSummary {
  id: string;
  name: string;
  icon: string;
  chaptersTotal: number;
  chaptersCompleted: number;
  progressPercent: number;
  medium: Medium;
  needsSupportTopic?: string;
}

export interface StudyTask {
  id: string;
  title: string;
  subject: string;
  durationMinutes: number;
  scheduledTime: string;
  completed: boolean;
}

export interface NotificationItem {
  id: string;
  title: string;
  detail: string;
  timeLabel: string;
  unread: boolean;
  href?: string;
}

export interface StudentLearningPreferences {
  preferSimpleExplanations: boolean;
  slowLearningMode: boolean;
  enableReminders: boolean;
  reduceAnimations: boolean;
  preferredExplanationLanguage: 'Tamil + English' | 'Tamil' | 'English';
}

export interface StudentProfileRecord {
  userId: string;
  fullName: string;
  email: string;
  dateOfBirth?: string;
  boardCode: EducationBoardCode;
  academicYear: string;
  classLevel: ClassLevel;
  medium: Medium;
  subjectGroup?: string;
  preferences: StudentLearningPreferences;
  verifiedParentNames: string[];
}

export interface ProfileChangeRequestRecord {
  id: string;
  studentUserId: string;
  studentName: string;
  requestedBy: string;
  requestedChanges: {
    boardCode?: EducationBoardCode;
    academicYear?: string;
    classLevel?: ClassLevel;
    medium?: Medium;
    subjectGroup?: string;
  };
  reason?: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
}
