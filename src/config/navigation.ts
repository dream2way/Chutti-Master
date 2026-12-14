import type { PortalGroup, UserRole } from '@/types/domain';

export interface NavItem {
  label: string;
  shortLabel: string;
  href: string;
  iconName:
    | 'home'
    | 'bot'
    | 'book'
    | 'clipboard'
    | 'languages'
    | 'calendar'
    | 'trending'
    | 'user'
    | 'users'
    | 'graduation'
    | 'school'
    | 'shield'
    | 'library';
}

export const STUDENT_NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', shortLabel: 'Home', href: '/student', iconName: 'home' },
  { label: 'AI Teacher', shortLabel: 'AI Tutor', href: '/student/ai-teacher', iconName: 'bot' },
  { label: 'My Learning', shortLabel: 'Learn', href: '/student/learning', iconName: 'book' },
  { label: 'Practice & Exams', shortLabel: 'Exams', href: '/student/exams', iconName: 'clipboard' },
  { label: 'English Practice', shortLabel: 'English', href: '/student/english', iconName: 'languages' },
  { label: 'Study Planner', shortLabel: 'Planner', href: '/student/planner', iconName: 'calendar' },
  { label: 'My Progress', shortLabel: 'Progress', href: '/student/progress', iconName: 'trending' },
  { label: 'My Profile', shortLabel: 'Profile', href: '/student/profile', iconName: 'user' },
];

export const PORTAL_NAV_ITEMS: NavItem[] = [
  { label: 'Parent Portal', shortLabel: 'Parent', href: '/parent', iconName: 'users' },
  { label: 'Teacher Portal', shortLabel: 'Teacher', href: '/teacher', iconName: 'graduation' },
  { label: 'Principal Portal', shortLabel: 'Principal', href: '/principal', iconName: 'school' },
  { label: 'Curriculum Library', shortLabel: 'Curriculum', href: '/curriculum', iconName: 'library' },
  { label: 'Super Admin', shortLabel: 'Admin', href: '/admin', iconName: 'shield' },
];

export interface RolePortalMeta {
  role: UserRole;
  label: string;
  homeHref: string;
  portalGroup: PortalGroup;
  scopeSummary: string;
}

export const ROLE_PORTAL_META: Record<UserRole, RolePortalMeta> = {
  student: {
    role: 'student',
    label: 'Student',
    homeHref: '/student',
    portalGroup: 'student',
    scopeSummary: 'Own profile, learning records and permitted curriculum',
  },
  parent: {
    role: 'parent',
    label: 'Parent',
    homeHref: '/parent',
    portalGroup: 'parent',
    scopeSummary: 'Verified linked children only',
  },
  teacher: {
    role: 'teacher',
    label: 'Teacher',
    homeHref: '/teacher',
    portalGroup: 'teacher',
    scopeSummary: 'Assigned classes and their students',
  },
  principal: {
    role: 'principal',
    label: 'Principal',
    homeHref: '/principal',
    portalGroup: 'principal',
    scopeSummary: 'Own school academic oversight and reports',
  },
  school_admin: {
    role: 'school_admin',
    label: 'School Admin',
    homeHref: '/principal',
    portalGroup: 'principal',
    scopeSummary: 'Authorized operations within own school',
  },
  curriculum_reviewer: {
    role: 'curriculum_reviewer',
    label: 'Curriculum Reviewer',
    homeHref: '/curriculum',
    portalGroup: 'curriculum',
    scopeSummary: 'Assigned curriculum review and approval scope',
  },
  super_admin: {
    role: 'super_admin',
    label: 'Super Admin',
    homeHref: '/admin',
    portalGroup: 'admin',
    scopeSummary: 'Platform-wide operations; sensitive actions audited',
  },
};

export function inferPortalFromPathname(pathname: string): {
  portalGroup: PortalGroup;
  sectionLabel: string;
  pageLabel: string;
} {
  if (
    pathname === '/' ||
    pathname === '/login' ||
    pathname === '/register' ||
    pathname === '/forgot-password' ||
    pathname === '/reset-password' ||
    pathname === '/accept-invite' ||
    pathname === '/unauthorized'
  ) {
    const labelMap: Record<string, string> = {
      '/': 'Overview',
      '/login': 'Sign In',
      '/register': 'Register',
      '/forgot-password': 'Forgot Password',
      '/reset-password': 'Reset Password',
      '/accept-invite': 'Accept Invitation',
      '/unauthorized': 'Access Restricted',
    };
    return {
      portalGroup: pathname === '/' || pathname === '/unauthorized' ? 'public' : 'auth',
      sectionLabel: 'Chutti Master AI',
      pageLabel: labelMap[pathname] ?? 'Overview',
    };
  }

  const studentMatch = STUDENT_NAV_ITEMS.find((item) => item.href === pathname);
  if (studentMatch || pathname.startsWith('/student')) {
    return {
      portalGroup: 'student',
      sectionLabel: 'Student Workspace',
      pageLabel: studentMatch?.label ?? 'Student Workspace',
    };
  }

  const portalMatch = PORTAL_NAV_ITEMS.find((item) => pathname.startsWith(item.href));
  if (portalMatch) {
    const groupMap: Record<string, PortalGroup> = {
      '/parent': 'parent',
      '/teacher': 'teacher',
      '/principal': 'principal',
      '/curriculum': 'curriculum',
      '/admin': 'admin',
    };
    return {
      portalGroup: groupMap[portalMatch.href] ?? 'public',
      sectionLabel: portalMatch.label,
      pageLabel: portalMatch.label,
    };
  }

  return {
    portalGroup: 'public',
    sectionLabel: 'Workspace',
    pageLabel: 'Chutti Master AI',
  };
}
