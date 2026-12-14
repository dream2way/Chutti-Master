-- Phase 2 & 5 Baseline Reference Seed
-- Seeds Education Boards, Academic Year, Classes, Mediums, RBAC Matrix, and a Pilot Curriculum Sample.

INSERT INTO public.education_boards (code, name, active)
VALUES
  ('TN_STATE', 'Tamil Nadu State Board', true),
  ('CBSE', 'Central Board of Secondary Education (Future)', false),
  ('ICSE', 'Indian Certificate of Secondary Education (Future)', false)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.academic_years (code, starts_on, ends_on, is_current)
VALUES
  ('2026-27', '2026-06-01', '2027-04-30', true)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.classes (code, display_name, sort_order)
VALUES
  ('UKG', 'UKG (Early Learning)', 0),
  ('1', 'Class 1', 1),
  ('2', 'Class 2', 2),
  ('3', 'Class 3', 3),
  ('4', 'Class 4', 4),
  ('5', 'Class 5', 5),
  ('6', 'Class 6', 6),
  ('7', 'Class 7', 7),
  ('8', 'Class 8', 8),
  ('9', 'Class 9', 9),
  ('10', 'Class 10', 10),
  ('11', 'Class 11', 11),
  ('12', 'Class 12', 12)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.mediums (code, display_name)
VALUES
  ('tamil', 'Tamil Medium'),
  ('english', 'English Medium')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.permissions (code, description)
VALUES
  ('student:read_own', 'Read own student profile and progress'),
  ('student:use_ai_teacher', 'Interact with AI Personal Teacher within curriculum bounds'),
  ('student:take_exam', 'Attempt assigned quizzes and exams'),
  ('parent:read_linked_children', 'View verified linked children progress and reports'),
  ('parent:approve_profile_change', 'Approve or reject child curriculum/profile changes'),
  ('teacher:read_assigned_classes', 'View assigned classes and enrolled students'),
  ('teacher:manage_assignments', 'Create and review homework assignments'),
  ('teacher:approve_ai_grading', 'Review and finalize AI-assisted grading'),
  ('school:manage_members', 'Manage verified school teachers and student enrollments'),
  ('school:read_reports', 'View school-wide academic and AI reports'),
  ('school:manage_syllabus', 'Upload and approve school-specific syllabus material'),
  ('curriculum:review', 'Review textbook metadata, OCR quality and rights verification'),
  ('curriculum:publish', 'Publish licence-cleared curriculum to vector retrieval'),
  ('admin:manage_platform', 'Platform-wide administration and school verification'),
  ('admin:read_audit_logs', 'Read immutable platform audit logs')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.role_permissions (role, permission_code)
VALUES
  ('student', 'student:read_own'),
  ('student', 'student:use_ai_teacher'),
  ('student', 'student:take_exam'),
  ('parent', 'parent:read_linked_children'),
  ('parent', 'parent:approve_profile_change'),
  ('teacher', 'teacher:read_assigned_classes'),
  ('teacher', 'teacher:manage_assignments'),
  ('teacher', 'teacher:approve_ai_grading'),
  ('principal', 'school:manage_members'),
  ('principal', 'school:read_reports'),
  ('principal', 'school:manage_syllabus'),
  ('school_admin', 'school:manage_members'),
  ('school_admin', 'school:manage_syllabus'),
  ('curriculum_reviewer', 'curriculum:review'),
  ('curriculum_reviewer', 'curriculum:publish'),
  ('super_admin', 'admin:manage_platform'),
  ('super_admin', 'admin:read_audit_logs'),
  ('super_admin', 'curriculum:review'),
  ('super_admin', 'curriculum:publish')
ON CONFLICT (role, permission_code) DO NOTHING;

INSERT INTO public.plans (code, name, audience, billing_interval, price_inr, active)
VALUES
  ('free-starter', 'Free Starter Plan', 'free', 'free', 0, true),
  ('student-monthly', 'Student Plus Monthly', 'student', 'monthly', 299, true),
  ('parent-yearly', 'Family Annual Plan', 'parent', 'yearly', 2999, true),
  ('school-annual', 'School Campus Annual', 'school', 'yearly', 24999, true)
ON CONFLICT (code) DO NOTHING;

-- Pilot Curriculum Sample (one published & licence-cleared open-license sample, one pending review)
INSERT INTO public.source_documents (
  id,
  board_code,
  academic_year,
  class_level,
  medium,
  subject_name,
  edition,
  source_url,
  licence_status,
  workflow_status
)
VALUES
  (
    '11111111-1111-4111-8111-111111111101',
    'TN_STATE',
    '2026-27',
    '8',
    'english',
    'Mathematics',
    '2026-27',
    'https://tnschools.gov.in/curriculum-pilot-open-sample',
    'cleared',
    'published'
  ),
  (
    '11111111-1111-4111-8111-111111111102',
    'TN_STATE',
    '2026-27',
    '8',
    'english',
    'Science',
    '2026-27',
    NULL,
    'pending_verification',
    'review_required'
  )
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.curriculum_chunks (
  id,
  source_document_id,
  board_code,
  academic_year,
  class_level,
  medium,
  subject_name,
  page_number,
  chunk_index,
  content,
  licence_status,
  workflow_status
)
VALUES
  (
    '22222222-2222-4222-8222-222222222201',
    '11111111-1111-4111-8111-111111111101',
    'TN_STATE',
    '2026-27',
    '8',
    'english',
    'Mathematics',
    45,
    1,
    'Standard algebraic identity: (a + b)^2 = a^2 + 2ab + b^2. Use geometric area splitting of a square of side (a + b) to verify the middle term 2ab.',
    'cleared',
    'published'
  ),
  (
    '22222222-2222-4222-8222-222222222202',
    '11111111-1111-4111-8111-111111111102',
    'TN_STATE',
    '2026-27',
    '8',
    'english',
    'Science',
    42,
    1,
    'Unverified draft sample on photosynthesis; must remain excluded from AI retrieval until licence_status is cleared and workflow_status is published.',
    'pending_verification',
    'review_required'
  )
ON CONFLICT (id) DO NOTHING;
