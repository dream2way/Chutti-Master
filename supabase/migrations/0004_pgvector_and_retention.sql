-- Phase 5 & 6: pgvector Similarity RPC & Conversation Retention Controls

CREATE INDEX IF NOT EXISTS idx_curriculum_chunks_embedding_ivfflat
  ON public.curriculum_chunks
  USING ivfflat (embedding vector_cosine_ops)
  WITH (lists = 50);

CREATE OR REPLACE FUNCTION public.match_curriculum_chunks(
  query_embedding VECTOR(1536),
  filter_board_code TEXT,
  filter_academic_year TEXT,
  filter_class_level TEXT,
  filter_medium TEXT,
  filter_subject TEXT DEFAULT NULL,
  match_count INT DEFAULT 6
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
    AND cc.embedding IS NOT NULL
  ORDER BY cc.embedding <=> query_embedding
  LIMIT GREATEST(1, LEAST(match_count, 20));
$$;

ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS retained_until TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '30 days');
