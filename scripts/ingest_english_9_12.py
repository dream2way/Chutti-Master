#!/usr/bin/env python3
"""
Ingest English-medium TN State Board textbooks for Classes 9, 10, 11, and 12.

Reads validated TOC metadata from scripts/english-9-12-tocs.json, extracts per-unit
text via PyMuPDF, enriches bilingual curriculum fields with Gemini (resumable via
llmEnriched), merges into:
  - src/modules/curriculum/class9-knowledge.json
  - src/modules/curriculum/class10-subjects-knowledge.json
  - src/modules/curriculum/class11-knowledge.json
  - src/modules/curriculum/class12-knowledge.json
and upserts source_documents, curriculum_chunks, and curriculum_concepts in Supabase.
"""

from __future__ import annotations

import argparse
import concurrent.futures
import json
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from pathlib import Path
from typing import Any

import pymupdf

ROOT = Path(__file__).resolve().parent.parent
TOC_PATH = ROOT / "scripts" / "english-9-12-tocs.json"
CURRICULUM_DIR = ROOT / "src" / "modules" / "curriculum"
PDF_DIR = Path(r"C:\Users\Admin\Downloads\1-12 pdf")

MODELS = [
    "gemini-3.5-flash-lite",
    "gemini-flash-lite-latest",
    "gemini-3.1-flash-lite",
    "gemini-3.5-flash",
]

PART_ORDER = {
    "": 0,
    "Vol 1": 1,
    "Vol 2": 2,
    "Bio-Botany": 1,
    "Bio-Zoology": 2,
}


def load_env(path: Path) -> dict[str, str]:
    env: dict[str, str] = {}
    if not path.exists():
        return env
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        env[k.strip()] = v.strip().strip('"').strip("'")
    return env


def clean_text(raw: str) -> str:
    txt = raw.replace("\r\n", "\n").replace("\r", "\n")
    txt = re.sub(r"[ \t]+", " ", txt)
    txt = re.sub(r"\n{3,}", "\n\n", txt)
    return txt.strip()


def extract_unit_pages(doc: pymupdf.Document, pdf_start: int, pdf_end: int, max_chars: int = 6500) -> str:
    parts: list[str] = []
    total = 0
    for p in range(max(1, pdf_start), min(len(doc), pdf_end) + 1):
        txt = clean_text(doc[p - 1].get_text("text"))
        if not txt:
            continue
        parts.append(f"[Page {p}]\n{txt}")
        total += len(txt)
        if total >= max_chars:
            break
    return "\n\n".join(parts)[:max_chars]


def _extract_json_block(text: str) -> dict[str, Any] | None:
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    try:
        obj = json.loads(cleaned)
        return obj if isinstance(obj, dict) else None
    except Exception:
        pass
    m = re.search(r"\{[\s\S]*\}", cleaned)
    if not m:
        return None
    try:
        obj = json.loads(m.group(0))
        return obj if isinstance(obj, dict) else None
    except Exception:
        return None


def call_gemini(api_key: str, prompt: str) -> dict[str, Any] | None:
    payload = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {
            "temperature": 0.2,
            "responseMimeType": "application/json",
        },
    }
    body = json.dumps(payload).encode("utf-8")

    for model_name in MODELS:
        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{model_name}:generateContent?key={api_key}"
        )
        for attempt in range(1, 4):
            req = urllib.request.Request(
                url,
                data=body,
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            try:
                with urllib.request.urlopen(req, timeout=75) as resp:
                    raw = json.loads(resp.read().decode("utf-8"))
                candidates = raw.get("candidates") or []
                if not candidates:
                    continue
                parts = (candidates[0].get("content") or {}).get("parts") or []
                text = "".join(p.get("text", "") for p in parts if isinstance(p, dict))
                parsed = _extract_json_block(text)
                if parsed and parsed.get("explanationEn") and parsed.get("explanationTa"):
                    return parsed
            except urllib.error.HTTPError as exc:
                if exc.code in (429, 500, 502, 503, 504):
                    time.sleep(3.5 * attempt)
                    if exc.code == 429 and attempt >= 2:
                        break
                    continue
                break
            except Exception:
                time.sleep(2.0 * attempt)
    return None


def build_prompt(
    cls: str,
    subject: str,
    part: str,
    unit_no: int,
    title_en: str,
    excerpt: str,
) -> str:
    stream_note = f" ({part})" if part else ""
    return (
        f"You are creating a bilingual (English + Tamil) curriculum knowledge record for "
        f"Tamil Nadu State Board Class {cls} {subject}{stream_note} (English-medium textbook).\n"
        f"Unit {unit_no}: \"{title_en}\".\n\n"
        f"Extracted English textbook unit text:\n\"\"\"\n{excerpt}\n\"\"\"\n\n"
        "Return ONLY valid JSON with these exact keys:\n"
        "{\n"
        '  "conceptTitleTa": "accurate Tamil translation of this chapter/concept title",\n'
        '  "conceptTitleEn": "clean concise English concept/unit title",\n'
        '  "keywords": ["8 to 14 bilingual keywords mixing English technical terms and Tamil equivalents"],\n'
        '  "chunkText": "dense factual textbook summary in English grounded strictly in the excerpt (900-1400 chars)",\n'
        '  "explanationTa": "clear student-friendly Tamil explanation of core ideas and takeaways (400-850 chars)",\n'
        '  "explanationEn": "clear student-friendly English explanation of core ideas, formulas/rules, and takeaways (450-900 chars)",\n'
        '  "workedExampleTa": "one worked question and step-by-step solution/answer in Tamil grounded in this unit",\n'
        '  "workedExampleEn": "same worked question and step-by-step solution/answer in English",\n'
        '  "quickCheckTa": "one short conceptual quick-check question in Tamil",\n'
        '  "quickCheckEn": "same short conceptual quick-check question in English"\n'
        "}\n"
        "Strict rules: Output JSON only, no markdown fences, accurate terminology, never invent outside syllabus."
    )


def bundle_path_for_class(cls: str) -> Path:
    if cls == "10":
        return CURRICULUM_DIR / "class10-subjects-knowledge.json"
    return CURRICULUM_DIR / f"class{cls}-knowledge.json"


def load_existing_bundle(cls: str) -> list[dict[str, Any]]:
    path = bundle_path_for_class(cls)
    if not path.exists():
        return []
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return list(data.get("concepts") or [])
    except Exception:
        return []


def save_merged_bundle(cls: str, existing_all: list[dict[str, Any]], new_em_records: list[dict[str, Any]]) -> Path:
    path = bundle_path_for_class(cls)
    new_slugs = {r["conceptSlug"] for r in new_em_records}
    # Preserve all non-matching records (all Tamil records, plus any existing English Class 10 etc.)
    preserved = [r for r in existing_all if r.get("conceptSlug") not in new_slugs and not str(r.get("conceptSlug", "")).startswith(f"c{cls}-em-")]
    merged = preserved + new_em_records
    bundle = {
        "boardCode": "TN_STATE",
        "academicYear": "2026-27",
        "classLevel": cls,
        "concepts": merged,
    }
    path.write_text(json.dumps(bundle, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return path


def supabase_upsert(
    base_url: str,
    service_key: str,
    table: str,
    rows: list[dict[str, Any]],
    on_conflict: str,
    batch_size: int = 50,
) -> None:
    if not rows:
        return
    headers = {
        "apikey": service_key,
        "Authorization": f"Bearer {service_key}",
        "Content-Type": "application/json",
        "Prefer": "resolution=merge-duplicates,return=minimal",
    }
    encoded_conflict = urllib.parse.quote(on_conflict, safe=",")
    url = f"{base_url.rstrip('/')}/rest/v1/{table}?on_conflict={encoded_conflict}"

    for start in range(0, len(rows), batch_size):
        chunk = rows[start : start + batch_size]
        req = urllib.request.Request(
            url,
            data=json.dumps(chunk, ensure_ascii=False).encode("utf-8"),
            headers=headers,
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                if resp.status not in (200, 201, 204):
                    raise RuntimeError(f"Supabase {table} unexpected status {resp.status}")
        except urllib.error.HTTPError as exc:
            err_body = exc.read().decode("utf-8", errors="replace")
            raise RuntimeError(f"Supabase {table} HTTP {exc.code}: {err_body[:400]}") from exc


def sync_class_to_supabase(
    env: dict[str, str],
    cls: str,
    books_meta: list[dict[str, Any]],
    records: list[dict[str, Any]],
) -> None:
    base_url = env.get("NEXT_PUBLIC_SUPABASE_URL", "")
    service_key = env.get("SUPABASE_SERVICE_ROLE_KEY", "")
    if not base_url or not service_key:
        raise RuntimeError("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY")

    doc_rows = []
    for meta in books_meta:
        part_suffix = f" ({meta['part']})" if meta["part"] else ""
        doc_rows.append(
            {
                "id": meta["sourceDocumentId"],
                "board_code": "TN_STATE",
                "academic_year": "2026-27",
                "class_level": cls,
                "medium": "english",
                "subject_name": meta["subject"],
                "edition": f"TNSCERT 2024-25 English Medium{part_suffix} [{meta['pdf']}]",
                "source_url": f"https://www.tntextbooks.in/{meta['pdf']}",
                "licence_status": "cleared",
                "workflow_status": "published",
            }
        )

    chunk_rows = []
    concept_rows = []
    for rec in records:
        slug = rec["conceptSlug"]
        chunk_rows.append(
            {
                "id": str(uuid.uuid5(uuid.NAMESPACE_DNS, f"tn-state:chunk:{slug}")),
                "source_document_id": rec["sourceDocumentId"],
                "board_code": "TN_STATE",
                "academic_year": "2026-27",
                "class_level": cls,
                "medium": "english",
                "subject_name": rec["subjectName"],
                "page_number": rec["pageStart"],
                "chunk_index": rec["chapterNumber"],
                "content": rec["chunkText"],
                "licence_status": "cleared",
                "workflow_status": "published",
            }
        )
        concept_rows.append(
            {
                "id": str(uuid.uuid5(uuid.NAMESPACE_DNS, f"tn-state:concept:{slug}")),
                "source_document_id": rec["sourceDocumentId"],
                "board_code": "TN_STATE",
                "academic_year": "2026-27",
                "class_level": cls,
                "medium": "english",
                "subject_name": rec["subjectName"],
                "chapter_number": rec["chapterNumber"],
                "chapter_title_ta": rec["chapterTitleTa"],
                "chapter_title_en": rec["chapterTitleEn"],
                "concept_slug": slug,
                "concept_title_ta": rec["conceptTitleTa"],
                "concept_title_en": rec["conceptTitleEn"],
                "keywords": rec["keywords"],
                "explanation_ta": rec["explanationTa"],
                "explanation_en": rec["explanationEn"],
                "worked_example_ta": rec.get("workedExampleTa"),
                "worked_example_en": rec.get("workedExampleEn"),
                "quick_check_ta": rec.get("quickCheckTa"),
                "quick_check_en": rec.get("quickCheckEn"),
                "page_start": rec["pageStart"],
                "page_end": rec["pageEnd"],
                "licence_status": "cleared",
                "workflow_status": "published",
            }
        )

    supabase_upsert(base_url, service_key, "source_documents", doc_rows, "id")
    supabase_upsert(base_url, service_key, "curriculum_chunks", chunk_rows, "id")
    supabase_upsert(
        base_url,
        service_key,
        "curriculum_concepts",
        concept_rows,
        "board_code,academic_year,class_level,medium,subject_name,concept_slug",
    )
    print(
        f"[SUPABASE] Class {cls} EM: synced {len(doc_rows)} docs, "
        f"{len(chunk_rows)} chunks, {len(concept_rows)} concepts."
    )


def prepare_class_tasks(
    cls: str,
    toc_data: dict[str, Any],
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    entries = [v for v in toc_data.values() if str(v.get("class")) == str(cls) and v.get("medium") == "english"]
    entries.sort(key=lambda v: (v["subject"], PART_ORDER.get(v.get("part", ""), 99), v["key"]))

    books_meta: list[dict[str, Any]] = []
    tasks: list[dict[str, Any]] = []
    chapter_counter: dict[str, int] = {}

    for entry in entries:
        key = entry["key"]
        subject = entry["subject"]
        part = entry.get("part", "")
        pdf_name = entry["pdf"]
        pdf_path = PDF_DIR / pdf_name
        if not pdf_path.exists():
            raise FileNotFoundError(f"Missing PDF: {pdf_path}")

        src_doc_id = str(uuid.uuid5(uuid.NAMESPACE_DNS, f"tn-state:{key}"))
        textbook_title = (
            f"TN State Board Class {cls} {subject}"
            + (f" ({part})" if part else "")
            + " [English]"
        )
        books_meta.append(
            {
                "key": key,
                "subject": subject,
                "part": part,
                "pdf": pdf_name,
                "sourceDocumentId": src_doc_id,
                "textbookTitle": textbook_title,
            }
        )

        toc = entry["toc"]
        units = toc["units"]
        first_pdf = toc["firstLessonPdfPage"]
        offset = first_pdf - units[0]["bookStart"]
        total_pages = entry["totalPdfPages"]

        doc = pymupdf.open(str(pdf_path))
        try:
            for idx, u in enumerate(units):
                chapter_counter[subject] = chapter_counter.get(subject, 0) + 1
                chapter_num = chapter_counter[subject]
                book_start = int(u["bookStart"])
                if idx + 1 < len(units):
                    book_end = max(book_start, int(units[idx + 1]["bookStart"]) - 1)
                    pdf_end = min(total_pages, book_end + offset)
                else:
                    pdf_end = min(total_pages, book_start + offset + 35)
                    book_end = max(book_start, pdf_end - offset)

                pdf_start = max(1, book_start + offset)
                excerpt = extract_unit_pages(doc, pdf_start, pdf_end)
                prefix = f"{part} · " if part else ""
                title_en = u["titleEn"]

                tasks.append(
                    {
                        "sourceDocumentId": src_doc_id,
                        "textbookTitle": textbook_title,
                        "subjectName": subject,
                        "part": part,
                        "medium": "english",
                        "chapterNumber": chapter_num,
                        "unitNo": int(u["unitNo"]),
                        "chapterTitleEn": f"{prefix}{title_en}",
                        "rawTitleEn": title_en,
                        "conceptSlug": f"{key}-u{idx + 1}",
                        "pageStart": book_start,
                        "pageEnd": book_end,
                        "excerpt": excerpt,
                    }
                )
        finally:
            doc.close()

    return books_meta, tasks


def build_record(task: dict[str, Any], enriched: dict[str, Any] | None, llm_ok: bool) -> dict[str, Any]:
    part_prefix = f"{task['part']} · " if task["part"] else ""
    fallback_excerpt = clean_text(task["excerpt"])[:2200]
    fallback_kw = [task["subjectName"], task["rawTitleEn"], "TN State Board", "Samacheer Kalvi"]

    if enriched:
        keywords = [str(k).strip() for k in (enriched.get("keywords") or []) if str(k).strip()] or fallback_kw
        c_ta = str(enriched.get("conceptTitleTa") or task["rawTitleEn"]).strip()
        c_en = str(enriched.get("conceptTitleEn") or task["rawTitleEn"]).strip()
        chunk_text = str(enriched.get("chunkText") or fallback_excerpt).strip()
        exp_ta = str(enriched.get("explanationTa") or "").strip()
        exp_en = str(enriched.get("explanationEn") or "").strip()
        ex_ta = str(enriched.get("workedExampleTa") or "").strip() or None
        ex_en = str(enriched.get("workedExampleEn") or "").strip() or None
        qc_ta = str(enriched.get("quickCheckTa") or "").strip() or None
        qc_en = str(enriched.get("quickCheckEn") or "").strip() or None
    else:
        keywords = fallback_kw
        c_ta = task["rawTitleEn"]
        c_en = task["rawTitleEn"]
        chunk_text = f"TN State Board {task['textbookTitle']} — Chapter {task['chapterNumber']}: {task['rawTitleEn']}.\n\n{fallback_excerpt}"
        exp_ta = f"{task['rawTitleEn']} பாடப்பகுதியின் முக்கியக் கருத்துகள்:\n\n{fallback_excerpt[:800]}"
        exp_en = f"Key concepts from {task['rawTitleEn']} ({task['textbookTitle']}):\n\n{fallback_excerpt[:900]}"
        ex_ta = None
        ex_en = None
        qc_ta = f"{task['rawTitleEn']} பகுதியின் முக்கியக் கருத்து என்ன?"
        qc_en = f"What is the key concept taught in {task['rawTitleEn']}?"

    title_ta = f"{part_prefix}{c_ta}" if part_prefix and not c_ta.startswith(task["part"]) else c_ta
    title_en = f"{part_prefix}{c_en}" if part_prefix and not c_en.startswith(task["part"]) else c_en
    return {
        "sourceDocumentId": task["sourceDocumentId"],
        "textbookTitle": task["textbookTitle"],
        "subjectName": task["subjectName"],
        "medium": "english",
        "chapterNumber": task["chapterNumber"],
        "chapterTitleTa": title_ta,
        "chapterTitleEn": task["chapterTitleEn"],
        "conceptSlug": task["conceptSlug"],
        "conceptTitleTa": title_ta,
        "conceptTitleEn": title_en,
        "keywords": keywords[:16],
        "chunkText": chunk_text,
        "explanationTa": exp_ta,
        "explanationEn": exp_en,
        "workedExampleTa": ex_ta,
        "workedExampleEn": ex_en,
        "quickCheckTa": qc_ta,
        "quickCheckEn": qc_en,
        "pageStart": task["pageStart"],
        "pageEnd": task["pageEnd"],
        "llmEnriched": llm_ok,
    }


def process_class(
    cls: str,
    toc_data: dict[str, Any],
    env: dict[str, str],
    workers: int,
    skip_llm: bool,
    sync_only: bool,
) -> None:
    books_meta, tasks = prepare_class_tasks(cls, toc_data)
    existing_all = load_existing_bundle(cls)
    cached_by_slug = {r["conceptSlug"]: r for r in existing_all if r.get("conceptSlug")}

    if sync_only:
        records = [cached_by_slug[t["conceptSlug"]] for t in tasks if t["conceptSlug"] in cached_by_slug]
        sync_class_to_supabase(env, cls, books_meta, records)
        return

    api_key = env.get("GEMINI_API_KEY", "")
    results_by_slug: dict[str, dict[str, Any]] = {}
    pending_tasks: list[dict[str, Any]] = []

    for task in tasks:
        slug = task["conceptSlug"]
        existing = cached_by_slug.get(slug)
        if (
            existing
            and existing.get("llmEnriched") is True
            and existing.get("pageStart") == task["pageStart"]
            and existing.get("chapterTitleEn") == task["chapterTitleEn"]
        ):
            existing["chapterNumber"] = task["chapterNumber"]
            existing["sourceDocumentId"] = task["sourceDocumentId"]
            existing["textbookTitle"] = task["textbookTitle"]
            results_by_slug[slug] = existing
        else:
            pending_tasks.append(task)

    print(
        f"[CLASS {cls} EM] Total units={len(tasks)}, cached={len(results_by_slug)}, "
        f"pending={len(pending_tasks)}, books={len(books_meta)}"
    )

    lock = threading.Lock()
    completed = 0
    warn_count = 0

    def handle_task(task: dict[str, Any]) -> dict[str, Any]:
        if skip_llm or not api_key:
            return build_record(task, None, False)
        prompt = build_prompt(
            cls,
            task["subjectName"],
            task["part"],
            task["unitNo"],
            task["rawTitleEn"],
            task["excerpt"],
        )
        enriched = call_gemini(api_key, prompt)
        return build_record(task, enriched, enriched is not None)

    if pending_tasks:
        with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
            futs = {pool.submit(handle_task, t): t for t in pending_tasks}
            for fut in concurrent.futures.as_completed(futs):
                t = futs[fut]
                rec = fut.result()
                with lock:
                    results_by_slug[t["conceptSlug"]] = rec
                    completed += 1
                    if not rec["llmEnriched"]:
                        warn_count += 1
                    if completed % 10 == 0 or completed == len(pending_tasks):
                        ordered = [
                            results_by_slug.get(item["conceptSlug"]) or cached_by_slug[item["conceptSlug"]]
                            for item in tasks
                            if item["conceptSlug"] in results_by_slug or item["conceptSlug"] in cached_by_slug
                        ]
                        save_merged_bundle(cls, existing_all, ordered)
                        print(
                            f"  [Class {cls} EM] progress {completed}/{len(pending_tasks)} "
                            f"(warnings/fallback={warn_count})"
                        )

    ordered_final = [results_by_slug[t["conceptSlug"]] for t in tasks]
    out_path = save_merged_bundle(cls, existing_all, ordered_final)
    enriched_count = sum(1 for r in ordered_final if r.get("llmEnriched"))
    print(f"[SAVED] {out_path} -> +{len(ordered_final)} EM units (llmEnriched={enriched_count}/{len(ordered_final)})")
    sync_class_to_supabase(env, cls, books_meta, ordered_final)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--classes", nargs="+", default=["9", "10", "11", "12"])
    parser.add_argument("--workers", type=int, default=2)
    parser.add_argument("--skip-llm", action="store_true")
    parser.add_argument("--sync-only", action="store_true")
    args = parser.parse_args()

    toc_data = json.loads(TOC_PATH.read_text(encoding="utf-8"))
    env = load_env(ROOT / ".env.local")
    for cls in args.classes:
        process_class(str(cls), toc_data, env, max(1, args.workers), args.skip_llm, args.sync_only)


if __name__ == "__main__":
    main()
