-- Phase 2 Security Boundary: Helper Functions, Row Level Security Policies & Private Storage

-- ============================================================================
-- 1. Security-Definer Role & Scope Helpers (safe against RLS recursion)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.has_role(target_role TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    WHERE ur.user_id = auth.uid()
      AND ur.role = target_role
  );
$$;

CREATE OR REPLACE FUNCTION public.is_verified_parent_of(target_student_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.parent_child_links pcl
    WHERE pcl.parent_user_id = auth.uid()
      AND pcl.student_user_id = target_student_id
      AND pcl.verified = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_school_staff(target_school_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.school_members sm
    WHERE sm.school_id = target_school_id
      AND sm.user_id = auth.uid()
      AND sm.active = true
      AND sm.member_role IN ('principal', 'school_admin', 'teacher')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_school_admin_or_principal(target_school_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.school_members sm
    WHERE sm.school_id = target_school_id
      AND sm.user_id = auth.uid()
      AND sm.active = true
      AND sm.member_role IN ('principal', 'school_admin')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_teacher_for_student(target_student_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.teacher_assignments ta
    JOIN public.student_enrollments se
      ON se.school_class_id = ta.school_class_id
     AND se.active = true
    WHERE ta.teacher_user_id = auth.uid()
      AND ta.active = true
      AND se.student_user_id = target_student_id
  );
$$;

-- ============================================================================
-- 2. Enable RLS on all protected tables
-- ============================================================================
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.learning_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_profile_change_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teacher_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.education_boards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_years ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mediums ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subject_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.textbooks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chapters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.learning_objectives ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.curriculum_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.curriculum_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.publishing_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_usage_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.retrieved_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_banks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grading_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.learning_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plan_entitlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- 3. Identity & Consent Policies
-- ============================================================================
CREATE POLICY profiles_update_own ON public.profiles
  FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

CREATE POLICY profiles_select_admin ON public.profiles
  FOR SELECT USING (public.has_role('super_admin'));

CREATE POLICY user_roles_select_own_or_admin ON public.user_roles
  FOR SELECT USING (auth.uid() = user_id OR public.has_role('super_admin'));

-- Prevent self-granting roles from client sessions; only service_role or super_admin manages roles
CREATE POLICY user_roles_manage_admin ON public.user_roles
  FOR ALL USING (public.has_role('super_admin'))
  WITH CHECK (public.has_role('super_admin'));

CREATE POLICY consent_records_select_scope ON public.consent_records
  FOR SELECT USING (
    auth.uid() = student_user_id
    OR auth.uid() = guardian_user_id
    OR public.is_verified_parent_of(student_user_id)
    OR public.has_role('super_admin')
  );

-- ============================================================================
-- 4. Student, Parent & Learning Preference Policies
-- ============================================================================
CREATE POLICY student_profiles_insert_own ON public.student_profiles
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY student_profiles_select_teacher ON public.student_profiles
  FOR SELECT USING (public.is_teacher_for_student(user_id));

CREATE POLICY learning_preferences_own ON public.learning_preferences
  FOR ALL USING (auth.uid() = student_user_id)
  WITH CHECK (auth.uid() = student_user_id);

CREATE POLICY learning_preferences_parent_read ON public.learning_preferences
  FOR SELECT USING (public.is_verified_parent_of(student_user_id));

CREATE POLICY parent_child_links_select_own ON public.parent_child_links
  FOR SELECT USING (auth.uid() = parent_user_id OR auth.uid() = student_user_id);

CREATE POLICY profile_change_requests_select ON public.student_profile_change_requests
  FOR SELECT USING (
    auth.uid() = student_user_id
    OR public.is_verified_parent_of(student_user_id)
    OR public.has_role('super_admin')
  );

CREATE POLICY profile_change_requests_insert_student ON public.student_profile_change_requests
  FOR INSERT WITH CHECK (auth.uid() = student_user_id AND auth.uid() = requested_by);

CREATE POLICY profile_change_requests_review_parent ON public.student_profile_change_requests
  FOR UPDATE USING (public.is_verified_parent_of(student_user_id))
  WITH CHECK (public.is_verified_parent_of(student_user_id));

-- ============================================================================
-- 5. School Tenant Isolation Policies
-- ============================================================================
CREATE POLICY schools_select_member_or_admin ON public.schools
  FOR SELECT USING (
    public.has_role('super_admin')
    OR EXISTS (
      SELECT 1 FROM public.school_members sm
      WHERE sm.school_id = schools.id AND sm.user_id = auth.uid() AND sm.active = true
    )
  );

CREATE POLICY school_members_select_own_school ON public.school_members
  FOR SELECT USING (
    auth.uid() = user_id
    OR public.is_school_admin_or_principal(school_id)
    OR public.has_role('super_admin')
  );

CREATE POLICY school_classes_select_school ON public.school_classes
  FOR SELECT USING (public.is_school_staff(school_id) OR public.has_role('super_admin'));

CREATE POLICY teacher_assignments_select_scope ON public.teacher_assignments
  FOR SELECT USING (
    auth.uid() = teacher_user_id
    OR public.is_school_admin_or_principal(school_id)
    OR public.has_role('super_admin')
  );

-- ============================================================================
-- 6. Curriculum Governance & Retrieval Policies
-- ============================================================================
CREATE POLICY reference_boards_read ON public.education_boards FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY reference_years_read ON public.academic_years FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY reference_classes_read ON public.classes FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY reference_mediums_read ON public.mediums FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY reference_groups_read ON public.subject_groups FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY reference_subjects_read ON public.subjects FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY source_documents_select_governed ON public.source_documents
  FOR SELECT USING (
    public.has_role('curriculum_reviewer')
    OR public.has_role('super_admin')
    OR (
      workflow_status = 'published'
      AND licence_status = 'cleared'
      AND (school_id IS NULL OR public.is_school_staff(school_id))
    )
  );

CREATE POLICY textbooks_select_governed ON public.textbooks
  FOR SELECT USING (
    public.has_role('curriculum_reviewer')
    OR public.has_role('super_admin')
    OR EXISTS (
      SELECT 1 FROM public.source_documents sd
      WHERE sd.id = textbooks.source_document_id
        AND sd.workflow_status = 'published'
        AND sd.licence_status = 'cleared'
    )
  );

CREATE POLICY chapters_select_governed ON public.chapters
  FOR SELECT USING (
    public.has_role('curriculum_reviewer')
    OR public.has_role('super_admin')
    OR EXISTS (
      SELECT 1 FROM public.textbooks tb
      JOIN public.source_documents sd ON sd.id = tb.source_document_id
      WHERE tb.id = chapters.textbook_id
        AND sd.workflow_status = 'published'
        AND sd.licence_status = 'cleared'
    )
  );

CREATE POLICY curriculum_chunks_select_permitted ON public.curriculum_chunks
  FOR SELECT USING (
    public.has_role('curriculum_reviewer')
    OR public.has_role('super_admin')
    OR (
      workflow_status = 'published'
      AND licence_status = 'cleared'
      AND (
        school_id IS NULL
        OR EXISTS (
          SELECT 1 FROM public.student_enrollments se
          WHERE se.student_user_id = auth.uid()
            AND se.school_id = curriculum_chunks.school_id
            AND se.active = true
        )
        OR public.is_school_staff(school_id)
      )
    )
  );

-- ============================================================================
-- 7. AI Conversations, Assessments, Progress, Commerce & Operations
-- ============================================================================
CREATE POLICY conversations_student_own ON public.conversations
  FOR ALL USING (auth.uid() = student_user_id)
  WITH CHECK (auth.uid() = student_user_id);

CREATE POLICY messages_student_own ON public.messages
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = messages.conversation_id AND c.student_user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = messages.conversation_id AND c.student_user_id = auth.uid()
    )
  );

CREATE POLICY ai_requests_select_own_or_admin ON public.ai_requests
  FOR SELECT USING (auth.uid() = user_id OR public.has_role('super_admin'));

CREATE POLICY ai_usage_events_select_own_or_admin ON public.ai_usage_events
  FOR SELECT USING (auth.uid() = user_id OR public.has_role('super_admin'));

CREATE POLICY submissions_student_or_teacher ON public.submissions
  FOR SELECT USING (
    auth.uid() = student_user_id
    OR public.is_verified_parent_of(student_user_id)
    OR public.is_teacher_for_student(student_user_id)
  );

CREATE POLICY grading_reviews_teacher_scope ON public.grading_reviews
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.submissions s
      WHERE s.id = grading_reviews.submission_id
        AND public.is_teacher_for_student(s.student_user_id)
    )
  );

CREATE POLICY lesson_progress_own_or_guardian ON public.lesson_progress
  FOR SELECT USING (
    auth.uid() = student_user_id
    OR public.is_verified_parent_of(student_user_id)
    OR public.is_teacher_for_student(student_user_id)
  );

CREATE POLICY study_plans_student_own ON public.study_plans
  FOR ALL USING (auth.uid() = student_user_id)
  WITH CHECK (auth.uid() = student_user_id);

CREATE POLICY plans_public_read ON public.plans FOR SELECT USING (active = true);

CREATE POLICY subscriptions_owner_read ON public.subscriptions
  FOR SELECT USING (
    auth.uid() = subscriber_user_id
    OR (school_id IS NOT NULL AND public.is_school_admin_or_principal(school_id))
    OR public.has_role('super_admin')
  );

CREATE POLICY invoices_owner_read ON public.invoices
  FOR SELECT USING (auth.uid() = user_id OR public.has_role('super_admin'));

CREATE POLICY notifications_own ON public.notifications
  FOR ALL USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY notification_preferences_own ON public.notification_preferences
  FOR ALL USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY support_tickets_own_or_admin ON public.support_tickets
  FOR ALL USING (auth.uid() = user_id OR public.has_role('super_admin'))
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY audit_logs_admin_read ON public.audit_logs
  FOR SELECT USING (public.has_role('super_admin'));

-- ============================================================================
-- 8. Private Storage Buckets (no public read access)
-- ============================================================================
INSERT INTO storage.buckets (id, name, public)
VALUES
  ('curriculum-sources', 'curriculum-sources', false),
  ('homework-uploads', 'homework-uploads', false),
  ('voice-media', 'voice-media', false)
ON CONFLICT (id) DO NOTHING;
