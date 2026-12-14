import { describe, expect, it } from 'vitest';
import { canAccessPortal, hasPermission } from '@/lib/security/rbac';

describe('RBAC permissions and portal boundaries', () => {
  it('allows students only in student/public/auth portals', () => {
    expect(canAccessPortal(['student'], 'student')).toBe(true);
    expect(canAccessPortal(['student'], 'parent')).toBe(false);
    expect(canAccessPortal(['student'], 'teacher')).toBe(false);
    expect(canAccessPortal(['student'], 'principal')).toBe(false);
    expect(canAccessPortal(['student'], 'admin')).toBe(false);
  });

  it('enforces teacher approval boundary separately from admin', () => {
    expect(hasPermission(['teacher'], 'teacher:approve_ai_grading')).toBe(true);
    expect(hasPermission(['teacher'], 'admin:manage_platform')).toBe(false);
    expect(hasPermission(['parent'], 'parent:approve_profile_change')).toBe(true);
    expect(hasPermission(['parent'], 'teacher:manage_assignments')).toBe(false);
  });

  it('supports multi-role accounts without conflating scopes', () => {
    expect(canAccessPortal(['parent', 'teacher'], 'parent')).toBe(true);
    expect(canAccessPortal(['parent', 'teacher'], 'teacher')).toBe(true);
    expect(canAccessPortal(['parent', 'teacher'], 'admin')).toBe(false);
  });

  it('grants curriculum reviewers publish scope but not platform admin', () => {
    expect(hasPermission(['curriculum_reviewer'], 'curriculum:publish')).toBe(true);
    expect(hasPermission(['curriculum_reviewer'], 'admin:read_audit_logs')).toBe(false);
    expect(hasPermission(['super_admin'], 'admin:read_audit_logs')).toBe(true);
  });
});
