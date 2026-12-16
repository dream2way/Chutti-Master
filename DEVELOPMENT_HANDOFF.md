# Chutti Master AI — Development Handoff

**Saved:** Wednesday, 2026-12-16 17:52 IST  
**Conversation ID:** `1ca4c524-137a-4b74-b374-ffd0c886a203` (continued from `a51fbf36-e87b-4dec-96b5-2dcf20907103`)  
**Commits on `origin/main`:** `f75a1cb` (Class 1 Term 2), `0156545` (Classes 2–8), `fa0b4cb` (Class 10 Maths enrichment), `e3e470b` (Classes 9/11/12 Tamil), plus Classes 9–12 English-medium ingestion & Classes 1–8 EM prep (this commit)

---

## 1. Workflow Preferences Noted
- **Commit & Push on Every Update:** Stage, commit, and push to `origin/main` after every verified code update.
- **No Forced Subject Selection:** Students should not be required to manually pick a subject before asking questions or starting mixed practice quizzes.

---

## 2. Completed Curriculum Ingestion (Classes 1–12 Tamil + Classes 9–12 English + Classes 1–8 Partial English)
All `132` English-medium PDFs across Classes `1`–`12` are downloaded locally in `C:\Users\Admin\Downloads\1-12 pdf` (`70` new Classes `1`–`8` PDFs downloaded + `62` already present). Classes `9`–`12` Tamil-medium (`46` books, `549` units) AND English-medium (`49` books, `622` units) are ingested and synced to Supabase (`published` / `cleared`):

- **Class 1 (Term 1 & Term 2, 2026–27):** `42` lessons (`class1-term1-knowledge.json` [23], `class1-term2-knowledge.json` [19])
- **Class 2 (Term 1 & Term 2, 2026–27):** `31` lessons (`src/modules/curriculum/class2-knowledge.json`, `8` books)
- **Class 3 (Term 1 & Term 2, 2026–27):** `35` lessons (`src/modules/curriculum/class3-knowledge.json`, `10` books)
- **Class 4 (Terms 1–3):** `69` lessons (`src/modules/curriculum/class4-knowledge.json`, `15` books)
- **Class 5 (Terms 1–3):** `63` lessons (`src/modules/curriculum/class5-knowledge.json`, `15` books)
- **Class 6 (Terms 1–3):** `77` lessons (`src/modules/curriculum/class6-knowledge.json`, `15` books)
- **Class 7 (Terms 1–3):** `79` lessons (`src/modules/curriculum/class7-knowledge.json`, `15` books)
- **Class 8 (Full Year):** `71` lessons (`src/modules/curriculum/class8-knowledge.json`, `5` books)
- **Class 9 (Tamil + English Medium):** `142` lessons (`71` Tamil + `71` English across `8` books — 100% LLM enriched & synced in `src/modules/curriculum/class9-knowledge.json`)
- **Class 10 (Samacheer Kalvi Tamil + English):** `148` lessons (`class10-maths-ta-knowledge.json` [26], `class10-subjects-knowledge.json` [64 + 58 new EM Maths/Science/Social] — all `148` LLM enriched & synced)
- **Class 11 (Tamil + English Medium):** `512` lessons (`251` Tamil + `261` English across `42` books — 100% LLM enriched & synced in `src/modules/curriculum/class11-knowledge.json`)
- **Class 12 (Tamil + English Medium):** `459` lessons (`227` Tamil 100% LLM enriched + `232` English [`118/232` LLM enriched, `114` PyMuPDF raw text fallback due to daily Gemini quota] across `42` books — all `459` synced in `src/modules/curriculum/class12-knowledge.json`)

**Supabase Totals Verified:**
- `source_documents`: `193` rows
- `curriculum_chunks`: `2,449` rows
- `curriculum_concepts`: `1,728` rows

**App Code Wired:**
- `src/modules/curriculum/knowledge-bank.ts`: bundles Classes `1`–`12` records and chunks, and enables bilingual STEM/commerce/humanities fallback (`isBilingualStemKnowledgeSubject`).
- `src/modules/curriculum/repository.ts`: supports Classes `1`–`7`, `9`–`12` chunk retrieval/fallback.
- `src/modules/curriculum/data.ts`: marks Classes `1`–`12` as `published` / `cleared` in `TEXTBOOK_CATALOGUE_SEED` and includes all Class `11`–`12` subjects.
- `src/modules/users/profile-service.ts`: filters subject chapters by `subjectMedium` so Tamil and English editions do not double-count chapters.
- `src/app/api/v1/curriculum/concepts/route.ts` & `src/modules/assessments/class10-exams.ts`: serves concept notes & grounded daily practice quizzes across Classes `1`–`12`.
- `tests/integration/classes-2-to-8-curriculum.test.ts` & `tests/integration/classes-9-11-12-tamil-curriculum.test.ts`: integration coverage across Classes `2`–`12`.

---

## 3. Verified Baseline
- `npx tsc --noEmit`: passed (`0` errors)
- `npm run lint`: passed (`0` errors)
- `npx vitest run`: **29 test files passed, 119 tests passed**

---

## 4. Next Session Resume Plan (Tomorrow)
1. **Finish Class 12 English enrichment (114 fallback units):** Re-run `python -u scripts\ingest_english_9_12.py --classes 12 --workers 3` (caches the `118` enriched units and enriches only the `114` `llmEnriched: false` units + re-syncs Supabase).
2. **Ingest Classes 1–8 English-medium PDFs (63 books, 347 units):** Validated TOCs are already saved in `scripts/english-1-8-tocs.json` and the hybrid text/vision script is ready in `scripts/ingest_english_1_8.py`. Run `python -u scripts\ingest_english_1_8.py --classes 1 2 3 4 5 6 7 8 --workers 3` (note Class 1 Term 3 creates `src/modules/curriculum/class1-term3-knowledge.json`).
3. **Wire `class1-term3-knowledge.json`:** Import and include it inside `getAllBundledClass1Records()` in `src/modules/curriculum/knowledge-bank.ts`, update integration test assertions for Classes `1`–`8` English counts, verify `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, update `DEVELOPMENT_HANDOFF.md`, and push to `origin/main`.
4. **Classes 1–3 Term 3 Tamil-medium (optional future check):** Check whether TN SCERT `2026-27` Term 3 Tamil PDFs are released on `tntextbooks.in`.
