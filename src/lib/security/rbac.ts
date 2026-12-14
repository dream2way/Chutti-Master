import type { PortalGroup, UserRole } from '@/types/domain';

export type Permission =
  | 'student:read_own'
  | 'student:use_ai_teacher'
  | 'student:take_exam'
  | 'parent:read_linked_children'
  | 'parent:approve_profile_change'
  | 'teacher:read_assigned_classes'
  | 'teacher:manage_assignments'
  | 'teacher:approve_ai_grading'
  | 'school:manage_members'
  | 'school:read_reports'
  | 'school:manage_syllabus'
  | 'curriculum:review'
  | 'curriculum:publish'
  | 'admin:manage_platform'
  | 'admin:read_audit_logs';

export const ROLE_PERMISSIONS: Record<UserRole, readonly Permission[]> = {
  student: ['student:read_own', 'student:use_ai_teacher', 'student:take_exam'],
  parent: ['parent:read_linked_children', 'parent:approve_profile_change'],
  teacher: [
    'teacher:read_assigned_classes',
    'teacher:manage_assignments',
    'teacher:approve_ai_grading',
  ],
  principal: ['school:manage_members', 'school:read_reports', 'school:manage_syllabus'],
  school_admin: ['school:manage_members', 'school:manage_syllabus'],
  curriculum_reviewer: ['curriculum:review', 'curriculum:publish'],
  super_admin: [
    'admin:manage_platform',
    'admin:read_audit_logs',
    'curriculum:review',
    'curriculum:publish',
  ],
};

const PORTAL_ALLOWED_ROLES: Record<PortalGroup, readonly UserRole[]> = {
  public: [
    'student',
    'parent',
    'teacher',
    'principal',
    'school_admin',
    'curriculum_reviewer',
    'super_admin',
  ],
  auth: [
    'student',
    'parent',
    'teacher',
    'principal',
    'school_admin',
    'curriculum_reviewer',
    'super_admin',
  ],
  student: ['student'],
  parent: ['parent'],
  teacher: ['teacher'],
  principal: ['principal', 'school_admin'],
  curriculum: ['curriculum_reviewer', 'super_admin'],
  admin: ['super_admin'],
};

export function hasPermission(roles: readonly UserRole[], permission: Permission): boolean {
  return roles.some((role) => ROLE_PERMISSIONS[role]?.includes(permission) ?? false);
}

export function canAccessPortal(roles: readonly UserRole[], portal: PortalGroup): boolean {
  const allowed = PORTAL_ALLOWED_ROLES[portal];
  return roles.some((role) => allowed.includes(role));
}
