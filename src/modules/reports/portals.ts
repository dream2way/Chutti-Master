export interface LinkedChildSummary {
  id: string;
  name: string;
  classLabel: string;
  boardLabel: string;
  weeklyProgress: number;
  upcomingExam: string;
  pendingProfileRequest?: {
    id: string;
    summary: string;
    requestedAt: string;
  };
}

export const DEMO_LINKED_CHILDREN: LinkedChildSummary[] = [
  {
    id: 'child-1',
    name: 'Ananya K.',
    classLabel: 'Class 8 · English Medium',
    boardLabel: 'Tamil Nadu State Board',
    weeklyProgress: 78,
    upcomingExam: 'Science · Friday 10:00 AM',
    pendingProfileRequest: {
      id: 'req-101',
      summary: 'Enable Slow Learning Mode & Tamil + English bilingual explanations',
      requestedAt: 'Today, 8:45 AM',
    },
  },
  {
    id: 'child-2',
    name: 'Kavin K.',
    classLabel: 'Class 4 · Tamil Medium',
    boardLabel: 'Tamil Nadu State Board',
    weeklyProgress: 84,
    upcomingExam: 'Mathematics · Next Monday',
  },
];

export interface TeacherSubmissionRow {
  id: string;
  studentAlias: string;
  className: string;
  assignmentTitle: string;
  aiSuggestion: string;
  approvalStatus: 'pending_teacher_review' | 'approved';
}

export const DEMO_TEACHER_SUBMISSIONS: TeacherSubmissionRow[] = [
  {
    id: 'sub-1',
    studentAlias: 'Student #08A-12',
    className: 'Class 8A · Mathematics',
    assignmentTitle: 'Fractions & Rational Numbers Practice',
    aiSuggestion: 'AI-assisted draft: 8/10 · Needs support on negative denominators',
    approvalStatus: 'pending_teacher_review',
  },
  {
    id: 'sub-2',
    studentAlias: 'Student #08A-19',
    className: 'Class 8A · Mathematics',
    assignmentTitle: 'Fractions & Rational Numbers Practice',
    aiSuggestion: 'AI-assisted draft: 9/10 · Clear step-by-step working',
    approvalStatus: 'approved',
  },
];

export interface AdminApprovalItem {
  id: string;
  category: 'School Verification' | 'Curriculum Version' | 'Security Review';
  title: string;
  details: string;
  status: 'Pending' | 'In Review' | 'Approved';
}

export const DEMO_ADMIN_QUEUE: AdminApprovalItem[] = [
  {
    id: 'adm-1',
    category: 'School Verification',
    title: 'Bharathi Matric Higher Secondary School',
    details: 'Principal invite & school tenant verification awaiting document review',
    status: 'Pending',
  },
  {
    id: 'adm-2',
    category: 'Curriculum Version',
    title: 'TN State Board · 2026–27 Class 8 Pilot',
    details: 'Copyright & source-URL verification pending Curriculum Reviewer sign-off',
    status: 'In Review',
  },
  {
    id: 'adm-3',
    category: 'Security Review',
    title: 'RLS Policy Matrix Baseline',
    details: 'Scheduled for Phase 2 Supabase rollout before live student data',
    status: 'In Review',
  },
];
