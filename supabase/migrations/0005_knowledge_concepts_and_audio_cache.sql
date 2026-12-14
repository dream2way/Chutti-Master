-- Phase 15: Own Knowledge Model (Structured Bilingual Concepts)
-- and Persistent Tamil/English Neural TTS Audio Cache

-- ============================================================================
-- 1. Structured Curriculum Concepts Bank
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.curriculum_concepts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_document_id UUID NOT NULL REFERENCES public.source_documents(id) ON DELETE CASCADE,
  board_code TEXT NOT NULL DEFAULT 'TN_STATE',
  academic_year TEXT NOT NULL DEFAULT '2026-27',
  class_level TEXT NOT NULL,
  medium TEXT NOT NULL CHECK (medium IN ('tamil', 'english')),
  subject_name TEXT NOT NULL,
  chapter_number INT NOT NULL,
  chapter_title_ta TEXT NOT NULL,
  chapter_title_en TEXT NOT NULL,
  concept_slug TEXT NOT NULL,
  concept_title_ta TEXT NOT NULL,
  concept_title_en TEXT NOT NULL,
  keywords TEXT[] NOT NULL DEFAULT '{}'::TEXT[],
  explanation_ta TEXT NOT NULL,
  explanation_en TEXT NOT NULL,
  worked_example_ta TEXT,
  worked_example_en TEXT,
  quick_check_ta TEXT,
  quick_check_en TEXT,
  page_start INT,
  page_end INT,
  licence_status TEXT NOT NULL DEFAULT 'cleared'
    CHECK (licence_status IN ('pending_verification', 'cleared', 'restricted')),
  workflow_status TEXT NOT NULL DEFAULT 'published'
    CHECK (workflow_status IN ('draft', 'processing', 'review_required', 'approved', 'published', 'archived')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (board_code, academic_year, class_level, medium, subject_name, concept_slug)
);

CREATE INDEX IF NOT EXISTS idx_curriculum_concepts_scope
  ON public.curriculum_concepts (board_code, academic_year, class_level, medium, subject_name, chapter_number);

CREATE INDEX IF NOT EXISTS idx_curriculum_concepts_keywords
  ON public.curriculum_concepts USING gin (keywords);

-- ============================================================================
-- 2. Persistent Neural TTS Audio Cache (eliminates repeated TTS API calls/quotas)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.tts_audio_cache (
  cache_key TEXT PRIMARY KEY,
  language TEXT NOT NULL CHECK (language IN ('ta-IN', 'en-IN')),
  slow_mode BOOLEAN NOT NULL DEFAULT false,
  text_preview TEXT NOT NULL,
  model_used TEXT NOT NULL,
  mime_type TEXT NOT NULL DEFAULT 'audio/wav',
  audio_base64 TEXT NOT NULL,
  hit_count INT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_used_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tts_audio_cache_lang_used
  ON public.tts_audio_cache (language, last_used_at DESC);

DROP TRIGGER IF EXISTS trg_curriculum_concepts_updated_at ON public.curriculum_concepts;
CREATE TRIGGER trg_curriculum_concepts_updated_at
  BEFORE UPDATE ON public.curriculum_concepts
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.curriculum_concepts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tts_audio_cache ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS curriculum_concepts_select_published ON public.curriculum_concepts;
DROP POLICY IF EXISTS curriculum_concepts_reviewer_manage ON public.curriculum_concepts;

-- Published, licence-cleared concepts are readable by signed-in learners
CREATE POLICY curriculum_concepts_select_published ON public.curriculum_concepts
  FOR SELECT
  USING (
    auth.role() = 'authenticated'
    AND workflow_status = 'published'
    AND licence_status = 'cleared'
  );

CREATE POLICY curriculum_concepts_reviewer_manage ON public.curriculum_concepts
  FOR ALL
  USING (public.has_role('curriculum_reviewer') OR public.has_role('super_admin'))
  WITH CHECK (public.has_role('curriculum_reviewer') OR public.has_role('super_admin'));
