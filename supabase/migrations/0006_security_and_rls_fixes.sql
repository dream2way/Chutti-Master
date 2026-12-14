-- Forward-safe corrective migration for RLS tenant isolation, retention defaults, and vector indexes

-- 1. Enforce conversation retention default & backfill null rows
ALTER TABLE public.conversations
  ALTER COLUMN retained_until SET DEFAULT (now() + interval '30 days');

UPDATE public.conversations
  SET retained_until = created_at + interval '30 days'
  WHERE retained_until IS NULL;

-- 2. Drop redundant ivfflat index (hnsw index idx_curriculum_chunks_embedding_hnsw is already present)
DROP INDEX IF EXISTS public.idx_curriculum_chunks_embedding_ivfflat;

-- 3. Tighten textbook & chapter RLS policies to match school tenant isolation
DROP POLICY IF EXISTS textbooks_select_governed ON public.textbooks;
CREATE POLICY textbooks_select_governed ON public.textbooks
  FOR SELECT USING (
    public.has_role('curriculum_reviewer')
    OR public.has_role('super_admin')
    OR EXISTS (
      SELECT 1 FROM public.source_documents sd
      WHERE sd.id = textbooks.source_document_id
        AND sd.workflow_status = 'published'
        AND sd.licence_status = 'cleared'
        AND (
          sd.school_id IS NULL
          OR public.is_school_staff(sd.school_id)
          OR EXISTS (
            SELECT 1 FROM public.student_enrollments se
            WHERE se.student_user_id = auth.uid()
              AND se.school_id = sd.school_id
              AND se.active = true
          )
        )
    )
  );

DROP POLICY IF EXISTS chapters_select_governed ON public.chapters;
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
        AND (
          sd.school_id IS NULL
          OR public.is_school_staff(sd.school_id)
          OR EXISTS (
            SELECT 1 FROM public.student_enrollments se
            WHERE se.student_user_id = auth.uid()
              AND se.school_id = sd.school_id
              AND se.active = true
          )
        )
    )
  );

-- 4. Prevent cross-tenant leakage in match_curriculum_chunks RPC
CREATE OR REPLACE FUNCTION public.match_curriculum_chunks(
  query_embedding VECTOR(1536),
  filter_board_code TEXT,
  filter_academic_year TEXT,
  filter_class_level TEXT,
  filter_medium TEXT,
  filter_subject TEXT DEFAULT NULL,
  match_count INT DEFAULT 6,
  filter_school_id UUID DEFAULT NULL
)
RETURNS TABLE (
  id UUID,
  source_document_id UUID,
  board_code TEXT,
  academic_year TEXT,
  class_level TEXT,
  medium TEXT,
  subject_name TEXT,
  page_number INT,
  content TEXT,
  licence_status TEXT,
  workflow_status TEXT,
  similarity FLOAT
)
LANGUAGE sql
STABLE
AS $$
  SELECT
    cc.id,
    cc.source_document_id,
    cc.board_code,
    cc.academic_year,
    cc.class_level,
    cc.medium,
    cc.subject_name,
    cc.page_number,
    cc.content,
    cc.licence_status,
    cc.workflow_status,
    1 - (cc.embedding <=> query_embedding) AS similarity
  FROM public.curriculum_chunks cc
  WHERE cc.workflow_status = 'published'
    AND cc.licence_status = 'cleared'
    AND cc.board_code = filter_board_code
    AND cc.academic_year = filter_academic_year
    AND cc.class_level = filter_class_level
    AND cc.medium = filter_medium
    AND (filter_subject IS NULL OR lower(cc.subject_name) = lower(filter_subject))
    AND (cc.school_id IS NULL OR (filter_school_id IS NOT NULL AND cc.school_id = filter_school_id))
    AND cc.embedding IS NOT NULL
  ORDER BY cc.embedding <=> query_embedding
  LIMIT GREATEST(1, LEAST(match_count, 20));
$$;

-- 5. Explicit baseline RLS policies for tables previously left without policies
DROP POLICY IF EXISTS plans_select_public ON public.plans;
CREATE POLICY plans_select_public ON public.plans
  FOR SELECT USING (active = true OR public.has_role('super_admin'));

DROP POLICY IF EXISTS learning_events_owner_all ON public.learning_events;
CREATE POLICY learning_events_owner_all ON public.learning_events
  FOR ALL USING (student_user_id = auth.uid() OR public.has_role('super_admin'))
  WITH CHECK (student_user_id = auth.uid() OR public.has_role('super_admin'));

DROP POLICY IF EXISTS payment_orders_owner_select ON public.payment_orders;
CREATE POLICY payment_orders_owner_select ON public.payment_orders
  FOR SELECT USING (payer_user_id = auth.uid() OR public.has_role('super_admin'));

DROP POLICY IF EXISTS invoices_owner_select ON public.invoices;
CREATE POLICY invoices_owner_select ON public.invoices
  FOR SELECT USING (user_id = auth.uid() OR public.has_role('super_admin'));

DROP POLICY IF EXISTS reports_owner_select ON public.reports;
CREATE POLICY reports_owner_select ON public.reports
  FOR SELECT USING (
    owner_user_id = auth.uid()
    OR (school_id IS NOT NULL AND public.is_school_staff(school_id))
    OR public.has_role('super_admin')
  );

DROP POLICY IF EXISTS student_enrollments_tenant_select ON public.student_enrollments;
CREATE POLICY student_enrollments_tenant_select ON public.student_enrollments
  FOR SELECT USING (
    student_user_id = auth.uid()
    OR public.is_school_staff(school_id)
    OR public.has_role('super_admin')
  );

DROP POLICY IF EXISTS teacher_assignments_tenant_select ON public.teacher_assignments;
CREATE POLICY teacher_assignments_tenant_select ON public.teacher_assignments
  FOR SELECT USING (
    teacher_user_id = auth.uid()
    OR public.is_school_staff(school_id)
    OR public.has_role('super_admin')
  );

DROP POLICY IF EXISTS school_classes_tenant_select ON public.school_classes;
CREATE POLICY school_classes_tenant_select ON public.school_classes
  FOR SELECT USING (
    public.is_school_staff(school_id)
    OR public.has_role('super_admin')
  );

DROP POLICY IF EXISTS exams_select_published_or_staff ON public.exams;
CREATE POLICY exams_select_published_or_staff ON public.exams
  FOR SELECT USING (
    status = 'published'
    OR created_by = auth.uid()
    OR (school_id IS NOT NULL AND public.is_school_staff(school_id))
    OR public.has_role('super_admin')
  );

DROP POLICY IF EXISTS submissions_owner_or_staff ON public.submissions;
CREATE POLICY submissions_owner_or_staff ON public.submissions
  FOR ALL USING (
    student_user_id = auth.uid()
    OR public.has_role('super_admin')
  )
  WITH CHECK (
    student_user_id = auth.uid()
    OR public.has_role('super_admin')
  );
