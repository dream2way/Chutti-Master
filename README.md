# Chutti Master AI

**One Student. One Personal AI Teacher. Unlimited Learning.**

A bilingual (**Tamil + English**) Tamil Nadu State Board (`TN_STATE`, Classes **UKG–12**) personal AI tutoring, assessment, and school management platform built with Next.js 15, Supabase, Firebase Analytics, and Gemini Flash.

---

## Core Architecture & Features
- **Web Stack:** Next.js 15 App Router, React 19, TypeScript, Tailwind CSS v4, Zod validation, HttpOnly HMAC-signed sessions, and role-based access control (`student`, `parent`, `teacher`, `principal`, `school_admin`, `curriculum_reviewer`, `super_admin`).
- **Database & Private Storage (Supabase):** PostgreSQL with Row Level Security (`supabase/migrations/0001`–`0005`), `pgvector` semantic retrieval, persistent conversations/messages, study plans, teacher assignments, exams/submissions/grading reviews, progress events, billing, notifications, and private `homework-uploads` Storage bucket.
- **AI Personal Teacher & Bilingual Knowledge Bank:**
  - Primary **Gemini Flash** multi-model failover + **OpenAI** secondary fallback + zero-quota local/Supabase Knowledge Bank (`chutti-knowledge-bank-v1`).
  - **90 enriched Class 10 Samacheer Kalvi units** across **Mathematics (26)**, **Science (23)**, **Social Science (27)**, **English (7)**, and **Tamil (7)**.
  - Warm **`Sulafat` Tamil teacher TTS** with persistent L1/L2 `tts_audio_cache` + browser voice fallback.
  - Strict grade-locking, safety filters, homework photo validation, and English speaking practice.
- **Practice & Timed Exams:** Grade-isolated Daily Quizzes, Weekly Tests, and Model Exams (including 7 Class 10 assessments + Knowledge Bank draft generation), server-side timers, autosave, mistake analysis, and teacher descriptive grading approval.
- **Analytics:** Firebase Web SDK & Analytics integration ([apphosting.yaml](apphosting.yaml) / [src/lib/firebase/client.ts](src/lib/firebase/client.ts)).

---

## Local Setup

1. **Requirements:** Node.js `20.9+`, npm, Python `3.11+` *(optional, for textbook ingestion scripts)*.
2. **Configure environment:**
   ```bash
   cp .env.example .env.local
   ```
   Fill in your Supabase, Firebase, Gemini/OpenAI, and session secrets in `.env.local` (never commit `.env.local`).
3. **Apply Supabase SQL migrations** (`supabase/migrations/0001` through `0005`) and optional seed (`supabase/seed/001_tn_curriculum_seed.sql`).
4. **Install & run locally:**
   ```bash
   npm install
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

---

## Demo Accounts (Local / Dev Mode)
Password for all demo accounts: `ChuttiDemo@2026`

- **Class 8 English Student:** `student@chuttimaster.local`
- **Class 10 Tamil Student:** `tamil10.student@chuttimaster.local`
- **Parent:** `parent@chuttimaster.local`
- **Teacher:** `teacher@chuttimaster.local`
- **Principal:** `principal@chuttimaster.local`
- **Curriculum Reviewer:** `reviewer@chuttimaster.local`
- **Super Admin:** `admin@chuttimaster.local`

---

## Verification & Launch Commands

```bash
npm run typecheck   # TypeScript strict check
npm run lint        # ESLint
npm test            # Vitest unit, integration & security suites
npm run build       # Production Next.js build
npm run smoke       # Production server health, headers & auth gate probe
```

See [LAUNCH_RUNBOOK.md](LAUNCH_RUNBOOK.md) for staging/production rollout, backup/PITR drills, and rollback procedures.
