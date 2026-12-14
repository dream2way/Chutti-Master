# Chutti Master AI — Production Launch, Backup & Rollback Runbook

## 1. Environment Separation & Required Secrets
Configure separate projects and keys for **Development**, **Staging**, and **Production**:
- `NEXT_PUBLIC_APP_URL` — HTTPS production domain (e.g. `https://chuttimaster.in`)
- `NEXT_PUBLIC_SUPABASE_URL` & `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (server-only; never exposed to client bundles)
- `APP_SESSION_SECRET` (minimum 32-byte high-entropy secret)
- `OPENAI_API_KEY` (server-only)
- `PAYMENT_WEBHOOK_SECRET` (live gateway webhook signing secret)

## 2. Database Migration & RLS Pre-Launch Order
1. Apply SQL migrations in strict order against staging, then production:
   - `supabase/migrations/0001_initial_schema.sql`
   - `supabase/migrations/0002_domain_schema.sql`
   - `supabase/migrations/0003_rls_policies.sql`
   - `supabase/migrations/0004_pgvector_and_retention.sql`
2. Seed permission-cleared baseline data from `supabase/seed/001_tn_curriculum_seed.sql`.
3. Verify RLS policies using separate test accounts for `student`, `parent`, `teacher`, `principal`, `curriculum_reviewer`, and `super_admin`.

## 3. Pre-Launch Verification Commands
Run before every release:
```bash
npm run typecheck
npm run lint
npm test
npm run build
```
Verify live readiness endpoint (`GET /api/v1/health`) returns `status: "ok"` and all required `readiness` flags are `true`.

## 4. Backup & Restoration Procedure
1. Enable daily automated PostgreSQL backups + Point-in-Time Recovery (PITR) on Supabase.
2. Perform a staging restoration drill before live launch:
   - Restore latest snapshot to an isolated staging DB.
   - Verify row counts across `profiles`, `student_profiles`, `source_documents`, `curriculum_chunks`, `submissions`, and `audit_logs`.
   - Confirm RLS remains enabled on all protected tables (`relrowsecurity = true`).

## 5. Gradual Rollout & Monitoring
1. Release to controlled pilot cohort (1 school + test parent/student accounts).
2. Monitor structured JSON logs (`requestId`, `api.request_error`, `ai_teacher.safety_blocked`, `billing.webhook_processed`) and `/api/v1/health`.
3. Confirm zero cross-tenant errors and expected OpenAI cost metrics in Super Admin `/admin` before opening public registration.

## 6. Incident Response & Rollback Plan
1. **Severity 1 (Data/Auth/Payment issue):** Immediately promote previous immutable deployment build on hosting platform and revoke compromised keys if applicable.
2. **Database Schema Issue:** Never drop data tables; deploy forward-safe corrective migration or restore from PITR snapshot if data corruption occurred.
3. **AI Safety / Grounding Issue:** Disable live AI provider fallback or raise strict grounding gate via `PATCH /api/v1/admin/config` (logged in `audit_logs`).
4. Preserve audit logs and notify incident lead before re-enabling traffic.
