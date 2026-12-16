# Chutti Master AI — Development Handoff

**Saved:** Wednesday, 2026-12-16 11:55 IST  
**Conversation ID:** `1ca4c524-137a-4b74-b374-ffd0c886a203` (continued from `a51fbf36-e87b-4dec-96b5-2dcf20907103`)  
**Commits on `origin/main`:** `f75a1cb` (Class 1 Term 2), `0156545` (Classes 2–8)

---

## 1. Workflow Preferences Noted
- **Commit & Push on Every Update:** Stage, commit, and push to `origin/main` after every verified code update.
- **No Forced Subject Selection:** Students should not be required to manually pick a subject before asking questions or starting mixed practice quizzes.

---

## 2. Completed Curriculum Ingestion (Classes 1–8 & Class 10)
All PDFs in `C:\Users\Admin\Downloads\1-12 pdf` (for Classes 1–8) are ingested, enriched into bilingual Tamil + English concepts, bundled locally, and synced to Supabase (`published` / `cleared`):

- **Class 1 (Term 1 & Term 2, 2026–27):** `42` lessons (`class1-term1-knowledge.json` [23], `class1-term2-knowledge.json` [19])
- **Class 2 (Term 1 & Term 2, 2026–27):** `31` lessons (`src/modules/curriculum/class2-knowledge.json`, `8` books)
- **Class 3 (Term 1 & Term 2, 2026–27):** `35` lessons (`src/modules/curriculum/class3-knowledge.json`, `10` books)
- **Class 4 (Terms 1–3):** `69` lessons (`src/modules/curriculum/class4-knowledge.json`, `15` books)
- **Class 5 (Terms 1–3):** `63` lessons (`src/modules/curriculum/class5-knowledge.json`, `15` books)
- **Class 6 (Terms 1–3):** `77` lessons (`src/modules/curriculum/class6-knowledge.json`, `15` books)
- **Class 7 (Terms 1–3):** `79` lessons (`src/modules/curriculum/class7-knowledge.json`, `15` books)
- **Class 8 (Full Year):** `71` lessons (`src/modules/curriculum/class8-knowledge.json`, `5` books)
- **Class 10 (Samacheer Kalvi):** `90` lessons (`class10-maths-ta-knowledge.json` [26], `class10-subjects-knowledge.json` [64])

**Supabase Totals Verified:**
- `source_documents`: `98` rows
- `curriculum_chunks`: `1,278` rows
- `curriculum_concepts`: `557` rows

**App Code Wired:**
- `src/modules/curriculum/knowledge-bank.ts`: bundles Classes `1`–`8` & `10` records and chunks.
- `src/modules/curriculum/repository.ts`: supports Classes `1`–`8` & `10` chunk retrieval/fallback.
- `src/modules/curriculum/data.ts`: marks Classes `1`–`8` & `10` as `published` / `cleared` in `TEXTBOOK_CATALOGUE_SEED`.
- `src/modules/users/profile-service.ts`: populates real subject chapters for Classes `2`–`7` from bundled knowledge banks.
- `src/app/api/v1/curriculum/concepts/route.ts` & `src/modules/assessments/class10-exams.ts`: serves concept notes & grounded daily practice quizzes for Classes `1`–`8` & `10`.
- `tests/integration/classes-2-to-8-curriculum.test.ts`: integration coverage for all 425 Classes 2–8 lessons.

---

## 3. Verified Baseline
- `npx tsc --noEmit`: passed (`0` errors)
- `npm run lint`: passed (`0` errors)
- `npx vitest run --silent`: **28 test files passed, 116 tests passed**

---

## 4. Remaining Future Scope
- **Classes 9, 11, and 12** textbooks (once PDFs are downloaded to `C:\Users\Admin\Downloads\1-12 pdf`).
- **Classes 1–3 Term 3 (2026–27)** textbooks once released by TN SCERT (`tntextbooks.in`).
- **Class 10 Maths** bilingual LLM enrichment (`class10-maths-ta-knowledge.json` currently has `26` structural records pending LLM enrichment).
