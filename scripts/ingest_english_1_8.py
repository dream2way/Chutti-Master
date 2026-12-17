#!/usr/bin/env python3
"""
Ingest English-medium TN State Board textbooks for Classes 1 to 8.

Reads validated TOC metadata from scripts/english-1-8-tocs.json, extracts per-unit
content via PyMuPDF (text for digital PDFs, rendered page PNGs for scanned Class 1-5
Term 2/3 PDFs), enriches bilingual curriculum fields with Gemini (resumable via
llmEnriched), merges into:
  - src/modules/curriculum/class1-term1-knowledge.json (Term 1)
  - src/modules/curriculum/class1-term2-knowledge.json (Term 2)
  - src/modules/curriculum/class1-term3-knowledge.json (Term 3)
  - src/modules/curriculum/class2-knowledge.json .. class8-knowledge.json
and upserts source_documents, curriculum_chunks, and curriculum_concepts in Supabase.
"""

from __future__ import annotations

import argparse
import base64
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
TOC_PATH = ROOT / "scripts" / "english-1-8-tocs.json"
CURRICULUM_DIR = ROOT / "src" / "modules" / "curriculum"
PDF_DIR = Path(r"C:\Users\Admin\Downloads\1-12 pdf")

MODELS = [
    "gemini-3.5-flash-lite",
    "gemini-flash-lite-latest",
    "gemini-3.1-flash-lite",
    "gemini-3.5-flash",
]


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


def call_gemini_parts(api_key: str, parts: list[dict[str, Any]]) -> dict[str, Any] | None:
    payload = {
        "contents": [{"parts": parts}],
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
                with urllib.request.urlopen(req, timeout=90) as resp:
                    raw = json.loads(resp.read().decode("utf-8"))
                candidates = raw.get("candidates") or []
                if not candidates:
                    continue
                c_parts = (candidates[0].get("content") or {}).get("parts") or []
                text = "".join(p.get("text", "") for p in c_parts if isinstance(p, dict))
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


def build_parts_for_task(task: dict[str, Any]) -> list[dict[str, Any]]:
    cls = task["class"]
    subject = task["subjectName"]
    term = task["term"]
    unit_no = task["unitNo"]
    title_en = task["rawTitleEn"]

    instruction = (
        f"You are creating a bilingual (English + Tamil) curriculum knowledge record for "
        f"Tamil Nadu State Board Class {cls} {subject} ({term}, English-medium textbook).\n"
        f"Unit {unit_no}: \"{title_en}\".\n\n"
        "Return ONLY valid JSON with these exact keys:\n"
        "{\n"
        '  "conceptTitleTa": "accurate Tamil translation of this chapter/concept title",\n'
        '  "conceptTitleEn": "clean concise English concept/unit title",\n'
        '  "keywords": ["8 to 14 bilingual keywords mixing English terms and Tamil equivalents"],\n'
        '  "chunkText": "dense factual textbook summary in English grounded strictly in these textbook pages (700-1300 chars)",\n'
        '  "explanationTa": "clear child-friendly Tamil explanation of core ideas and takeaways (350-800 chars)",\n'
        '  "explanationEn": "clear student-friendly English explanation aligned with this lesson (400-850 chars)",\n'
        '  "workedExampleTa": "one age-appropriate worked example/activity question and solution in Tamil",\n'
        '  "workedExampleEn": "same worked example/activity question and solution in English",\n'
        '  "quickCheckTa": "one short conceptual quick-check question in Tamil",\n'
        '  "quickCheckEn": "same short conceptual quick-check question in English"\n'
        "}\n"
        "Strict rules: Output JSON only, no markdown fences, ground strictly in the textbook pages."
    )

    if not task["isScanned"]:
        return [{"text": instruction + f"\n\nExtracted textbook unit text:\n\"\"\"\n{task['excerpt']}\n\"\"\""}]

    parts: list[dict[str, Any]] = [{"text": instruction + "\n\nHere are the textbook pages for this unit:"}]
    for page_no, b64_png in task["pageImages"]:
        parts.append({"text": f"[Page {page_no}]"})
        parts.append({"inline_data": {"mime_type": "image/png", "data": b64_png}})
    return parts


def bundle_path_for(cls: str, term_num: int) -> Path:
    if cls == "1":
        t = term_num if term_num in (1, 2, 3) else 1
        return CURRICULUM_DIR / f"class1-term{t}-knowledge.json"
    return CURRICULUM_DIR / f"class{cls}-knowledge.json"


def load_bundle_concepts(path: Path) -> list[dict[str, Any]]:
    if not path.exists():
        return []
    try:
        return list(json.loads(path.read_text(encoding="utf-8")).get("concepts") or [])
    except Exception:
        return []


def save_merged_bundle(cls: str, term_num: int | None, existing_all: list[dict[str, Any]], new_em_records: list[dict[str, Any]]) -> Path:
    path = bundle_path_for(cls, term_num or 1)
    prefix = f"c{cls}-em-t{term_num}-" if cls == "1" and term_num else f"c{cls}-em-"
    new_slugs = {r["conceptSlug"] for r in new_em_records}
    preserved = [
        r for r in existing_all
        if r.get("conceptSlug") not in new_slugs and not str(r.get("conceptSlug", "")).startswith(prefix)
    ]
    merged = preserved + new_em_records
    bundle = {
        "boardCode": "TN_STATE",
        "academicYear": "2026-27",
        "classLevel": cls,
        **({"term": f"Term {term_num}"} if cls == "1" and term_num else {}),
        "concepts": merged,
    }
    path.write_text(json.dumps(bundle, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return path


def supabase_upsert(base_url: str, service_key: str, table: str, rows: list[dict[str, Any]], on_conflict: str, batch_size: int = 50) -> None:
    if not rows:
        return
    headers = {
        "apikey": service_key,
        "Authorization": f"Bearer {service_key}",
        "Content-Type": "application/json",
        "Prefer": "resolution=merge-duplicates,return=minimal",
    }
    encoded = urllib.parse.quote(on_conflict, safe=",")
    url = f"{base_url.rstrip('/')}/rest/v1/{table}?on_conflict={encoded}"
    for start in range(0, len(rows), batch_size):
        chunk = rows[start : start + batch_size]
        req = urllib.request.Request(url, data=json.dumps(chunk, ensure_ascii=False).encode("utf-8"), headers=headers, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                if resp.status not in (200, 201, 204):
                    raise RuntimeError(f"Supabase {table} status {resp.status}")
        except urllib.error.HTTPError as exc:
            err_body = exc.read().decode("utf-8", errors="replace")
            raise RuntimeError(f"Supabase {table} HTTP {exc.code}: {err_body[:400]}") from exc


def sync_class_to_supabase(env: dict[str, str], cls: str, books_meta: list[dict[str, Any]], records: list[dict[str, Any]]) -> None:
    base_url = env.get("NEXT_PUBLIC_SUPABASE_URL", "")
    service_key = env.get("SUPABASE_SERVICE_ROLE_KEY", "")
    if not base_url or not service_key:
        raise RuntimeError("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY")

    doc_rows = [
        {
            "id": m["sourceDocumentId"],
            "board_code": "TN_STATE",
            "academic_year": "2026-27",
            "class_level": cls,
            "medium": "english",
            "subject_name": m["subject"],
            "edition": f"TNSCERT 2024-26 English Medium ({m['term']}) [{m['pdf']}]",
            "source_url": f"https://www.tntextbooks.in/{m['pdf']}",
            "licence_status": "cleared",
            "workflow_status": "published",
        }
        for m in books_meta
    ]

    chunk_rows = [
        {
            "id": str(uuid.uuid5(uuid.NAMESPACE_DNS, f"tn-state:chunk:{rec['conceptSlug']}")),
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
        for rec in records
    ]

    concept_rows = [
        {
            "id": str(uuid.uuid5(uuid.NAMESPACE_DNS, f"tn-state:concept:{rec['conceptSlug']}")),
            "source_document_id": rec["sourceDocumentId"],
            "board_code": "TN_STATE",
            "academic_year": "2026-27",
            "class_level": cls,
            "medium": "english",
            "subject_name": rec["subjectName"],
            "chapter_number": rec["chapterNumber"],
            "chapter_title_ta": rec["chapterTitleTa"],
            "chapter_title_en": rec["chapterTitleEn"],
            "concept_slug": rec["conceptSlug"],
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
        for rec in records
    ]

    supabase_upsert(base_url, service_key, "source_documents", doc_rows, "id")
    supabase_upsert(base_url, service_key, "curriculum_chunks", chunk_rows, "id")
    supabase_upsert(base_url, service_key, "curriculum_concepts", concept_rows, "board_code,academic_year,class_level,medium,subject_name,concept_slug")
    print(f"[SUPABASE] Class {cls} EM: synced {len(doc_rows)} docs, {len(chunk_rows)} chunks, {len(concept_rows)} concepts.")


def prepare_class_tasks(cls: str, toc_data: dict[str, Any]) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    entries = [v for v in toc_data.values() if str(v.get("class")) == str(cls) and v.get("medium") == "english"]
    entries.sort(key=lambda v: (v["subject"], int(v.get("termNum", 0)), v["key"]))

    books_meta: list[dict[str, Any]] = []
    tasks: list[dict[str, Any]] = []
    # Classes 1-3 Terms 1-2 English were ingested earlier (14 chapters in C1, 4 each in C2/C3).
    chapter_counter: dict[str, int] = (
        {"English": 14}
        if str(cls) == "1"
        else ({"English": 4} if str(cls) in ("2", "3") else {})
    )

    for entry in entries:
        key = entry["key"]
        subject = entry["subject"]
        term = entry.get("term", "Full Year")
        term_num = int(entry.get("termNum", 0))
        is_scanned = bool(entry.get("isScanned", False))
        pdf_name = entry["pdf"]
        pdf_path = PDF_DIR / pdf_name
        if not pdf_path.exists():
            raise FileNotFoundError(f"Missing PDF: {pdf_path}")

        src_doc_id = str(uuid.uuid5(uuid.NAMESPACE_DNS, f"tn-state:{key}"))
        textbook_title = f"TN State Board Class {cls} {subject} ({term}) [English]"
        books_meta.append(
            {
                "key": key,
                "subject": subject,
                "term": term,
                "termNum": term_num,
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
                    pdf_end = min(total_pages, book_start + offset + 28)
                    book_end = max(book_start, pdf_end - offset)
                pdf_start = max(1, book_start + offset)

                excerpt = ""
                page_images: list[tuple[int, str]] = []
                if not is_scanned:
                    parts = []
                    total = 0
                    for p in range(pdf_start, min(total_pages, pdf_end) + 1):
                        t = clean_text(doc[p - 1].get_text("text"))
                        if t:
                            parts.append(f"[Page {p}]\n{t}")
                            total += len(t)
                            if total >= 6500:
                                break
                    excerpt = "\n\n".join(parts)[:6500]
                    # If individual unit pages turned out sparse/image-only, render PNGs
                    if len(excerpt.strip()) < 200:
                        is_scanned_unit = True
                    else:
                        is_scanned_unit = False
                else:
                    is_scanned_unit = True

                if is_scanned_unit:
                    for p in range(pdf_start, min(total_pages, pdf_end, pdf_start + 5) + 1):
                        pix = doc[p - 1].get_pixmap(dpi=100)
                        page_images.append((p, base64.b64encode(pix.tobytes("png")).decode("ascii")))

                prefix = f"{term} · " if term != "Full Year" else ""
                tasks.append(
                    {
                        "class": cls,
                        "term": term,
                        "termNum": term_num,
                        "isScanned": is_scanned_unit,
                        "sourceDocumentId": src_doc_id,
                        "textbookTitle": textbook_title,
                        "subjectName": subject,
                        "medium": "english",
                        "chapterNumber": chapter_num,
                        "unitNo": int(u["unitNo"]),
                        "chapterTitleEn": f"{prefix}{u['titleEn']}",
                        "rawTitleEn": u["titleEn"],
                        "conceptSlug": f"{key}-u{idx + 1}",
                        "pageStart": book_start,
                        "pageEnd": book_end,
                        "excerpt": excerpt,
                        "pageImages": page_images,
                    }
                )
        finally:
            doc.close()

    return books_meta, tasks


def build_record(task: dict[str, Any], enriched: dict[str, Any] | None, llm_ok: bool) -> dict[str, Any]:
    prefix = f"{task['term']} · " if task["term"] != "Full Year" else ""
    fallback_text = clean_text(task["excerpt"])[:2000] or f"{task['textbookTitle']} — {task['rawTitleEn']}"
    fallback_kw = [task["subjectName"], task["rawTitleEn"], "TN State Board"]

    if enriched:
        keywords = [str(k).strip() for k in (enriched.get("keywords") or []) if str(k).strip()] or fallback_kw
        c_ta = str(enriched.get("conceptTitleTa") or task["rawTitleEn"]).strip()
        c_en = str(enriched.get("conceptTitleEn") or task["rawTitleEn"]).strip()
        chunk_text = str(enriched.get("chunkText") or fallback_text).strip()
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
        chunk_text = f"TN State Board {task['textbookTitle']} — Unit {task['unitNo']}: {task['rawTitleEn']}.\n\n{fallback_text}"
        exp_ta = f"{task['rawTitleEn']} பாடப்பகுதியின் முக்கியக் கருத்துகள்:\n\n{fallback_text[:700]}"
        exp_en = f"Key concepts from {task['rawTitleEn']} ({task['textbookTitle']}):\n\n{fallback_text[:850]}"
        ex_ta = None
        ex_en = None
        qc_ta = f"{task['rawTitleEn']} பகுதியின் முக்கியக் கருத்து என்ன?"
        qc_en = f"What is the key concept taught in {task['rawTitleEn']}?"

    title_ta = f"{prefix}{c_ta}" if prefix and not c_ta.startswith("Term ") else c_ta
    title_en = f"{prefix}{c_en}" if prefix and not c_en.startswith("Term ") else c_en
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


def save_class_progress(cls: str, existing_by_path: dict[Path, list[dict[str, Any]]], tasks: list[dict[str, Any]], results_by_slug: dict[str, dict[str, Any]]) -> None:
    if cls == "1":
        for term_num in (1, 2, 3):
            p = bundle_path_for("1", term_num)
            recs = [results_by_slug[t["conceptSlug"]] for t in tasks if t["termNum"] == term_num and t["conceptSlug"] in results_by_slug]
            if recs:
                save_merged_bundle("1", term_num, existing_by_path[p], recs)
    else:
        p = bundle_path_for(cls, 0)
        recs = [results_by_slug[t["conceptSlug"]] for t in tasks if t["conceptSlug"] in results_by_slug]
        save_merged_bundle(cls, None, existing_by_path[p], recs)


def process_class(cls: str, toc_data: dict[str, Any], env: dict[str, str], workers: int, skip_llm: bool, sync_only: bool) -> None:
    books_meta, tasks = prepare_class_tasks(cls, toc_data)
    if not tasks:
        print(f"[CLASS {cls} EM] No tasks.")
        return

    paths = [bundle_path_for("1", t) for t in (1, 2, 3)] if cls == "1" else [bundle_path_for(cls, 0)]
    existing_by_path = {p: load_bundle_concepts(p) for p in paths}
    cached_by_slug = {r["conceptSlug"]: r for recs in existing_by_path.values() for r in recs if r.get("conceptSlug")}

    if sync_only:
        records = [cached_by_slug[t["conceptSlug"]] for t in tasks if t["conceptSlug"] in cached_by_slug]
        sync_class_to_supabase(env, cls, books_meta, records)
        return

    api_key = env.get("GEMINI_API_KEY", "")
    results_by_slug: dict[str, dict[str, Any]] = {}
    pending: list[dict[str, Any]] = []

    for task in tasks:
        slug = task["conceptSlug"]
        ex = cached_by_slug.get(slug)
        if ex and ex.get("llmEnriched") is True and ex.get("pageStart") == task["pageStart"] and ex.get("chapterTitleEn") == task["chapterTitleEn"]:
            ex["chapterNumber"] = task["chapterNumber"]
            ex["sourceDocumentId"] = task["sourceDocumentId"]
            ex["textbookTitle"] = task["textbookTitle"]
            results_by_slug[slug] = ex
        else:
            pending.append(task)

    print(f"[CLASS {cls} EM] Total={len(tasks)}, cached={len(results_by_slug)}, pending={len(pending)}, books={len(books_meta)}")
    lock = threading.Lock()
    completed = 0
    warns = 0

    def run_one(t: dict[str, Any]) -> dict[str, Any]:
        if skip_llm or not api_key:
            return build_record(t, None, False)
        enriched = call_gemini_parts(api_key, build_parts_for_task(t))
        return build_record(t, enriched, enriched is not None)

    if pending:
        with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
            futs = {pool.submit(run_one, t): t for t in pending}
            for fut in concurrent.futures.as_completed(futs):
                t = futs[fut]
                rec = fut.result()
                with lock:
                    results_by_slug[t["conceptSlug"]] = rec
                    completed += 1
                    if not rec["llmEnriched"]:
                        warns += 1
                    if completed % 10 == 0 or completed == len(pending):
                        save_class_progress(cls, existing_by_path, tasks, results_by_slug)
                        print(f"  [Class {cls} EM] progress {completed}/{len(pending)} (warnings/fallback={warns})")

    save_class_progress(cls, existing_by_path, tasks, results_by_slug)
    ordered = [results_by_slug[t["conceptSlug"]] for t in tasks]
    enriched_n = sum(1 for r in ordered if r.get("llmEnriched"))
    print(f"[SAVED] Class {cls} EM -> +{len(ordered)} units (llmEnriched={enriched_n}/{len(ordered)})")
    sync_class_to_supabase(env, cls, books_meta, ordered)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--classes", nargs="+", default=["1", "2", "3", "4", "5", "6", "7", "8"])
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
