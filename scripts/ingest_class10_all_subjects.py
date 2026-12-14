"""
Ingests Class 10 Samacheer Kalvi Science (Tamil), Social Science (Tamil), English, and Tamil
textbook PDFs using PyMuPDF TOC boundaries, normalizes Tamil PDF text, seeds Supabase
source_documents + curriculum_chunks immediately (Pass A), and enriches structured bilingual
concept models via Gemini Flash with incremental saves + resume support (Pass B).

Usage:
  python scripts/ingest_class10_all_subjects.py
  python scripts/ingest_class10_all_subjects.py --pass-a-only
"""

from __future__ import annotations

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
OUT_JSON_PATH = ROOT_DIR / "src" / "modules" / "curriculum" / "class10-subjects-knowledge.json"


def resolve_pdf_dir() -> Path:
    for idx, arg in enumerate(sys.argv):
        if arg == "--pdf-dir" and idx + 1 < len(sys.argv):
            return Path(sys.argv[idx + 1])
        if arg.startswith("--pdf-dir="):
            return Path(arg.split("=", 1)[1])
    env_dir = os.environ.get("PDF_DIR")
    if env_dir:
        return Path(env_dir)
    return Path.home() / "Downloads"


PDF_DIR = resolve_pdf_dir()

BOOK_SPECS = [
    {
        "subject": "Science",
        "medium": "tamil",
        "sourceDocumentId": "11111111-1111-4111-8111-111111111020",
        "textbookTitle": "TN State Board Class 10 Science (Tamil Medium)",
        "pdfPath": PDF_DIR / "10th_Science_TM_Text.pdf",
        "sourceTag": "local-ingest://10th_Science_TM_Text.pdf",
        "unitTitles": [
            (1, "இயக்க விதிகள்", "Laws of Motion"),
            (2, "ஒளியியல்", "Optics"),
            (3, "வெப்ப இயற்பியல்", "Thermal Physics"),
            (4, "மின்னோட்டவியல்", "Electricity"),
            (5, "ஒலியியல்", "Acoustics"),
            (6, "அணுக்கரு இயற்பியல்", "Nuclear Physics"),
            (7, "அணுக்களும் மூலக்கூறுகளும்", "Atoms and Molecules"),
            (8, "தனிமங்களின் ஆவர்த்தன வகைப்பாடு", "Periodic Classification of Elements"),
            (9, "கரைசல்கள்", "Solutions"),
            (10, "வேதிவினைகளின் வகைகள்", "Types of Chemical Reactions"),
            (11, "கார்பனும் அதன் சேர்மங்களும்", "Carbon and its Compounds"),
            (12, "தாவர உள்ளமைப்பியல் மற்றும் தாவர செயலியல்", "Plant Anatomy and Plant Physiology"),
            (13, "உயிரினங்களின் அமைப்பு நிலைகள்", "Structural Organisation of Animals"),
            (14, "தாவரங்களின் கடத்துதல் மற்றும் விலங்குகளின் சுற்றோட்டம்", "Transportation in Plants and Circulation in Animals"),
            (15, "நரம்பு மண்டலம்", "Nervous System"),
            (16, "தாவர மற்றும் விலங்கு ஹார்மோன்கள்", "Plant and Animal Hormones"),
            (17, "தாவரங்கள் மற்றும் விலங்குகளில் இனப்பெருக்கம்", "Reproduction in Plants and Animals"),
            (18, "மரபியல்", "Genetics / Heredity"),
            (19, "உயிரின் தோற்றமும் பரிணாமமும்", "Origin and Evolution of Life"),
            (20, "இனக்கலப்பு மற்றும் உயிரித்தொழில்நுட்பவியல்", "Breeding and Biotechnology"),
            (21, "உடல் நலம் மற்றும் நோய்கள்", "Health and Diseases"),
            (22, "சுற்றுச்சூழல் மேலாண்மை", "Environmental Management"),
            (23, "காட்சித் தொடர்பு", "Visual Communication"),
        ],
    },
    {
        "subject": "Social Science",
        "medium": "tamil",
        "sourceDocumentId": "11111111-1111-4111-8111-111111111030",
        "textbookTitle": "TN State Board Class 10 Social Science (Tamil Medium)",
        "pdfPath": PDF_DIR / "10th_Social Science_TM_Text.pdf",
        "sourceTag": "local-ingest://10th_Social_Science_TM_Text.pdf",
        "unitTitles": [
            (1, "வரலாறு 1: முதல் உலகப்போரின் வெடிப்பும் அதன் பின்விளைவுகளும்", "History 1: Outbreak of World War I and Its Aftermath"),
            (2, "வரலாறு 2: இரு உலகப்போர்களுக்கு இடையில் உலகம்", "History 2: The World between Two World Wars"),
            (3, "வரலாறு 3: இரண்டாம் உலகப்போர்", "History 3: World War II"),
            (4, "வரலாறு 4: இரண்டாம் உலகப்போருக்குப் பிந்தைய உலகம்", "History 4: The World After World War II"),
            (5, "வரலாறு 5: 19ஆம் நூற்றாண்டில் சமூக, சமய சீர்திருத்த இயக்கங்கள்", "History 5: Social and Religious Reform Movements in the 19th Century"),
            (6, "வரலாறு 6: ஆங்கிலேய ஆட்சிக்கு எதிராக தமிழகத்தில் நிகழ்ந்த தொடக்ககால கிளர்ச்சிகள்", "History 6: Early Revolts against British Rule in Tamil Nadu"),
            (7, "வரலாறு 7: காலனியத்துக்கு எதிரான இயக்கங்களும் தேசியத்தின் தோற்றமும்", "History 7: Anti-Colonial Movements and the Birth of Nationalism"),
            (8, "வரலாறு 8: தேசியம்: காந்திய காலகட்டம்", "History 8: Nationalism: Gandhian Phase"),
            (9, "வரலாறு 9: தமிழ்நாட்டில் விடுதலைப் போராட்டம்", "History 9: Freedom Struggle in Tamil Nadu"),
            (10, "வரலாறு 10: தமிழ்நாட்டில் சமூக மாற்றங்கள்", "History 10: Social Transformation in Tamil Nadu"),
            (11, "புவியியல் 1: இந்தியா - அமைவிடம், நிலத்தோற்றம் மற்றும் வடிகாலமைப்பு", "Geography 1: India - Location, Relief and Drainage"),
            (12, "புவியியல் 2: இந்தியா - காலநிலை மற்றும் இயற்கைத் தாவரங்கள்", "Geography 2: Climate and Natural Vegetation of India"),
            (13, "புவியியல் 3: இந்தியா - வேளாண்மை", "Geography 3: India - Agriculture"),
            (14, "புவியியல் 4: இந்தியா - வளங்கள் மற்றும் தொழிலகங்கள்", "Geography 4: India - Resources and Industries"),
            (15, "புவியியல் 5: இந்தியா - மக்கள் தொகை, போக்குவரத்து, தகவல் தொடர்பு மற்றும் வணிகம்", "Geography 5: India - Population, Transport, Communication and Trade"),
            (16, "புவியியல் 6: தமிழ்நாடு - இயற்கைப் பிரிவுகள்", "Geography 6: Physical Geography of Tamil Nadu"),
            (17, "புவியியல் 7: தமிழ்நாடு - மானுடப் புவியியல்", "Geography 7: Human Geography of Tamil Nadu"),
            (18, "குடிமையியல் 1: இந்திய அரசியலமைப்பு", "Civics 1: Indian Constitution"),
            (19, "குடிமையியல் 2: மத்திய அரசு", "Civics 2: Central Government"),
            (20, "குடிமையியல் 3: மாநில அரசு", "Civics 3: State Government"),
            (21, "குடிமையியல் 4: இந்தியாவின் வெளியுறவுக் கொள்கை", "Civics 4: India's Foreign Policy"),
            (22, "குடிமையியல் 5: இந்தியாவின் சர்வதேச உறவுகள்", "Civics 5: India's International Relations"),
            (23, "பொருளியல் 1: மொத்த உள்நாட்டு உற்பத்தி மற்றும் அதன் வளர்ச்சி", "Economics 1: Gross Domestic Product and its Growth"),
            (24, "பொருளியல் 2: உலகமயமாதல் மற்றும் வர்த்தகம்", "Economics 2: Globalization and Trade"),
            (25, "பொருளியல் 3: உணவு பாதுகாப்பு மற்றும் ஊட்டச்சத்து", "Economics 3: Food Security and Nutrition"),
            (26, "பொருளியல் 4: அரசாங்கமும் வரிகளும்", "Economics 4: Government and Taxes"),
            (27, "பொருளியல் 5: தமிழ்நாட்டில் தொழில்துறை தொகுப்புகள்", "Economics 5: Industrial Clusters in Tamil Nadu"),
        ],
    },
    {
        "subject": "English",
        "medium": "english",
        "sourceDocumentId": "11111111-1111-4111-8111-111111111040",
        "textbookTitle": "TN State Board Class 10 English",
        "pdfPath": PDF_DIR / "10th_English_Text.pdf",
        "sourceTag": "local-ingest://10th_English_Text.pdf",
        "unitTitles": [
            (1, "அலகு 1: His First Flight, Life, The Tempest", "Unit 1: His First Flight, Life & The Tempest"),
            (2, "அலகு 2: The Night the Ghost Got In, The Grumble Family, Zigzag", "Unit 2: The Night the Ghost Got In, The Grumble Family & Zigzag"),
            (3, "அலகு 3: Empowered Women Navigating the World, I am Every Woman, Mulan", "Unit 3: Empowered Women Navigating the World, I am Every Woman & Mulan"),
            (4, "அலகு 4: The Attic, The Ant and the Cricket, The Aged Mother", "Unit 4: The Attic, The Ant and the Cricket & The Aged Mother"),
            (5, "அலகு 5: Tech Bloomers, The Secret of the Machines, Day in 2889", "Unit 5: Tech Bloomers, The Secret of the Machines & Day in 2889"),
            (6, "அலகு 6: The Last Lesson, No Men Are Foreign, Little Hero of Holland", "Unit 6: The Last Lesson, No Men Are Foreign & Little Hero of Holland"),
            (7, "அலகு 7: The Dying Detective, House on Elm Street, A Dilemma", "Unit 7: The Dying Detective, House on Elm Street & A Dilemma"),
        ],
    },
    {
        "subject": "Tamil",
        "medium": "tamil",
        "sourceDocumentId": "11111111-1111-4111-8111-111111111050",
        "textbookTitle": "TN State Board Class 10 Tamil",
        "pdfPath": PDF_DIR / "Class 10 Tamil Full Textbook 2025-2026 Download PDF New01.pdf",
        "sourceTag": "local-ingest://10th_Tamil_Text.pdf",
        "unitTitles": [
            (1, "இயல் 1: மொழி, மனிதம் — அன்னை மொழியே, தமிழ்ச்சொல் வளம், எழுத்து, சொல்", "Unit 1: Language & Humanity (Annai Mozhiye, Solvalam & Grammar)"),
            (2, "இயல் 2: இயற்கை, சுற்றுச்சூழல் — கேட்கிறதா என் குரல், பரிபாடல், தொகாநிலைத் தொடர்", "Unit 2: Nature & Environment (Ketkiratha En Kural, Paripadal & Grammar)"),
            (3, "இயல் 3: பண்பாடு — விருந்து போற்றுதும், காசிக்காண்டம், திருக்குறள், தொகைநிலைத் தொடர்", "Unit 3: Culture & Hospitality (Virundhu Potruthum, Thirukkural & Grammar)"),
            (4, "இயல் 4: கல்வி — மொழிபெயர்ப்புக் கல்வி, திருவிளையாடற் புராணம், இலக்கணம் பொது", "Unit 4: Education (Translation Education, Thiruvilaiyadal Puranam & Grammar)"),
            (5, "இயல் 5: கலை, அழகியல் — பன்முகக் கலைஞர், கம்பராமாயணம், அகப்பொருள், திருக்குறள்", "Unit 5: Arts & Aesthetics (Kambaramayanam, Agapporul & Thirukkural)"),
            (6, "இயல் 6: நாகரிகம், நாடு — சிற்றகல் ஒளி, சிலப்பதிகாரம், புறப்பொருள் இலக்கணம்", "Unit 6: Civilization & Nation (Silappathikaram, Muttollayiram & Purapporul)"),
            (7, "இயல் 7: அறம், சிந்தனை — சங்க இலக்கியத்தில் அறம், தேம்பாவணி, பா வகை, திருக்குறள்", "Unit 7: Ethics & Philosophy (Sangam Ethics, Thembavani, Prosody & Thirukkural)"),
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


def clean_text_artifacts(raw: str) -> str:
    text = raw.replace("\r", "\n")
    text = re.sub(r"www\.tntextbooks\.net", "", text)
    text = re.sub(r"\d{1,2}[-/]\d{1,2}[-/]\d{2,4}\s+\d{1,2}:\d{2}:\d{2}\s*(?:AM|PM)?", "", text)
    text = re.sub(r"10th_[A-Za-z0-9_ .-]+\.indd.*", "", text)
    # Collapse doubled Tamil vowel/pulli glyphs from InDesign PDF export
    text = text.replace("ாா", "ா").replace("்்", "்").replace("\ufffd", "")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def extract_unit_spans(doc: pymupdf.Document, subject: str, unit_count: int) -> list[tuple[int, int]]:
    toc = doc.get_toc()
    if subject == "Science":
        starts = [item[2] for item in toc if "Unit-" in item[1]]
        end_marker = next((item[2] for item in toc if "Practical" in item[1]), len(doc) + 1)
    elif subject == "Social Science":
        starts = [
            item[2]
            for item in toc
            if re.search(r"(History|Geography|Civics|Economics)_.*Unit", item[1], re.I)
            or re.search(r"Civics_Unit", item[1], re.I)
        ]
        end_marker = next((item[2] for item in toc if "Authors" in item[1]), len(doc) + 1)
    elif subject == "English":
        starts = [item[2] for item in toc if re.search(r"Unit_\d+", item[1])]
        end_marker = next((item[2] for item in toc if "Listening" in item[1]), len(doc) + 1)
    else:  # Tamil
        starts = [item[2] for item in toc if re.search(r"Unit \d+", item[1])]
        end_marker = len(doc) + 1

    spans: list[tuple[int, int]] = []
    for i in range(min(unit_count, len(starts))):
        p_start = starts[i]
        p_end = (starts[i + 1] - 1) if i + 1 < len(starts) else (end_marker - 1)
        spans.append((p_start, max(p_start, p_end)))
    return spans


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


def enrich_with_llm(
    api_key: str,
    openai_key: str,
    rec: dict[str, Any],
    raw_excerpt: str,
) -> dict[str, Any] | None:
    subject = rec["subjectName"]
    medium = rec["medium"]
    lang_note = (
        "Write clear Class 10 English explanation & Tamil friendly summary."
        if subject == "English"
        else "Repair any broken Tamil Unicode spelling from the PDF excerpt (such as missing pulli or kombu vowel signs) cleanly."
    )

    prompt = f"""You are a senior Tamil Nadu State Board Class 10 {subject} teacher.
Below is raw PyMuPDF text from Class 10 {subject} ({medium} medium), Unit {rec['chapterNumber']}: {rec['chapterTitleTa']} / {rec['chapterTitleEn']} (Pages {rec['pageStart']}-{rec['pageEnd']}).
{lang_note}

Return STRICT JSON:
{{
  "keywords": ["8 to 12 bilingual search keywords students might ask for this unit"],
  "chunkText": "320-450 word rich grounded summary covering all core concepts, key names, definitions, formulas/dates/poems from this unit.",
  "explanationTa": "Clear, warm Tamil teacher explanation (2-3 paragraphs) of this unit in natural spoken-style Tamil.",
  "explanationEn": "Clear, concise Class 10 English explanation of this unit.",
  "workedExampleTa": "One solved textbook Q&A or key example from this unit in Tamil.",
  "workedExampleEn": "Same key Q&A/example concisely in English.",
  "quickCheckTa": "One short practice check question in Tamil.",
  "quickCheckEn": "Same check question in English."
}}

RAW TEXTBOOK EXCERPT:
{raw_excerpt[:7200]}"""

    models = [
        "gemini-3.1-flash-lite",
        "gemini-3.1-flash-lite-preview",
        "gemini-3-flash-preview",
        "gemini-3.5-flash",
        "gemini-3.8-flash",
    ]
    for model_name in models:
        gen_cfg: dict[str, Any] = {
            "temperature": 0.2,
            "maxOutputTokens": 3072,
            "responseMimeType": "application/json",
        }
        if "3.8" in model_name or "3.5-flash" == model_name:
            gen_cfg["thinkingConfig"] = {"thinkingBudget": 0}
        payload = json.dumps(
            {
                "contents": [{"role": "user", "parts": [{"text": prompt}]}],
                "generationConfig": gen_cfg,
            }
        ).encode("utf-8")
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_name}:generateContent?key={api_key}"
        req = request.Request(url, data=payload, headers={"Content-Type": "application/json"}, method="POST")
        try:
            with request.urlopen(req, timeout=60) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            text = "".join(p.get("text", "") for p in data["candidates"][0]["content"]["parts"]).strip()
            if text:
                parsed = _parse_llm_json(text)
                if parsed is not None:
                    return parsed
        except error.HTTPError as err:
            if err.code in (429, 503):
                time.sleep(2)
                continue
            continue
        except (json.JSONDecodeError, ValueError, KeyError, IndexError, Exception):
            continue

    if openai_key:
        try:
            oa_req = request.Request(
                "https://api.openai.com/v1/chat/completions",
                data=json.dumps(
                    {
                        "model": "gpt-4o-mini",
                        "temperature": 0.2,
                        "response_format": {"type": "json_object"},
                        "messages": [{"role": "user", "content": prompt}],
                    }
                ).encode("utf-8"),
                headers={"Content-Type": "application/json", "Authorization": f"Bearer {openai_key}"},
                method="POST",
            )
            with request.urlopen(oa_req, timeout=60) as oa_resp:
                oa_data = json.loads(oa_resp.read().decode("utf-8"))
            text = oa_data["choices"][0]["message"]["content"].strip()
            if text:
                parsed = _parse_llm_json(text)
                if parsed is not None:
                    return parsed
        except (json.JSONDecodeError, ValueError, KeyError, IndexError, Exception):
            pass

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
        "classLevel": "10",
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
                "class_level": "10",
                "medium": spec["medium"],
                "subject_name": spec["subject"],
                "edition": "2026-27",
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
        st_ch, _ = supabase_rest(
            sb_url,
            sb_key,
            "curriculum_chunks?on_conflict=id",
            method="POST",
            prefer="resolution=merge-duplicates,return=minimal",
            body=chunk_rows,
        )
        if 200 <= st_ch < 300:
            new_chunk_ids = ",".join(row["id"] for row in chunk_rows)
            if new_chunk_ids:
                supabase_rest(
                    sb_url,
                    sb_key,
                    f"curriculum_chunks?source_document_id=eq.{doc_id}&id=not.in.({new_chunk_ids})",
                    method="DELETE",
                )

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
        print(f"Synced {spec['subject']}: {len(chunk_rows)} chunks (HTTP {st_ch}), {len(concept_rows)} concepts (HTTP {st_co})")


def main() -> None:
    pass_a_only = "--pass-a-only" in sys.argv
    env = load_env(ROOT_DIR / ".env.local")
    api_key = env.get("GEMINI_API_KEY", "")
    openai_key = env.get("OPENAI_API_KEY", "")

    existing_map: dict[str, dict[str, Any]] = {}
    if OUT_JSON_PATH.exists():
        try:
            prev = json.loads(OUT_JSON_PATH.read_text(encoding="utf-8"))
            for item in prev.get("concepts", []):
                key = f"{item['subjectName']}::{item['conceptSlug']}"
                existing_map[key] = item
        except Exception:
            pass

    raw_excerpts: dict[str, str] = {}
    records: list[dict[str, Any]] = []

    # PASS A: Instant clean local PyMuPDF extraction across all 4 books (64 units total)
    processed_subjects: set[str] = set()
    for spec in BOOK_SPECS:
        pdf_path = spec["pdfPath"]
        if not pdf_path.exists():
            print(f"[SKIP] Missing PDF: {pdf_path}")
            continue
        processed_subjects.add(spec["subject"])
        doc = pymupdf.open(str(pdf_path))
        spans = extract_unit_spans(doc, spec["subject"], len(spec["unitTitles"]))
        print(f"Loaded {spec['subject']} ({len(doc)} pages, {len(spans)} units)")

        for (unit_no, title_ta, title_en), (p_start, p_end) in zip(spec["unitTitles"], spans):
            slug = f"{spec['subject'].lower().replace(' ', '-')}-u{unit_no}"
            key = f"{spec['subject']}::{slug}"
            excerpt_pages = []
            for pno in range(p_start - 1, min(p_end, len(doc))):
                cleaned = clean_text_artifacts(doc[pno].get_text("text"))
                if cleaned:
                    excerpt_pages.append(cleaned)
            full_unit_text = "\n\n".join(excerpt_pages)
            raw_excerpts[key] = full_unit_text

            if key in existing_map:
                records.append(existing_map[key])
            else:
                baseline_chunk = full_unit_text[:2600]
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
                    "keywords": [
                        w
                        for w in re.split(r"[\s:,/&()-]+", f"{title_ta} {title_en} {spec['subject']}")
                        if len(w) >= 2
                    ][:12],
                    "chunkText": baseline_chunk,
                    "explanationTa": (
                        f"வகுப்பு 10 {spec['subject']} — {title_ta}.\n\n{baseline_chunk[:1200]}"
                        if spec["medium"] == "tamil"
                        else f"Class 10 English — {title_ta}.\n\n{baseline_chunk[:900]}"
                    ),
                    "explanationEn": f"Class 10 {spec['subject']} — {title_en} (Pages {p_start}-{p_end}).\n\n{baseline_chunk[:900]}",
                    "workedExampleTa": None,
                    "workedExampleEn": None,
                    "quickCheckTa": f"{title_ta} பாடத்தின் முக்கியக் கருத்தைச் சுருக்கமாகக் கூறுக.",
                    "quickCheckEn": f"Summarize the core idea from {title_en}.",
                    "pageStart": p_start,
                    "pageEnd": p_end,
                    "llmEnriched": False,
                }
                records.append(rec)

    # Preserve previously extracted/enriched records for any skipped PDFs
    for prev_item in existing_map.values():
        if prev_item.get("subjectName") not in processed_subjects:
            records.append(prev_item)

    save_bundle(records)
    print(f"Pass A complete: {len(records)} units saved -> {OUT_JSON_PATH}")

    # PASS B: Optional Gemini enrichment (saves after every unit; stops cleanly if quota exhausted)
    if not pass_a_only and (api_key or openai_key):
        pending = [r for r in records if not r.get("llmEnriched")]
        print(f"Pass B starting enrichment on {len(pending)} units (max 24 per run to respect Free Tier RPM/RPD)...")
        enriched_now = 0
        consecutive_429 = 0
        for rec in pending[:24]:
            key = f"{rec['subjectName']}::{rec['conceptSlug']}"
            out = enrich_with_llm(api_key, openai_key, rec, raw_excerpts.get(key, rec["chunkText"]))
            if not out:
                consecutive_429 += 1
                print(f"  [PAUSE] {rec['subjectName']} Unit {rec['chapterNumber']} skipped (quota/transient limit)")
                if consecutive_429 >= 3:
                    print("  Stopping Pass B cleanly on repeated quota limits (Pass A baseline preserved for all units).")
                    break
                continue
            consecutive_429 = 0
            rec["keywords"] = out.get("keywords") or rec["keywords"]
            rec["chunkText"] = out.get("chunkText") or rec["chunkText"]
            rec["explanationTa"] = out.get("explanationTa") or rec["explanationTa"]
            rec["explanationEn"] = out.get("explanationEn") or rec["explanationEn"]
            rec["workedExampleTa"] = out.get("workedExampleTa")
            rec["workedExampleEn"] = out.get("workedExampleEn")
            rec["quickCheckTa"] = out.get("quickCheckTa") or rec["quickCheckTa"]
            rec["quickCheckEn"] = out.get("quickCheckEn") or rec["quickCheckEn"]
            rec["llmEnriched"] = True
            enriched_now += 1
            save_bundle(records)
            print(f"  [OK] {rec['subjectName']} U{rec['chapterNumber']}: {rec['chapterTitleEn'][:48]}", flush=True)
            time.sleep(2.5)
        print(f"Pass B enriched {enriched_now} units this run.")

    sync_to_supabase(env, records)


if __name__ == "__main__":
    main()
