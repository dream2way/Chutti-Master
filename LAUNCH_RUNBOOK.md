# Chutti Master AI — Production Launch, Backup & Rollback Runbook

## 1. Environment Separation & Required Secrets
Configure separate projects and keys for **Development**, **Staging**, and **Production** (see `apphosting.yaml` and `.env.example`):
- `NEXT_PUBLIC_APP_URL` — HTTPS production domain (e.g. `https://chuttimaster.in`)
- `NEXT_PUBLIC_SUPABASE_URL` & `NEXT_PUBLIC_SUPABASE_ANON_KEY` (or `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`)
- `SUPABASE_SERVICE_ROLE_KEY` (server-only; never exposed to client bundles)
- `AUTH_SESSION_SECRET` (minimum 32-byte high-entropy secret; required when `NODE_ENV=production`)
- `GEMINI_API_KEY` (server-only; billing-enabled project recommended for production traffic) & `GEMINI_MODEL`
- `PAYMENT_WEBHOOK_SECRET` (live gateway webhook signing secret; required when `NODE_ENV=production`)
- Optional failover/voice: `OPENAI_API_KEY`, `GOOGLE_TTS_API_KEY`

> In Firebase App Hosting (`apphosting.yaml`), grant Secret Manager access for each `secret:` entry via `firebase apphosting:secrets:set <NAME>` and `firebase apphosting:secrets:grantaccess <NAME>`.

## 2. Database Migration & RLS Pre-Launch Order
1. Apply SQL migrations in strict order against staging, then production:
   - `supabase/migrations/0001_initial_schema.sql`
   - `supabase/migrations/0002_domain_schema.sql`
   - `supabase/migrations/0003_rls_policies.sql`
   - `supabase/migrations/0004_pgvector_and_retention.sql`
   - `supabase/migrations/0005_knowledge_concepts_and_audio_cache.sql`
   - `supabase/migrations/0006_security_and_rls_fixes.sql`
2. Seed permission-cleared baseline data from `supabase/seed/001_tn_curriculum_seed.sql` and provision at least one real `super_admin` user in Supabase `auth.users`, `profiles`, and `user_roles`.
3. Verify RLS policies using separate test accounts for `student`, `parent`, `teacher`, `principal`, `curriculum_reviewer`, and `super_admin`, and confirm `match_curriculum_chunks(..., filter_school_id)` (`0006`) is active.

## 3. Pre-Launch Verification Commands
Run before every release:
```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run smoke
```
Verify live readiness endpoint (`GET /api/v1/health`) returns `status: "ok"` and all required `readiness` flags (`supabaseAuth`, `supabaseAdmin`, `authSessionSecret`, `gemini`, `firebase`, `paymentWebhookSecret`) are `true`.

## 4. Backup & Restoration Procedure
1. Enable daily automated PostgreSQL backups + Point-in-Time Recovery (PITR) on Supabase.
2. Perform a staging restoration drill before live launch:
   - Restore latest snapshot to an isolated staging DB.
   - Verify row counts across `profiles`, `student_profiles`, `schools`, `school_members`, `source_documents`, `curriculum_chunks`, `curriculum_concepts`, `submissions`, and `audit_logs`.
   - Confirm RLS remains enabled on all protected tables (`relrowsecurity = true`).

## 5. Gradual Rollout & Monitoring
1. Release to controlled pilot cohort (1 verified school in `/admin` + test parent/student accounts).
2. Monitor structured JSON logs (`requestId`, `api.request_error`, `ai_teacher.safety_blocked`, `billing.webhook_processed`) and `/api/v1/health`.
3. Confirm zero cross-tenant errors and expected AI cost metrics in Super Admin `/admin` before opening public registration.

## 6. Incident Response & Rollback Plan
1. **Severity 1 (Data/Auth/Payment issue):** Immediately promote previous immutable deployment build on hosting platform and revoke compromised keys if applicable.
2. **Database Schema Issue:** Never drop data tables; deploy forward-safe corrective migration or restore from PITR snapshot if data corruption occurred.
3. **AI Safety / Grounding Issue:** Disable live AI provider fallback or raise strict grounding gate via `PATCH /api/v1/admin/config` (logged in `audit_logs`).
4. Preserve audit logs and notify incident lead before re-enabling traffic.
