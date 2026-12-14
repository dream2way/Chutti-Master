"""
Ingests Tamil Nadu Class 1 (Term 1, 2026-27) textbooks from Downloads:
  - Tamil & English Integrated Book (176 pages -> Tamil 4 lessons, English 7 lessons)
  - Mathematics & Environmental Studies Integrated Book TM (144 pages -> Maths 8 lessons, EVS 4 lessons)

Because these PDFs contain scanned page images with watermark overlays, this script renders
representative pages per lesson as JPEG images and uses Gemini Vision to transcribe, extract,
and create age-appropriate (Class 1, ages 5-6) bilingual Tamil + English learning concepts.
Results are saved incrementally to src/modules/curriculum/class1-term1-knowledge.json
and synced to Supabase source_documents, curriculum_chunks, and curriculum_concepts.

Usage:
  python scripts/ingest_class1_term1.py
"""

from __future__ import annotations

import base64
import json
import os
import re
import sys
import time
import uuid
from pathlib import Path
from typing import Any
from urllib import error, request

import pymupdf

ROOT_DIR = Path(__file__).resolve().parent.parent
OUT_JSON_PATH = ROOT_DIR / "src" / "modules" / "curriculum" / "class1-term1-knowledge.json"


def resolve_pdf_dir() -> Path:
    for idx, arg in enumerate(sys.argv):
        if arg == "--pdf-dir" and idx + 1 < len(sys.argv):
            return Path(sys.argv[idx + 1])
        if arg.startswith("--pdf-dir="):
            return Path(arg.split("=", 1)[1])
    return Path.home() / "Downloads"


PDF_DIR = resolve_pdf_dir()

TE_PDF = PDF_DIR / "Tamil Nadu 1st STD (Term 1) Tamil and English New Textbook 2026-2027 Download Here.pdf"
ME_PDF = PDF_DIR / "Tamil Nadu 1st STD (Term 1) Maths and EVS New Textbook TM 2026-2027 Download Here.pdf"

# Exact verified PDF page spans (1-indexed) and book page numbers:
# TE book offset: +10 (PDF p.11 = Tamil Book p.1; PDF p.99 = English Book p.89)
# ME book offset: +7  (PDF p.8  = Maths Book p.1; PDF p.87 = EVS Book p.80)
BOOK_SPECS: list[dict[str, Any]] = [
    {
        "subject": "Tamil",
        "medium": "tamil",
        "sourceDocumentId": "11111111-1111-4111-8111-111111110110",
        "textbookTitle": "TN State Board Class 1 Tamil (Term 1 · 2026-27)",
        "pdfPath": TE_PDF,
        "sourceTag": "local-ingest://1st_Term1_Tamil_English_2026-27.pdf#tamil",
        "units": [
            (1, "மகிழ்வோடு விளையாடு", "Unit 1.1: Magizhvodu Vilaiyaadu (Joyful Play & Oral Readiness)", 1, 16, 11, 26),
            (2, "கண்டுபிடி... கண்டுபிடி...", "Unit 1.2: Kandupidi Kandupidi (Discovering Sounds, Vowels & Consonants)", 17, 53, 27, 63),
            (3, "பாப்பாவோடு பாடலாம்!", "Unit 2.1: Paappavodu Paadalaam (Songs, Letters & Simple Words)", 54, 81, 64, 91),
            (4, "வந்த பாதை", "Unit 2.2: Vandha Paadhai (Term 1 Review & Picture Practice)", 82, 86, 92, 96),
        ],
    },
    {
        "subject": "English",
        "medium": "english",
        "sourceDocumentId": "11111111-1111-4111-8111-111111110120",
        "textbookTitle": "TN State Board Class 1 English (Term 1 · 2026-27)",
        "pdfPath": TE_PDF,
        "sourceTag": "local-ingest://1st_Term1_Tamil_English_2026-27.pdf#english",
        "units": [
            (1, "Unit 1.1: Hi! Hello!", "Unit 1.1: Hi! Hello! (Greetings & Self-Introduction)", 89, 99, 99, 109),
            (2, "Unit 1.2: Simba and Chinnu", "Unit 1.2: Simba and Chinnu (Picture Story & Phonics)", 100, 108, 110, 118),
            (3, "Unit 1.3: Shake and Jump!", "Unit 1.3: Shake and Jump! (Action Words & Body Parts)", 109, 119, 119, 129),
            (4, "Unit 1.4: Look at me!", "Unit 1.4: Look at me! (Alphabet Sounds & Sight Words)", 120, 134, 130, 144),
            (5, "Unit 2.1: Anu's Red Ribbon", "Unit 2.1: Anu's Red Ribbon (Family, Colours & Story)", 135, 142, 145, 152),
            (6, "Unit 2.2: My Finger Family", "Unit 2.2: My Finger Family (Family Members Rhyme & Words)", 143, 153, 153, 163),
            (7, "Unit 2.3: The Big Big Beetroot", "Unit 2.3: The Big Big Beetroot (Cooperation Story & Review)", 154, 166, 164, 176),
        ],
    },
    {
        "subject": "Mathematics",
        "medium": "tamil",
        "sourceDocumentId": "11111111-1111-4111-8111-111111110130",
        "textbookTitle": "TN State Board Class 1 Mathematics (Term 1 Tamil Medium · 2026-27)",
        "pdfPath": ME_PDF,
        "sourceTag": "local-ingest://1st_Term1_Maths_EVS_TM_2026-27.pdf#maths",
        "units": [
            (1, "பந்து எங்கே?", "Lesson 1: Where is the Ball? (Spatial Positions: Top, Bottom, Inside, Outside)", 1, 7, 8, 14),
            (2, "எனக்குப் பிடித்த பொருள்கள்", "Lesson 2: My Favourite Objects (Shapes, Sizes & Sorting)", 8, 15, 15, 22),
            (3, "பொம்மைகள் எத்தனை?", "Lesson 3: How Many Toys? (Counting Numbers 1 to 9 & Zero)", 16, 35, 23, 42),
            (4, "விடுபட்டவை எவை?", "Lesson 4: Which Ones are Missing? (Number Order & Sequences)", 36, 44, 43, 51),
            (5, "யாரிடம் அதிகம்?", "Lesson 5: Who Has More? (Comparing Quantities: More & Less)", 45, 46, 52, 53),
            (6, "மொத்த பலூன்கள்", "Lesson 6: Total Balloons (Introduction to Addition up to 9)", 47, 57, 54, 64),
            (7, "என்னைச் சுற்றியுள்ள பொருள்கள்", "Lesson 7: Objects Around Me (Flat & Solid Shapes)", 58, 64, 65, 71),
            (8, "மீதி பலூன்கள்", "Lesson 8: Remaining Balloons (Introduction to Subtraction)", 65, 76, 72, 83),
        ],
    },
    {
        "subject": "Environmental Studies",
        "medium": "tamil",
        "sourceDocumentId": "11111111-1111-4111-8111-111111110140",
        "textbookTitle": "TN State Board Class 1 Environmental Studies (Term 1 Tamil Medium · 2026-27)",
        "pdfPath": ME_PDF,
        "sourceTag": "local-ingest://1st_Term1_Maths_EVS_TM_2026-27.pdf#evs",
        "units": [
            (1, "என் உலகம்", "Lesson 1: My World (Living & Non-Living Things Around Us)", 80, 87, 87, 94),
            (2, "என் நலம்", "Lesson 2: My Health (Personal Hygiene, Healthy Food & Safety)", 88, 101, 95, 108),
            (3, "இயற்கையின் பரிசுகள்", "Lesson 3: Gifts of Nature (Plants, Trees, Water, Sun & Air)", 102, 115, 109, 122),
            (4, "என்னைச் சுற்றியுள்ள விலங்குகள்", "Lesson 4: Animals Around Me (Domestic & Wild Animals, Birds & Insects)", 116, 137, 123, 144),
        ],
    },
]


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
        if not parsed:
            return None
        parsed = parsed[0]
    return parsed if isinstance(parsed, dict) else None


def sample_pdf_pages(doc: pymupdf.Document, pdf_start: int, pdf_end: int, max_pages: int = 5) -> list[int]:
    """Return 0-indexed representative page indices spanning [pdf_start, pdf_end] (1-indexed)."""
    start_idx = max(0, pdf_start - 1)
    end_idx = min(len(doc) - 1, pdf_end - 1)
    total = end_idx - start_idx + 1
    if total <= max_pages:
        return list(range(start_idx, end_idx + 1))
    step = (total - 1) / (max_pages - 1)
    chosen = sorted({start_idx + round(i * step) for i in range(max_pages)})
    return chosen


def extract_lesson_with_vision(
    api_key: str,
    doc: pymupdf.Document,
    spec: dict[str, Any],
    unit_no: int,
    title_ta: str,
    title_en: str,
    book_start: int,
    book_end: int,
    pdf_start: int,
    pdf_end: int,
) -> dict[str, Any] | None:
    subject = spec["subject"]
    medium = spec["medium"]
    sample_indices = sample_pdf_pages(doc, pdf_start, pdf_end, max_pages=4)

    prompt = f"""You are a warm, caring Tamil Nadu State Board Class 1 (1st Standard, age 5-6) teacher.
Inspect the attached textbook page images from Class 1 Term 1 {subject} ({medium} medium), Lesson {unit_no}: "{title_ta}" / "{title_en}" (Book pages {book_start}-{book_end}).
Ignore any website watermarks like "www.tamilaruvi.in" or "Padasalai". Read the actual textbook words, stories, rhymes, letters, numbers, and activities visible on these pages.

Return STRICT JSON tailored for a 6-year-old Class 1 learner:
{{
  "keywords": ["8 to 12 simple bilingual Tamil & English words/concepts from this lesson"],
  "chunkText": "220-320 word rich, accurate summary of the actual words, letters, stories, numbers, or concepts taught in these textbook pages.",
  "explanationTa": "Warm, joyful, easy-to-understand Tamil teacher explanation (2 short paragraphs) speaking kindly to a Class 1 child.",
  "explanationEn": "Warm, simple Class 1 English explanation (2 short paragraphs) of what this lesson teaches.",
  "workedExampleTa": "One fun simple example or activity from the lesson in Tamil (with answer).",
  "workedExampleEn": "Same simple example/activity in English (with answer).",
  "quickCheckTa": "One very easy, child-friendly quick check question in Tamil.",
  "quickCheckEn": "Same quick check question in English."
}}"""

    parts: list[dict[str, Any]] = [{"text": prompt}]
    for idx in sample_indices:
        pix = doc[idx].get_pixmap(dpi=85)
        parts.append({"text": f"Textbook page (PDF #{idx + 1}):"})
        parts.append({"inlineData": {"mimeType": "image/jpeg", "data": base64.b64encode(pix.tobytes("jpeg")).decode()}})

    models = [
        "gemini-3.1-flash-lite",
        "gemini-3-flash-preview",
        "gemini-3.5-flash",
        "gemini-3.8-flash",
    ]
    for model_name in models:
        gen_cfg: dict[str, Any] = {
            "temperature": 0.2,
            "maxOutputTokens": 2200,
            "responseMimeType": "application/json",
        }
        if model_name in ("gemini-3.8-flash", "gemini-3.5-flash"):
            gen_cfg["thinkingConfig"] = {"thinkingBudget": 0}
        body = json.dumps({"contents": [{"role": "user", "parts": parts}], "generationConfig": gen_cfg}).encode("utf-8")
        req = request.Request(
            f"https://generativelanguage.googleapis.com/v1beta/models/{model_name}:generateContent?key={api_key}",
            data=body,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            with request.urlopen(req, timeout=35) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            text = "".join(p.get("text", "") for p in data["candidates"][0]["content"]["parts"]).strip()
            if text:
                parsed = _parse_llm_json(text)
                if parsed is not None:
                    return parsed
        except error.HTTPError as err:
            print(f"  [retry {model_name} HTTP {err.code}]", flush=True)
            if err.code in (429, 503):
                time.sleep(1)
            continue
        except Exception as err:
            print(f"  [retry {model_name} {type(err).__name__}]", flush=True)
            continue
    return None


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


def save_bundle(records: list[dict[str, Any]]) -> None:
    bundle = {
        "boardCode": "TN_STATE",
        "academicYear": "2026-27",
        "classLevel": "1",
        "concepts": records,
    }
    OUT_JSON_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON_PATH.write_text(json.dumps(bundle, ensure_ascii=False, indent=2), encoding="utf-8")


def sync_to_supabase(env: dict[str, str], records: list[dict[str, Any]]) -> None:
    sb_url = env.get("NEXT_PUBLIC_SUPABASE_URL", "")
    sb_key = env.get("SUPABASE_SERVICE_ROLE_KEY", "") or env.get("SUPABASE_SECRET_KEY", "")
    if not sb_url or not sb_key:
        return

    for spec in BOOK_SPECS:
        doc_id = spec["sourceDocumentId"]
        sub_records = [r for r in records if r["sourceDocumentId"] == doc_id]
        if not sub_records:
            continue

        supabase_rest(
            sb_url,
            sb_key,
            "source_documents?on_conflict=id",
            method="POST",
            prefer="resolution=merge-duplicates,return=minimal",
            body={
                "id": doc_id,
                "board_code": "TN_STATE",
                "academic_year": "2026-27",
                "class_level": "1",
                "medium": spec["medium"],
                "subject_name": spec["subject"],
                "edition": "2026-27 (Term 1)",
                "source_url": spec["sourceTag"],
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
                "class_level": "1",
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
        st_ch, _ = supabase_rest(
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
                "class_level": "1",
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
        print(f"Synced Class 1 {spec['subject']}: {len(chunk_rows)} chunks (HTTP {st_ch}), {len(concept_rows)} concepts (HTTP {st_co})")


def main() -> None:
    env = load_env(ROOT_DIR / ".env.local")
    api_key = env.get("GEMINI_API_KEY", "")
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY missing in .env.local")

    existing_map: dict[str, dict[str, Any]] = {}
    if OUT_JSON_PATH.exists():
        try:
            prev = json.loads(OUT_JSON_PATH.read_text(encoding="utf-8"))
            for item in prev.get("concepts", []):
                key = f"{item['subjectName']}::{item['conceptSlug']}"
                existing_map[key] = item
        except Exception:
            pass

    docs_cache: dict[Path, pymupdf.Document] = {}
    records: list[dict[str, Any]] = []

    for spec in BOOK_SPECS:
        pdf_path: Path = spec["pdfPath"]
        if not pdf_path.exists():
            print(f"[SKIP] Missing PDF: {pdf_path}")
            continue
        if pdf_path not in docs_cache:
            docs_cache[pdf_path] = pymupdf.open(str(pdf_path))
        doc = docs_cache[pdf_path]

        for unit_no, title_ta, title_en, book_start, book_end, pdf_start, pdf_end in spec["units"]:
            slug = f"c1-{spec['subject'].lower().replace(' ', '-')}-u{unit_no}"
            key = f"{spec['subject']}::{slug}"
            if key in existing_map and existing_map[key].get("llmEnriched"):
                records.append(existing_map[key])
                print(f"[CACHE] {spec['subject']} L{unit_no}: {title_en[:45]}")
                continue

            out = extract_lesson_with_vision(
                api_key, doc, spec, unit_no, title_ta, title_en, book_start, book_end, pdf_start, pdf_end
            )
            if not out:
                print(f"[WARN] Vision fallback for {spec['subject']} L{unit_no}")
                rec = {
                    "sourceDocumentId": spec["sourceDocumentId"],
                    "textbookTitle": spec["textbookTitle"],
                    "subjectName": spec["subject"],
                    "medium": spec["medium"],
                    "chapterNumber": unit_no,
                    "chapterTitleTa": title_ta,
                    "chapterTitleEn": title_en,
                    "conceptSlug": slug,
                    "conceptTitleTa": title_ta,
                    "conceptTitleEn": title_en,
                    "keywords": [spec["subject"], "Class 1", "Term 1", title_ta, title_en],
                    "chunkText": f"Class 1 Term 1 {spec['subject']} — {title_ta} ({title_en}), pages {book_start}-{book_end}.",
                    "explanationTa": f"வகுப்பு 1 {spec['subject']} — {title_ta}.",
                    "explanationEn": f"Class 1 {spec['subject']} — {title_en} (Pages {book_start}-{book_end}).",
                    "workedExampleTa": None,
                    "workedExampleEn": None,
                    "quickCheckTa": f"{title_ta} பாடத்திலிருந்து ஒரு சொல் அல்லது எண்ணைக் கூறுக.",
                    "quickCheckEn": f"Name one thing you learned in {title_en}.",
                    "pageStart": book_start,
                    "pageEnd": book_end,
                    "llmEnriched": False,
                }
            else:
                rec = {
                    "sourceDocumentId": spec["sourceDocumentId"],
                    "textbookTitle": spec["textbookTitle"],
                    "subjectName": spec["subject"],
                    "medium": spec["medium"],
                    "chapterNumber": unit_no,
                    "chapterTitleTa": title_ta,
                    "chapterTitleEn": title_en,
                    "conceptSlug": slug,
                    "conceptTitleTa": title_ta,
                    "conceptTitleEn": title_en,
                    "keywords": out.get("keywords") or [spec["subject"], title_ta, title_en],
                    "chunkText": out.get("chunkText") or f"{title_ta} ({title_en})",
                    "explanationTa": out.get("explanationTa") or title_ta,
                    "explanationEn": out.get("explanationEn") or title_en,
                    "workedExampleTa": out.get("workedExampleTa"),
                    "workedExampleEn": out.get("workedExampleEn"),
                    "quickCheckTa": out.get("quickCheckTa"),
                    "quickCheckEn": out.get("quickCheckEn"),
                    "pageStart": book_start,
                    "pageEnd": book_end,
                    "llmEnriched": True,
                }
                print(f"[OK] {spec['subject']} L{unit_no}: {title_en[:50]}", flush=True)

            records.append(rec)
            save_bundle(records)
            time.sleep(1.5)

    save_bundle(records)
    print(f"Saved {len(records)} Class 1 Term 1 lessons -> {OUT_JSON_PATH}")
    sync_to_supabase(env, records)


if __name__ == "__main__":
    main()
