"""
Ingests Tamil Nadu State Board Classes 2 to 8 textbooks from Downloads\\1-12 pdf
using the verified TOC manifest (scripts/classes-2-8-tocs.json).

- Text-extractable units (>=250 non-watermark chars) are extracted via PyMuPDF and
  enriched into bilingual Tamil + English concepts via Gemini Flash.
- Scanned / image-only units render representative pages via PyMuPDF and use
  Gemini Vision to transcribe and synthesize bilingual concepts.
- Saves per-class JSON bundles to src/modules/curriculum/class{2..8}-knowledge.json
  with resume caching and syncs source_documents, curriculum_chunks, and
  curriculum_concepts to Supabase.

Usage:
  python scripts/ingest_classes_2_8.py --classes 2 3 4 --pdf-dir "C:\\Users\\Admin\\Downloads\\1-12 pdf"
  python scripts/ingest_classes_2_8.py --classes 5 6 7 8 --pdf-dir "C:\\Users\\Admin\\Downloads\\1-12 pdf"
"""

from __future__ import annotations

import argparse
import base64
import json
import re
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Any
from urllib import error, request

import pymupdf

ROOT_DIR = Path(__file__).resolve().parent.parent
TOCS_PATH = ROOT_DIR / "scripts" / "classes-2-8-tocs.json"
CURRICULUM_DIR = ROOT_DIR / "src" / "modules" / "curriculum"

FORCE_VISION_PDFS = {
    "Tamil Nadu 2nd STD (Term 1) Tamil and English New Textbook 2026-2027 Download Here.pdf",
    "Tamil Nadu 2nd STD (Term 1) Maths and EVS New Textbook TM 2026-2027 Download Here.pdf",
    "Tamil Nadu 3rd STD (Term 1) Tamil and English New Textbook 2026-2027 Download Here.pdf",
    "Tamil Nadu 3rd STD (Term 1) Maths, Science and Social New Textbook TM 2026-2027 Download Here.pdf",
    "8th_Maths_TM_Text.pdf",
    "8th_Science_Tamil Medium_Text.pdf",
}

TERM_ORDER = {"Term 1": 1, "Term 2": 2, "Term 3": 3, "Full Year": 1}

AGE_GUIDE = {
    "2": "Class 2 (ages 6-7), very simple, joyful, playful",
    "3": "Class 3 (ages 7-8), simple, clear, encouraging",
    "4": "Class 4 (ages 8-9), clear, friendly, example-driven",
    "5": "Class 5 (ages 9-10), clear, engaging upper-primary",
    "6": "Class 6 (ages 10-11), structured middle-school",
    "7": "Class 7 (ages 11-12), structured middle-school",
    "8": "Class 8 (ages 12-13), thorough pre-secondary",
}


def load_env(path: Path) -> dict[str, str]:
    env: dict[str, str] = {}
    if not path.exists():
        return env
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        env[k.strip()] = v.strip()
    return env


def clean_pdf_text(raw: str) -> str:
    text = raw.replace("\r", "\n")
    text = re.sub(r"(?:www\.)?(?:tntextbooks|tamilaruvi)\.(?:in|net|com)", "", text, flags=re.I)
    text = re.sub(r"\d{1,2}[-/]\d{1,2}[-/]\d{2,4}\s+\d{1,2}:\d{2}:\d{2}\s*(?:AM|PM)?", "", text)
    text = re.sub(r"\S+\.indd\b[^\n]*", "", text, flags=re.I)
    text = text.replace("ாா", "ா").replace("்்", "்").replace("\ufffd", "")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def meaningful_char_count(text: str) -> int:
    stripped = re.sub(r"www\.\S+|\S*tamilaruv\S*|\S*tntextbook\S*", " ", text, flags=re.I)
    stripped = re.sub(r"\b(?:www|tamila|tamil|tami|tam|in|com|net)\b", " ", stripped, flags=re.I)
    stripped = re.sub(r"[^A-Za-z0-9\u0B80-\u0BFF]+", " ", stripped).strip()
    words = [w for w in stripped.split() if len(w) >= 3]
    if len(words) < 40:
        return 0
    return sum(len(w) for w in words)


def _parse_llm_json(raw_text: str) -> dict[str, Any] | None:
    cleaned = raw_text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned, flags=re.IGNORECASE)
        cleaned = re.sub(r"\s*```$", "", cleaned).strip()
    try:
        parsed = json.loads(cleaned)
    except (json.JSONDecodeError, ValueError):
        return None
    if isinstance(parsed, list):
        parsed = parsed[0] if parsed else None
    return parsed if isinstance(parsed, dict) else None


def sample_pdf_pages(total_pages: int, pdf_start: int, pdf_end: int, max_pages: int = 5) -> list[int]:
    start_idx = max(0, pdf_start - 1)
    end_idx = min(total_pages - 1, max(start_idx, pdf_end - 1))
    span = end_idx - start_idx + 1
    if span <= max_pages:
        return list(range(start_idx, end_idx + 1))
    step = (span - 1) / (max_pages - 1)
    return sorted({start_idx + round(i * step) for i in range(max_pages)})


def call_gemini(api_key: str, parts: list[dict[str, Any]]) -> dict[str, Any] | None:
    models = ["gemini-3.5-flash-lite", "gemini-flash-lite-latest", "gemini-3.1-flash-lite", "gemini-3-flash-preview"]
    errs: list[str] = []
    for model_name in models:
        gen_cfg: dict[str, Any] = {
            "temperature": 0.2,
            "maxOutputTokens": 2400,
            "responseMimeType": "application/json",
        }
        if "3.8" in model_name:
            gen_cfg["thinkingConfig"] = {"thinkingBudget": 0}
        body = json.dumps({"contents": [{"role": "user", "parts": parts}], "generationConfig": gen_cfg}).encode("utf-8")
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_name}:generateContent?key={api_key}"
        for attempt in range(1, 4):
            req = request.Request(url, data=body, headers={"Content-Type": "application/json"}, method="POST")
            try:
                with request.urlopen(req, timeout=55) as resp:
                    data = json.loads(resp.read().decode("utf-8"))
                text = "".join(p.get("text", "") for p in data["candidates"][0]["content"]["parts"]).strip()
                parsed = _parse_llm_json(text)
                if parsed is not None:
                    return parsed
                errs.append(f"{model_name}:bad_json")
                break
            except error.HTTPError as err:
                errs.append(f"{model_name}:HTTP{err.code}")
                if err.code in (429, 503):
                    time.sleep(5.0 * attempt)
                    continue
                break
            except Exception as exc:
                errs.append(f"{model_name}:{type(exc).__name__}")
                if attempt < 3:
                    time.sleep(2.0 * attempt)
                    continue
                break
    print(f"    [GEMINI FAIL] {' | '.join(errs)}", flush=True)
    return None


def enrich_unit(
    api_key: str,
    task: dict[str, Any],
) -> dict[str, Any]:
    cls = task["classLevel"]
    subj = task["subjectName"]
    med = task["medium"]
    term = task["term"]
    ch_no = task["chapterNumber"]
    title_ta = task["chapterTitleTa"]
    title_en = task["chapterTitleEn"]
    b_start = task["pageStart"]
    b_end = task["pageEnd"]
    mode = task["mode"]

    age_desc = AGE_GUIDE[cls]
    if mode == "TEXT":
        prompt = f"""You are an experienced Tamil Nadu State Board {age_desc} teacher for {subj} ({med} medium).
Below is textbook text extracted from Class {cls} ({term}) {subj}, Chapter {ch_no}: "{title_ta}" / "{title_en}" (Book pages {b_start}-{b_end}).
Repair any minor Tamil Unicode PDF font glitches cleanly. Ground everything strictly in the lesson topic and excerpt.

Return STRICT JSON:
{{
  "keywords": ["8 to 12 bilingual Tamil & English keywords/terms students might search"],
  "chunkText": "240-340 word rich grounded summary covering the core concepts, stories/poems/rules, definitions, and key examples from this unit.",
  "explanationTa": "Warm, clear Tamil teacher explanation (2 short paragraphs) tailored to a Class {cls} learner.",
  "explanationEn": "Clear, encouraging Class {cls} English explanation (2 short paragraphs) of this unit.",
  "workedExampleTa": "One solved textbook Q&A, activity, or worked example in Tamil (with answer).",
  "workedExampleEn": "Same Q&A/example concisely in English (with answer).",
  "quickCheckTa": "One age-appropriate quick check question in Tamil.",
  "quickCheckEn": "Same quick check question in English."
}}

TEXTBOOK EXCERPT:
{task['rawExcerpt'][:6200]}"""
        parts: list[dict[str, Any]] = [{"text": prompt}]
    else:
        prompt = f"""You are an experienced Tamil Nadu State Board {age_desc} teacher for {subj} ({med} medium).
Inspect the attached textbook page images from Class {cls} ({term}) {subj}, Chapter {ch_no}: "{title_ta}" / "{title_en}" (Book pages {b_start}-{b_end}).
Ignore website watermarks like www.tntextbooks.in or www.tamilaruvi.in. Ground everything in the actual words, lessons, diagrams, and exercises visible on these pages.

Return STRICT JSON:
{{
  "keywords": ["8 to 12 bilingual Tamil & English keywords/terms from this unit"],
  "chunkText": "240-340 word rich grounded summary covering the core concepts, stories/poems/rules, definitions, and key examples visible on these pages.",
  "explanationTa": "Warm, clear Tamil teacher explanation (2 short paragraphs) tailored to a Class {cls} learner.",
  "explanationEn": "Clear, encouraging Class {cls} English explanation (2 short paragraphs) of this unit.",
  "workedExampleTa": "One solved textbook Q&A, activity, or worked example in Tamil (with answer).",
  "workedExampleEn": "Same Q&A/example concisely in English (with answer).",
  "quickCheckTa": "One age-appropriate quick check question in Tamil.",
  "quickCheckEn": "Same quick check question in English."
}}"""
        parts = [{"text": prompt}]
        for idx, b64 in enumerate(task["imagesB64"], start=1):
            parts.append({"text": f"Page sample {idx}:"})
            parts.append({"inlineData": {"mimeType": "image/jpeg", "data": b64}})

    out = call_gemini(api_key, parts)
    if out:
        return {
            "sourceDocumentId": task["sourceDocumentId"],
            "textbookTitle": task["textbookTitle"],
            "subjectName": subj,
            "medium": med,
            "chapterNumber": ch_no,
            "chapterTitleTa": title_ta,
            "chapterTitleEn": title_en,
            "conceptSlug": task["conceptSlug"],
            "conceptTitleTa": title_ta,
            "conceptTitleEn": title_en,
            "keywords": out.get("keywords") or [subj, f"Class {cls}", title_ta, title_en],
            "chunkText": out.get("chunkText") or f"{title_ta} ({title_en})",
            "explanationTa": out.get("explanationTa") or title_ta,
            "explanationEn": out.get("explanationEn") or title_en,
            "workedExampleTa": out.get("workedExampleTa"),
            "workedExampleEn": out.get("workedExampleEn"),
            "quickCheckTa": out.get("quickCheckTa"),
            "quickCheckEn": out.get("quickCheckEn"),
            "pageStart": b_start,
            "pageEnd": b_end,
            "llmEnriched": True,
        }

    return {
        "sourceDocumentId": task["sourceDocumentId"],
        "textbookTitle": task["textbookTitle"],
        "subjectName": subj,
        "medium": med,
        "chapterNumber": ch_no,
        "chapterTitleTa": title_ta,
        "chapterTitleEn": title_en,
        "conceptSlug": task["conceptSlug"],
        "conceptTitleTa": title_ta,
        "conceptTitleEn": title_en,
        "keywords": [subj, f"Class {cls}", term, title_ta, title_en],
        "chunkText": (task.get("rawExcerpt") or f"Class {cls} {term} {subj} — {title_ta} ({title_en}), pages {b_start}-{b_end}.")[:2000],
        "explanationTa": f"வகுப்பு {cls} {subj} — {title_ta}.",
        "explanationEn": f"Class {cls} {term} {subj} — {title_en} (Pages {b_start}-{b_end}).",
        "workedExampleTa": None,
        "workedExampleEn": None,
        "quickCheckTa": f"{title_ta} பாடத்தின் முக்கியக் கருத்தைக் கூறுக.",
        "quickCheckEn": f"Summarize the key idea from {title_en}.",
        "pageStart": b_start,
        "pageEnd": b_end,
        "llmEnriched": False,
    }


def supabase_rest(url: str, key: str, path: str, method: str = "GET", body: Any = None, prefer: str = "") -> tuple[int, Any]:
    headers = {
        "apikey": key,
        "Authorization": f"Bearer {key}",
        "Content-Type": "application/json",
    }
    if prefer:
        headers["Prefer"] = prefer
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = request.Request(f"{url}/rest/v1/{path}", data=data, headers=headers, method=method)
    try:
        with request.urlopen(req, timeout=30) as resp:
            raw = resp.read().decode("utf-8")
            return resp.status, (json.loads(raw) if raw else None)
    except error.HTTPError as err:
        return err.code, err.read().decode("utf-8", errors="ignore")


def save_class_bundle(cls: str, records: list[dict[str, Any]]) -> Path:
    out_path = CURRICULUM_DIR / f"class{cls}-knowledge.json"
    ordered = sorted(records, key=lambda r: (r["subjectName"], r["chapterNumber"]))
    bundle = {
        "boardCode": "TN_STATE",
        "academicYear": "2026-27",
        "classLevel": cls,
        "concepts": ordered,
    }
    out_path.write_text(json.dumps(bundle, ensure_ascii=False, indent=2), encoding="utf-8")
    return out_path


def sync_class_to_supabase(env: dict[str, str], cls: str, books_meta: list[dict[str, Any]], records: list[dict[str, Any]]) -> None:
    sb_url = env.get("NEXT_PUBLIC_SUPABASE_URL", "")
    sb_key = env.get("SUPABASE_SERVICE_ROLE_KEY", "") or env.get("SUPABASE_SECRET_KEY", "")
    if not sb_url or not sb_key:
        raise RuntimeError("Supabase env vars missing in .env.local")

    for b in books_meta:
        doc_id = b["sourceDocumentId"]
        sub_records = [r for r in records if r["sourceDocumentId"] == doc_id]
        if not sub_records:
            continue
        edition = "2026-27" if b["term"] == "Full Year" else f"2026-27 ({b['term']})"
        st_doc, doc_body = supabase_rest(
            sb_url,
            sb_key,
            "source_documents?on_conflict=id",
            method="POST",
            prefer="resolution=merge-duplicates,return=minimal",
            body={
                "id": doc_id,
                "board_code": "TN_STATE",
                "academic_year": "2026-27",
                "class_level": cls,
                "medium": b["medium"],
                "subject_name": b["subject"],
                "edition": edition,
                "source_url": f"local-ingest://{b['pdf']}#{b['key']}",
                "licence_status": "cleared",
                "workflow_status": "published",
            },
        )
        chunk_rows = [
            {
                "id": str(uuid.uuid5(uuid.NAMESPACE_DNS, f"{doc_id}:chunk:{r['conceptSlug']}")),
                "source_document_id": doc_id,
                "board_code": "TN_STATE",
                "academic_year": "2026-27",
                "class_level": cls,
                "medium": b["medium"],
                "subject_name": b["subject"],
                "page_number": int(r["pageStart"]),
                "chunk_index": idx,
                "content": f"{r['chapterTitleTa']} ({r['chapterTitleEn']})\n{r['chunkText']}"[:3800],
                "licence_status": "cleared",
                "workflow_status": "published",
            }
            for idx, r in enumerate(sub_records, start=1)
        ]
        st_ch, ch_body = supabase_rest(
            sb_url,
            sb_key,
            "curriculum_chunks?on_conflict=id",
            method="POST",
            prefer="resolution=merge-duplicates,return=minimal",
            body=chunk_rows,
        )
        concept_rows = [
            {
                "id": str(uuid.uuid5(uuid.NAMESPACE_DNS, f"{doc_id}:concept:{r['conceptSlug']}")),
                "source_document_id": doc_id,
                "board_code": "TN_STATE",
                "academic_year": "2026-27",
                "class_level": cls,
                "medium": b["medium"],
                "subject_name": b["subject"],
                "chapter_number": int(r["chapterNumber"]),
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
        st_co, co_body = supabase_rest(
            sb_url,
            sb_key,
            "curriculum_concepts?on_conflict=id",
            method="POST",
            prefer="resolution=merge-duplicates,return=minimal",
            body=concept_rows,
        )
        if st_doc >= 400 or st_ch >= 400 or st_co >= 400:
            print(f"  [SYNC ERR] {b['key']}: doc={st_doc} ch={st_ch} co={st_co} {str(co_body)[:200]}", flush=True)
    print(f"Synced Class {cls}: {len(books_meta)} books, {len(records)} concepts to Supabase.", flush=True)


def build_tasks_for_class(
    cls: str,
    class_books: list[dict[str, Any]],
    pdf_dir: Path,
    existing_map: dict[str, dict[str, Any]],
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]]]:
    # Sort books by (subject, term) so continuous chapterNumber flows Term 1 -> Term 2 -> Term 3
    sorted_books = sorted(class_books, key=lambda b: (b["subject"], TERM_ORDER.get(b["term"], 9)))
    multi_term = any(b["term"] != "Full Year" for b in sorted_books)

    chapter_counters: dict[str, int] = {}
    cached_records: list[dict[str, Any]] = []
    pending_tasks: list[dict[str, Any]] = []
    books_meta: list[dict[str, Any]] = []

    docs_cache: dict[str, pymupdf.Document] = {}
    try:
        for b in sorted_books:
            doc_id = str(uuid.uuid5(uuid.NAMESPACE_DNS, f"tn-state:{b['key']}"))
            term_label = b["term"]
            textbook_title = (
                f"TN State Board Class {cls} {b['subject']}"
                if term_label == "Full Year"
                else f"TN State Board Class {cls} {b['subject']} ({term_label})"
            )
            books_meta.append({**b, "sourceDocumentId": doc_id})

            units = b["toc"]["units"]
            flp = int(b["toc"]["firstLessonPdfPage"])
            first_bs = int(units[0]["bookStart"])
            offset = flp - first_bs
            rng = b.get("range")
            pdf_path = pdf_dir / b["pdf"]
            if b["pdf"] not in docs_cache:
                docs_cache[b["pdf"]] = pymupdf.open(str(pdf_path))
            doc = docs_cache[b["pdf"]]
            max_pdf = int(rng[1]) if rng else len(doc)

            subj = b["subject"]
            for idx, u in enumerate(units, start=1):
                chapter_counters[subj] = chapter_counters.get(subj, 0) + 1
                ch_no = chapter_counters[subj]
                slug = f"{b['key']}-u{idx}"

                raw_ta = str(u["titleTa"]).strip()
                raw_en = str(u["titleEn"]).strip()
                if multi_term and not raw_en.lower().startswith("term"):
                    title_en = f"{term_label} · {raw_en}"
                else:
                    title_en = raw_en
                term_ta_map = {"Term 1": "பருவம் 1", "Term 2": "பருவம் 2", "Term 3": "பருவம் 3"}
                if multi_term and "பருவம்" not in raw_ta:
                    title_ta = f"{term_ta_map.get(term_label, term_label)} · {raw_ta}"
                else:
                    title_ta = raw_ta

                bs = int(u["bookStart"])
                pdf_start = max(1, min(len(doc), bs + offset))
                if idx < len(units):
                    next_ps = int(units[idx]["bookStart"]) + offset
                    pdf_end = max(pdf_start, min(max_pdf, next_ps - 1))
                else:
                    pdf_end = max(pdf_start, min(len(doc), max_pdf))
                be = max(bs, pdf_end - offset)

                if slug in existing_map and existing_map[slug].get("llmEnriched"):
                    rec = dict(existing_map[slug])
                    rec["sourceDocumentId"] = doc_id
                    rec["textbookTitle"] = textbook_title
                    rec["chapterNumber"] = ch_no
                    rec["chapterTitleTa"] = title_ta
                    rec["chapterTitleEn"] = title_en
                    rec["conceptTitleTa"] = title_ta
                    rec["conceptTitleEn"] = title_en
                    rec["pageStart"] = bs
                    rec["pageEnd"] = be
                    cached_records.append(rec)
                    continue

                # Extract raw text across [pdf_start, pdf_end]
                text_parts = []
                for pno in range(pdf_start, pdf_end + 1):
                    t = clean_pdf_text(doc[pno - 1].get_text("text"))
                    if t:
                        text_parts.append(t)
                full_text = "\n\n".join(text_parts)
                if b["pdf"] not in FORCE_VISION_PDFS and meaningful_char_count(full_text) >= 250:
                    pending_tasks.append({
                        "classLevel": cls,
                        "term": term_label,
                        "subjectName": subj,
                        "medium": b["medium"],
                        "sourceDocumentId": doc_id,
                        "textbookTitle": textbook_title,
                        "chapterNumber": ch_no,
                        "chapterTitleTa": title_ta,
                        "chapterTitleEn": title_en,
                        "conceptSlug": slug,
                        "pageStart": bs,
                        "pageEnd": be,
                        "mode": "TEXT",
                        "rawExcerpt": full_text[:6500],
                    })
                else:
                    sample_idxs = sample_pdf_pages(len(doc), pdf_start, pdf_end, max_pages=5)
                    images_b64 = [
                        base64.b64encode(doc[pidx].get_pixmap(dpi=85).tobytes("jpeg")).decode()
                        for pidx in sample_idxs
                    ]
                    pending_tasks.append({
                        "classLevel": cls,
                        "term": term_label,
                        "subjectName": subj,
                        "medium": b["medium"],
                        "sourceDocumentId": doc_id,
                        "textbookTitle": textbook_title,
                        "chapterNumber": ch_no,
                        "chapterTitleTa": title_ta,
                        "chapterTitleEn": title_en,
                        "conceptSlug": slug,
                        "pageStart": bs,
                        "pageEnd": be,
                        "mode": "VISION",
                        "imagesB64": images_b64,
                    })
    finally:
        for d in docs_cache.values():
            d.close()

    return books_meta, cached_records, pending_tasks


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--classes", nargs="+", default=["2", "3", "4", "5", "6", "7", "8"])
    parser.add_argument("--pdf-dir", default=r"C:\Users\Admin\Downloads\1-12 pdf")
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--sync-only", action="store_true")
    args = parser.parse_args()

    env = load_env(ROOT_DIR / ".env.local")
    api_key = env.get("GEMINI_API_KEY", "")
    if not api_key and not args.sync_only:
        raise RuntimeError("GEMINI_API_KEY missing in .env.local")

    tocs = json.loads(TOCS_PATH.read_text(encoding="utf-8"))
    pdf_dir = Path(args.pdf_dir)

    for cls in args.classes:
        class_books = [v for v in tocs.values() if v["class"] == str(cls)]
        if not class_books:
            continue

        out_path = CURRICULUM_DIR / f"class{cls}-knowledge.json"
        existing_map: dict[str, dict[str, Any]] = {}
        if out_path.exists():
            try:
                prev = json.loads(out_path.read_text(encoding="utf-8"))
                for item in prev.get("concepts", []):
                    existing_map[item["conceptSlug"]] = item
            except Exception:
                pass

        books_meta, records, pending = build_tasks_for_class(str(cls), class_books, pdf_dir, existing_map)
        text_cnt = sum(1 for t in pending if t["mode"] == "TEXT")
        vis_cnt = sum(1 for t in pending if t["mode"] == "VISION")
        print(
            f"\n=== Class {cls}: {len(books_meta)} books | cached={len(records)} | todo={len(pending)} (TEXT={text_cnt}, VISION={vis_cnt}) ===",
            flush=True,
        )

        if not args.sync_only and pending:
            lock = threading.Lock()
            with ThreadPoolExecutor(max_workers=args.workers) as pool:
                futs = {pool.submit(enrich_unit, api_key, t): t for t in pending}
                done_n = 0
                for fut in as_completed(futs):
                    rec = fut.result()
                    with lock:
                        records.append(rec)
                        done_n += 1
                        tag = "OK" if rec["llmEnriched"] else "WARN"
                        print(
                            f"  [{done_n}/{len(pending)}] [{tag}] Class {cls} {rec['subjectName']} Ch.{rec['chapterNumber']}: {rec['chapterTitleEn'][:45]}",
                            flush=True,
                        )
                        if done_n % 8 == 0:
                            save_class_bundle(str(cls), records)

        save_class_bundle(str(cls), records)
        sync_class_to_supabase(env, str(cls), books_meta, records)


if __name__ == "__main__":
    main()
