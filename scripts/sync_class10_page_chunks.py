"""
Indexes full page-level sub-chunks across ALL 5 Class 10 Samacheer Kalvi textbooks
(Mathematics, Science, Social Science, English, Tamil) without 7,200-char cutoff,
and syncs updated curriculum_concepts (including full Optics unit coverage) to Supabase.

Usage:
  python scripts/sync_class10_page_chunks.py
"""

from __future__ import annotations

import json
import re
import uuid
from pathlib import Path
from typing import Any

import pymupdf

from ingest_class10_all_subjects import (
    BOOK_SPECS,
    OUT_JSON_PATH,
    extract_unit_spans,
    load_env,
    supabase_rest,
)
from ingest_class10_maths_ta import CHAPTER_SPECS, SEED_DOC_ID

ROOT_DIR = Path(__file__).resolve().parent.parent


def clean_pdf_page_text(raw: str) -> str:
    text = raw.replace("\r", "\n")
    text = re.sub(r"www\.tntextbooks\.net", "", text)
    text = re.sub(r"\d{1,2}[-/]\d{1,2}[-/]\d{2,4}\s+\d{1,2}:\d{2}:\d{2}\s*(?:AM|PM)?", "", text)
    text = re.sub(r"10th_[A-Za-z0-9_ .-]+\.indd.*", "", text)
    # Remove replacement glyphs and doubled Tamil vowel/pulli signs from InDesign PDF export
    text = text.replace("\ufffd", "")
    for ch in ("ா", "்", "ு", "ூ", "ெ", "ே", "ை", "ி", "ீ"):
        text = text.replace(ch + ch, ch)
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{2,}", "\n", text)
    return text.strip()


def build_page_subchunks(
    doc: pymupdf.Document,
    doc_id: str,
    subject: str,
    medium: str,
    unit_no: int,
    unit_label: str,
    p_start: int,
    p_end: int,
    start_chunk_index: int,
) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    idx = start_chunk_index
    step = 2
    for p in range(p_start, p_end + 1, step):
        p2 = min(p_end, p + step - 1)
        texts = []
        for page_num in range(p, p2 + 1):
            if 1 <= page_num <= len(doc):
                t = clean_pdf_page_text(doc[page_num - 1].get_text("text"))
                if t:
                    texts.append(f"[p.{page_num}] {t}")
        joined = "\n".join(texts).strip()
        if len(joined) < 40:
            continue
        content = f"{unit_label}\n{joined}"[:3600]
        rows.append(
            {
                "id": str(uuid.uuid5(uuid.NAMESPACE_DNS, f"{doc_id}:pagechunk:u{unit_no}:p{p}-{p2}")),
                "source_document_id": doc_id,
                "board_code": "TN_STATE",
                "academic_year": "2026-27",
                "class_level": "10",
                "medium": medium,
                "subject_name": subject,
                "page_number": int(p),
                "chunk_index": idx,
                "content": content,
                "licence_status": "cleared",
                "workflow_status": "published",
            }
        )
        idx += 1
    return rows


def main() -> None:
    env = load_env(ROOT_DIR / ".env.local")
    sb_url = env.get("NEXT_PUBLIC_SUPABASE_URL", "")
    sb_key = env.get("SUPABASE_SERVICE_ROLE_KEY", "") or env.get("SUPABASE_SECRET_KEY", "")
    if not sb_url or not sb_key:
        raise RuntimeError("Supabase env vars missing in .env.local")

    # 1. Sync updated Class 10 subjects concepts (including expanded science-u2 Optics)
    bundle = json.loads(OUT_JSON_PATH.read_text(encoding="utf-8"))
    records: list[dict[str, Any]] = bundle.get("concepts", [])

    for spec in BOOK_SPECS:
        doc_id = spec["sourceDocumentId"]
        sub_records = [r for r in records if r["sourceDocumentId"] == doc_id]
        if not sub_records:
            continue

        concept_rows = [
            {
                "id": str(uuid.uuid5(uuid.NAMESPACE_DNS, f"{doc_id}:concept:{r['conceptSlug']}")),
                "source_document_id": doc_id,
                "board_code": "TN_STATE",
                "academic_year": "2026-27",
                "class_level": "10",
                "medium": spec["medium"],
                "subject_name": spec["subject"],
                "chapter_number": r["chapterNumber"],
                "chapter_title_ta": r["chapterTitleTa"],
                "chapter_title_en": r["chapterTitleEn"],
                "concept_slug": r["conceptSlug"],
                "concept_title_ta": r["conceptTitleTa"],
                "concept_title_en": r["conceptTitleEn"],
                "keywords": r["keywords"],
                "explanation_ta": r["explanationTa"],
                "explanation_en": r["explanationEn"],
                "worked_example_ta": r.get("workedExampleTa"),
                "worked_example_en": r.get("workedExampleEn"),
                "quick_check_ta": r.get("quickCheckTa"),
                "quick_check_en": r.get("quickCheckEn"),
                "page_start": int(r["pageStart"]),
                "page_end": int(r["pageEnd"]),
                "licence_status": "cleared",
                "workflow_status": "published",
            }
            for r in sub_records
        ]
        st_co, _ = supabase_rest(
            sb_url,
            sb_key,
            "curriculum_concepts?on_conflict=id",
            method="POST",
            prefer="resolution=merge-duplicates,return=minimal",
            body=concept_rows,
        )

        # Build summary + full page-level chunks for this subject
        chunk_rows = [
            {
                "id": str(uuid.uuid5(uuid.NAMESPACE_DNS, f"{doc_id}:chunk:{r['conceptSlug']}")),
                "source_document_id": doc_id,
                "board_code": "TN_STATE",
                "academic_year": "2026-27",
                "class_level": "10",
                "medium": spec["medium"],
                "subject_name": spec["subject"],
                "page_number": int(r["pageStart"]),
                "chunk_index": idx,
                "content": f"{r['chapterTitleTa']} ({r['chapterTitleEn']})\n{r['chunkText']}"[:3800],
                "licence_status": "cleared",
                "workflow_status": "published",
            }
            for idx, r in enumerate(sub_records, start=1)
        ]

        pdf_path: Path = spec["pdfPath"]
        if pdf_path.exists():
            doc = pymupdf.open(str(pdf_path))
            spans = extract_unit_spans(doc, spec["subject"], len(spec["unitTitles"]))
            next_idx = len(chunk_rows) + 1
            for (unit_no, title_ta, title_en), (p_start, p_end) in zip(spec["unitTitles"], spans):
                sub_chunks = build_page_subchunks(
                    doc,
                    doc_id,
                    spec["subject"],
                    spec["medium"],
                    unit_no,
                    f"{title_ta} ({title_en})",
                    p_start,
                    p_end,
                    next_idx,
                )
                chunk_rows.extend(sub_chunks)
                next_idx += len(sub_chunks)

        # Upsert chunks in batches of 80
        ok_count = 0
        for i in range(0, len(chunk_rows), 80):
            batch = chunk_rows[i : i + 80]
            st_ch, body_ch = supabase_rest(
                sb_url,
                sb_key,
                "curriculum_chunks?on_conflict=id",
                method="POST",
                prefer="resolution=merge-duplicates,return=minimal",
                body=batch,
            )
            if 200 <= st_ch < 300:
                ok_count += len(batch)
            else:
                print(f"[WARN] {spec['subject']} chunk batch HTTP {st_ch}: {str(body_ch)[:200]}")

        print(f"Synced {spec['subject']}: {ok_count}/{len(chunk_rows)} chunks, {len(concept_rows)} concepts (HTTP {st_co})")

    # 2. Also add full page sub-chunks for Class 10 Maths Tamil Medium
    maths_pdf = Path.home() / "Downloads" / "10th_Mathametics Tamil Medium_Text.pdf"
    if maths_pdf.exists():
        doc = pymupdf.open(str(maths_pdf))
        maths_chunks: list[dict[str, Any]] = []
        next_idx = 100
        for ch in CHAPTER_SPECS:
            sub_chunks = build_page_subchunks(
                doc,
                SEED_DOC_ID,
                "Mathematics",
                "tamil",
                ch["chapterNumber"],
                f"{ch['titleTa']} ({ch['titleEn']})",
                ch["pdfStart"],
                ch["pdfEnd"],
                next_idx,
            )
            maths_chunks.extend(sub_chunks)
            next_idx += len(sub_chunks)

        ok_m = 0
        for i in range(0, len(maths_chunks), 80):
            batch = maths_chunks[i : i + 80]
            st_m, body_m = supabase_rest(
                sb_url,
                sb_key,
                "curriculum_chunks?on_conflict=id",
                method="POST",
                prefer="resolution=merge-duplicates,return=minimal",
                body=batch,
            )
            if 200 <= st_m < 300:
                ok_m += len(batch)
            else:
                print(f"[WARN] Maths chunk batch HTTP {st_m}: {str(body_m)[:200]}")
        print(f"Synced Mathematics page sub-chunks: {ok_m}/{len(maths_chunks)}")


if __name__ == "__main__":
    main()
