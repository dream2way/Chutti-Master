"""
Ingests Tamil Nadu Class 1 (Term 2, 2026-27) textbooks from Downloads\\1-12 pdf:
  - 1st-tamil-tamil-medium-term-2-2026.pdf (81 pages -> 4 lessons)
  - 1st-english-english-medium-term-2-2026.pdf (71 pages -> 7 lessons)
  - 1st-maths-tamil-medium-term-2-2026.pdf (73 pages -> 6 lessons)
  - 1st-environmental-science-tamil-medium-term-2-2026.pdf (52 pages -> 2 lessons)

Because these PDFs contain scanned page images, this script renders representative
pages per lesson as JPEG images and uses Gemini Vision to transcribe, extract, and
create age-appropriate (Class 1, ages 5-6) bilingual Tamil + English learning concepts.
Results are saved incrementally to src/modules/curriculum/class1-term2-knowledge.json
and synced to Supabase source_documents, curriculum_chunks, and curriculum_concepts.

Usage:
  python scripts/ingest_class1_term2.py
  python scripts/ingest_class1_term2.py --pdf-dir "C:\\Users\\Admin\\Downloads\\1-12 pdf"
"""

from __future__ import annotations

import base64
import json
import re
import sys
import time
import uuid
from pathlib import Path
from typing import Any
from urllib import error, request

import pymupdf

ROOT_DIR = Path(__file__).resolve().parent.parent
OUT_JSON_PATH = ROOT_DIR / "src" / "modules" / "curriculum" / "class1-term2-knowledge.json"


def resolve_pdf_dir() -> Path:
    for idx, arg in enumerate(sys.argv):
        if arg == "--pdf-dir" and idx + 1 < len(sys.argv):
            return Path(sys.argv[idx + 1])
        if arg.startswith("--pdf-dir="):
            return Path(arg.split("=", 1)[1])
    sub = Path.home() / "Downloads" / "1-12 pdf"
    return sub if sub.exists() else (Path.home() / "Downloads")


PDF_DIR = resolve_pdf_dir()

TAMIL_PDF = PDF_DIR / "1st-tamil-tamil-medium-term-2-2026.pdf"
ENGLISH_PDF = PDF_DIR / "1st-english-english-medium-term-2-2026.pdf"
MATHS_PDF = PDF_DIR / "1st-maths-tamil-medium-term-2-2026.pdf"
EVS_PDF = PDF_DIR / "1st-environmental-science-tamil-medium-term-2-2026.pdf"

# Exact verified PDF page spans (1-indexed) and book page numbers:
# Tamil:   pdf_page = book_page + 10 (PDF p.11 = Book p.1; PDF p.80 = Book p.70)
# English: pdf_page = book_page - 63 (PDF p.12 = Book p.75; PDF p.70 = Book p.133)
# Maths:   pdf_page = book_page + 6  (PDF p.7  = Book p.1; PDF p.71 = Book p.65)
# EVS:     pdf_page = book_page - 62 (PDF p.7  = Book p.69; PDF p.51 = Book p.113)
BOOK_SPECS: list[dict[str, Any]] = [
    {
        "subject": "Tamil",
        "medium": "tamil",
        "sourceDocumentId": "11111111-1111-4111-8111-111111110111",
        "textbookTitle": "TN State Board Class 1 Tamil (Term 2 · 2026-27)",
        "pdfPath": TAMIL_PDF,
        "sourceTag": "local-ingest://1st-tamil-tamil-medium-term-2-2026.pdf",
        "units": [
            (5, "பருவம் 2 · ஐ... மகிழ்ச்சி!", "Term 2 · Unit 1.1: Ai... Magizhchi! (Term 1 Listening, Speaking, Reading & Writing Recall)", 1, 6, 11, 16),
            (6, "பருவம் 2 · கண்ணாமூச்சி", "Term 2 · Unit 1.2: Kannaamoochi (Picture Story: Uyirmei Letters அ, ஆ Series)", 7, 27, 17, 37),
            (7, "பருவம் 2 · கிலிங்... கிலிங்...", "Term 2 · Unit 2.1: Kiling... Kiling... (Picture Story: Uyirmei Letters இ, ஈ Series)", 28, 44, 38, 54),
            (8, "பருவம் 2 · எதனால்? எதனால்?", "Term 2 · Unit 2.2: Ethanaal? Ethanaal? (Picture Story: Uyirmei Letters உ, ஊ Series)", 45, 70, 55, 80),
        ],
    },
    {
        "subject": "English",
        "medium": "english",
        "sourceDocumentId": "11111111-1111-4111-8111-111111110121",
        "textbookTitle": "TN State Board Class 1 English (Term 2 · 2026-27)",
        "pdfPath": ENGLISH_PDF,
        "sourceTag": "local-ingest://1st-english-english-medium-term-2-2026.pdf",
        "units": [
            (8, "Term 2 · Unit 1.1: My School Bag", "Term 2 · Unit 1.1: My School Bag (Classroom Objects & Numbers 1-10)", 75, 79, 12, 16),
            (9, "Term 2 · Unit 1.2: The Train Station", "Term 2 · Unit 1.2: The Train Station (Short 'a' Sound & Action Words)", 80, 85, 17, 22),
            (10, "Term 2 · Unit 1.3: Bits of Paper", "Term 2 · Unit 1.3: Bits of Paper (Cleanliness Rhyme & 'This is a / an')", 86, 98, 23, 35),
            (11, "Term 2 · Unit 1.4: The Cat's Hat", "Term 2 · Unit 1.4: The Cat's Hat (Phonics, Reading & Sight Words)", 99, 105, 36, 42),
            (12, "Term 2 · Unit 2.1: The Orange Flowers", "Term 2 · Unit 2.1: The Orange Flowers (Flowers, Colours & Nature)", 106, 111, 43, 48),
            (13, "Term 2 · Unit 2.2: The Little Caterpillar", "Term 2 · Unit 2.2: The Little Caterpillar (Insects, Short 'i' Sound & 'These are')", 112, 125, 49, 62),
            (14, "Term 2 · Unit 2.3: A Pig in the Pit", "Term 2 · Unit 2.3: A Pig in the Pit (Phonics Story & Term 2 Review)", 126, 133, 63, 70),
        ],
    },
    {
        "subject": "Mathematics",
        "medium": "tamil",
        "sourceDocumentId": "11111111-1111-4111-8111-111111110131",
        "textbookTitle": "TN State Board Class 1 Mathematics (Term 2 Tamil Medium · 2026-27)",
        "pdfPath": MATHS_PDF,
        "sourceTag": "local-ingest://1st-maths-tamil-medium-term-2-2026.pdf",
        "units": [
            (9, "பருவம் 2 · தாகமுள்ள பறவைகள்", "Term 2 · Lesson 1: Thirsty Birds (Numbers 11 to 20, Tens & Ones)", 1, 24, 7, 30),
            (10, "பருவம் 2 · நிழல் விளையாட்டு", "Term 2 · Lesson 2: Shadow Play (Shapes, Shadows & Spatial Reasoning)", 25, 29, 31, 35),
            (11, "பருவம் 2 · எங்களின் புதிய வளையல்கள்", "Term 2 · Lesson 3: Our New Bangles (Number Combinations & Addition up to 20)", 30, 41, 36, 47),
            (12, "பருவம் 2 · பள்ளி செல்லும் வழியில்", "Term 2 · Lesson 4: On the Way to School (Paths, Distances & Directions)", 42, 46, 48, 52),
            (13, "பருவம் 2 · என்னால் முடியும், உன்னால் முடியுமா?", "Term 2 · Lesson 5: I Can, Can You? (Measurement & Comparison)", 47, 52, 53, 58),
            (14, "பருவம் 2 · பெட்டியில் உள்ள வளையல்கள்", "Term 2 · Lesson 6: Bangles in the Box (Subtraction & Grouping up to 20)", 53, 65, 59, 71),
        ],
    },
    {
        "subject": "Environmental Studies",
        "medium": "tamil",
        "sourceDocumentId": "11111111-1111-4111-8111-111111110141",
        "textbookTitle": "TN State Board Class 1 Environmental Studies (Term 2 Tamil Medium · 2026-27)",
        "pdfPath": EVS_PDF,
        "sourceTag": "local-ingest://1st-environmental-science-tamil-medium-term-2-2026.pdf",
        "units": [
            (5, "பருவம் 2 · நமது பசுமை நண்பர்கள்", "Term 2 · Lesson 1: Our Green Friends (Plants Around Us, Parts of a Plant, Seeds & Care)", 69, 91, 7, 29),
            (6, "பருவம் 2 · ஜீனியின் தோட்டம்", "Term 2 · Lesson 2: Jeeni's Garden (Garden Life, Seasons, Soil & Caring for Nature)", 92, 113, 30, 51),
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
    return sorted({start_idx + round(i * step) for i in range(max_pages)})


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
    sample_indices = sample_pdf_pages(doc, pdf_start, pdf_end, max_pages=5)

    prompt = f"""You are a warm, caring Tamil Nadu State Board Class 1 (1st Standard, age 5-6) teacher.
Inspect the attached textbook page images from Class 1 Term 2 {subject} ({medium} medium), Lesson {unit_no}: "{title_ta}" / "{title_en}" (Book pages {book_start}-{book_end}).
Ignore any website watermarks like "www.tntextbooks.in" or "www.tamilaruvi.in". Read the actual textbook words, stories, rhymes, letters, numbers, and activities visible on these pages.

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
            with request.urlopen(req, timeout=45) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            text = "".join(p.get("text", "") for p in data["candidates"][0]["content"]["parts"]).strip()
            if text:
                parsed = _parse_llm_json(text)
                if parsed is not None:
                    return parsed
        except error.HTTPError as err:
            print(f"  [retry {model_name} HTTP {err.code}]", flush=True)
            if err.code in (429, 503):
                time.sleep(1.5)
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
        "term": "Term 2",
        "concepts": records,
    }
    OUT_JSON_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON_PATH.write_text(json.dumps(bundle, ensure_ascii=False, indent=2), encoding="utf-8")


def sync_to_supabase(env: dict[str, str], records: list[dict[str, Any]]) -> None:
    sb_url = env.get("NEXT_PUBLIC_SUPABASE_URL", "")
    sb_key = env.get("SUPABASE_SERVICE_ROLE_KEY", "") or env.get("SUPABASE_SECRET_KEY", "")
    if not sb_url or not sb_key:
        raise RuntimeError("Supabase env vars missing in .env.local")

    for spec in BOOK_SPECS:
        doc_id = spec["sourceDocumentId"]
        sub_records = [r for r in records if r["sourceDocumentId"] == doc_id]
        if not sub_records:
            continue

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
                "class_level": "1",
                "medium": spec["medium"],
                "subject_name": spec["subject"],
                "edition": "2026-27 (Term 2)",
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
        st_co, co_body = supabase_rest(
            sb_url,
            sb_key,
            "curriculum_concepts?on_conflict=id",
            method="POST",
            prefer="resolution=merge-duplicates,return=minimal",
            body=concept_rows,
        )
        print(
            f"Synced Class 1 Term 2 {spec['subject']}: doc HTTP {st_doc}, "
            f"{len(chunk_rows)} chunks (HTTP {st_ch}), {len(concept_rows)} concepts (HTTP {st_co})"
        )
        if st_co >= 400:
            print("  Concept sync error:", str(co_body)[:300])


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

        for idx_in_book, (unit_no, title_ta, title_en, book_start, book_end, pdf_start, pdf_end) in enumerate(spec["units"], start=1):
            slug = f"c1-t2-{spec['subject'].lower().replace(' ', '-')}-u{idx_in_book}"
            key = f"{spec['subject']}::{slug}"
            if key in existing_map and existing_map[key].get("llmEnriched"):
                cached = dict(existing_map[key])
                cached["chapterNumber"] = unit_no
                cached["chapterTitleTa"] = title_ta
                cached["chapterTitleEn"] = title_en
                cached["conceptTitleTa"] = title_ta
                cached["conceptTitleEn"] = title_en
                records.append(cached)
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
                    "keywords": [spec["subject"], "Class 1", "Term 2", title_ta, title_en],
                    "chunkText": f"Class 1 Term 2 {spec['subject']} — {title_ta} ({title_en}), pages {book_start}-{book_end}.",
                    "explanationTa": f"வகுப்பு 1 பருவம் 2 {spec['subject']} — {title_ta}.",
                    "explanationEn": f"Class 1 Term 2 {spec['subject']} — {title_en} (Pages {book_start}-{book_end}).",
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

    for doc in docs_cache.values():
        doc.close()

    save_bundle(records)
    print(f"Saved {len(records)} Class 1 Term 2 lessons -> {OUT_JSON_PATH}")
    sync_to_supabase(env, records)


if __name__ == "__main__":
    main()
