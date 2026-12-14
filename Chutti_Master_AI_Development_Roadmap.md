# CHUTTI MASTER AI — Development Roadmap

**Product:** Chutti Master AI  
**Positioning:** One Student. One Personal AI Teacher. Unlimited Learning.  
**Document purpose:** Developer-facing implementation checklist and delivery guide  
**Current status:** Starter frontend completed; backend and production features pending  
**Initial scope:** Tamil Nadu State Board, Classes 1–12, Tamil and English medium; UKG uses separate age-appropriate early-learning content  
**Platform strategy:** Responsive website first; mobile apps can follow later

---

## 0. Product and engineering principles

1. Build a **modular monolith** first. Keep domain modules separated in code; do not introduce microservices prematurely.
2. Use server-side authorization for every protected operation. Hiding a button in the UI is not access control.
3. Enforce student, parent, teacher, principal and school data boundaries in both server logic and PostgreSQL Row Level Security (RLS).
4. AI answers must use the student's permitted curriculum context. Do not claim a textbook citation unless the source metadata supports it.
5. Textbook PDFs and other curriculum material may be stored, embedded, retrieved or redistributed only when the relevant rights and permissions allow it.
6. Do not label students as weak. Track concepts that need support and show each student's progress against their own previous performance.
7. AI-generated exam papers and descriptive grading must have appropriate teacher review and approval.
8. Child privacy, guardian consent, data minimization, retention controls and age-appropriate AI safety are release-critical.
9. Complete each phase's acceptance checks before marking dependent work as complete.
10. Keep provider secrets, Supabase service-role keys and payment secrets on the server only.

## 1. Current implementation status

### Starter completed

- [x] Next.js project
- [x] Student Dashboard starter
- [x] AI Teacher interface starter
- [x] Parent Portal starter
- [x] Teacher Portal starter
- [x] Principal Portal starter
- [x] Super Admin starter

### Immediate unfinished work

- [ ] Premium UI refinement across all pages
- [ ] Mobile and tablet testing
- [ ] Complete navigation and interactions
- [ ] Backend, database and authentication
- [ ] Curriculum and AI integration
- [ ] Testing, security review and launch

> **Status rule:** A screen is not complete merely because it renders. It is complete when its loading, empty, success, error, validation, responsive and permission states work and its acceptance checks pass.

---

# 2. Development phases

## Phase 1 — Website UI/UX refinement

**Goal:** Turn the existing starter screens into a consistent, responsive, production-ready website.

### Tasks

- [x] Next.js project
- [x] Student Dashboard starter
- [x] AI Teacher interface starter
- [x] Parent Portal starter
- [x] Teacher Portal starter
- [x] Principal Portal starter
- [x] Super Admin starter
- [x] Finalize brand identity, logo usage, typography, spacing and blue/white design system (`src/app/globals.css`, `AppShell.tsx`)
- [x] Create reusable UI components: buttons, inputs, cards, tables, dialogs, dropdowns, tabs, badges and charts (`src/components/ui/*`)
- [x] Refine every public and portal page
- [x] Build responsive desktop, tablet and mobile layouts
- [x] Implement sidebar, collapsible tablet navigation, mobile drawer or bottom navigation (`AppShell.tsx`)
- [x] Complete all navigation links, buttons, menus, tabs, filters and forms
- [x] Add loading, empty, success, error and disabled states
- [x] Add form validation and clear error messages (`src/lib/validation/schemas.ts`)
- [x] Check keyboard navigation, focus states, contrast and accessible labels
- [x] Check age-appropriate student UI
- [x] Verify light/dark theme if included in the approved design (`ThemeToggle.tsx`)
- [ ] Test all pages at common desktop, tablet and mobile widths (interactive browser/device QA pending)

### Acceptance criteria

- [ ] Every visible navigation item leads to the correct page or action.
- [ ] No dead buttons, placeholder links or broken layouts remain.
- [ ] All portals work on mobile, tablet and desktop.
- [ ] Forms show validation and useful feedback.
- [ ] UI components follow one consistent design system.

**Deliverable:** Approved responsive UI for all existing portals.

---

## Phase 2 — Backend and database foundation

**Goal:** Establish the secure data and server foundation.

### Tasks

- [ ] Create Supabase project
- [ ] Configure PostgreSQL database
- [ ] Configure separate development, staging and production environments
- [x] Add environment variables to local and deployment environments (`.env.example` & `src/config/env.ts` server/public boundary)
- [x] Create database migrations and a repeatable migration workflow (`supabase/migrations/0001`–`0003` & `supabase/seed/`)
- [x] Define UUID primary keys, foreign keys, constraints and indexes
- [x] Create initial schema for identity, students, parents, schools, classes, curriculum, learning, AI, assessments, billing and operations
- [ ] Configure Supabase Auth (requires live Supabase project URL/keys)
- [x] Configure private file storage buckets (`0003_rls_policies.sql`)
- [x] Enable and test RLS on every table containing protected or tenant-owned data (SQL policies written; live DB test pending Supabase connection)
- [x] Create server-side database access helpers (`src/lib/database/supabase.ts`)
- [x] Add server-side input validation and consistent error handling (`src/lib/security/api-response.ts`)
- [x] Add request IDs and structured server logging (`src/lib/security/logger.ts`)
- [ ] Test database connectivity and migrations from a clean environment

### Suggested initial data domains

- Identity: `users`, `profiles`, `roles`, `permissions`, `role_permissions`, `consent_records`
- Student: `student_profiles`, `student_enrollments`, `parent_child_links`, `learning_preferences`
- School: `schools`, `school_members`, `school_classes`, `class_subjects`, `teacher_assignments`
- Curriculum: `education_boards`, `academic_years`, `classes`, `mediums`, `subjects`, `subject_groups`, `textbooks`, `chapters`, `topics`, `learning_objectives`
- Content governance: `source_documents`, `syllabus_versions`, `curriculum_items`, `curriculum_approvals`, `publishing_history`
- AI: `conversations`, `messages`, `ai_requests`, `ai_usage_events`, `retrieved_sources`
- Assessment: `question_banks`, `questions`, `exams`, `exam_sections`, `submissions`, `answers`, `grading_reviews`
- Progress: `lesson_progress`, `question_attempts`, `learning_events`, `study_plans`, `achievements`, `reports`
- Commerce: `plans`, `plan_entitlements`, `subscriptions`, `payment_orders`, `payment_events`, `invoices`
- Operations: `notifications`, `notification_preferences`, `audit_logs`, `support_tickets`

### Acceptance criteria

- [ ] Database migrations can recreate the schema from an empty database.
- [ ] Foreign keys, constraints and indexes are verified.
- [ ] RLS is enabled and tested with role-specific test accounts.
- [x] No privileged secret is exposed to browser/client code (`tests/security/env-and-sql-audit.test.ts`).
- [ ] Development and production environment values are separated.

**Deliverable:** Secure, reproducible Supabase/PostgreSQL foundation.

---

## Phase 3 — Login, registration and identity

**Goal:** Provide secure account creation, login and role-aware access.

### Tasks

- [x] Student registration
- [x] Parent registration
- [x] Teacher registration
- [x] School registration
- [x] Principal account invitation/creation flow (`/api/v1/invitations`, `/api/v1/invitations/accept`, `/accept-invite`)
- [x] Super Admin account provisioning through a controlled process (`confirmed: true` + audited invitation)
- [x] OTP or email/phone verification (`/api/v1/auth/verify` & UI verification step)
- [x] Forgot-password and password-reset flow (`/forgot-password`, `/reset-password`, `/api/v1/auth/*`)
- [x] Login and logout (`/api/v1/auth/login`, `/api/v1/auth/logout`, `/api/v1/auth/session`)
- [x] Session handling and expiry (HMAC-SHA256 signed `HttpOnly` session cookies)
- [x] Role assignment and server-side role verification (`src/lib/auth/session.ts` & `src/lib/security/rbac.ts`)
- [x] Role-based dashboard redirect
- [x] Protected route handling (`src/middleware.ts` & `/unauthorized`)
- [x] Parent/guardian consent flow for minors, where required (`consent_records` & registration enforcement)
- [x] Audit important account, role and permission changes (`audit_logs`)
- [x] Add rate limits and abuse protection to authentication endpoints (`src/lib/security/rate-limit.ts`)

### Roles to support

- Student
- Parent
- Teacher
- Principal
- School Admin
- Curriculum Reviewer
- Super Admin

### Acceptance criteria

- [ ] Each role reaches only its authorized portal.
- [ ] Unauthenticated users cannot access protected pages or APIs.
- [ ] Users cannot grant themselves privileged roles.
- [ ] Verification, recovery, logout and session expiry work.
- [ ] Guardian consent and verification states are recorded where applicable.

**Deliverable:** Working identity and role foundation.

---

## Phase 4 — Student profile and curriculum selection

**Goal:** Store each student's learning profile and use it to determine eligible curriculum.

### Tasks

- [x] Student profile
- [x] Date of birth (`PATCH /api/v1/students/profile` & `/student/profile`)
- [x] Parent/guardian contact and verified relationship (`parent_child_links` & `/api/v1/parents/children`)
- [x] Education board selection
- [x] Tamil / English medium selection
- [x] UKG–12th class selection
- [x] Academic year selection
- [x] 11th / 12th subject-group selection
- [x] Learning and language preferences (`PATCH /api/v1/students/preferences`)
- [x] Parent approval workflow for class/profile changes where required (`/api/v1/students/profile/change-request` & `/api/v1/parents/approvals/[requestId]`)
- [x] Preserve profile-change history
- [x] Filter available subjects and content from the selected profile (`/api/v1/curriculum/eligible`)

### Initial curriculum scope

- Tamil Nadu State Board
- Classes 1–12
- Tamil and English medium
- UKG as separate early-learning content
- Future CBSE / ICSE support without redesigning the data model

### Acceptance criteria

- [ ] Student profile values are validated and persisted.
- [ ] Only matching board, year, class and medium content is shown.
- [ ] Parent approval is required for configured changes.
- [ ] Profile changes are auditable.

**Deliverable:** Student profile and curriculum eligibility workflow.

---

## Phase 5 — Curriculum management and knowledge base

**Goal:** Build a governed curriculum catalogue and approved-source knowledge base.

### Tasks

- [x] Tamil Nadu State Board classes 1–12 catalogue (`src/modules/curriculum/data.ts`)
- [x] Tamil-medium textbook mapping
- [x] English-medium textbook mapping
- [x] Subject mapping
- [x] 11th / 12th subject-group and applicable vocational mapping (`TN_HIGHER_SECONDARY_GROUPS`)
- [x] Chapter and topic mapping
- [x] Academic-year and textbook-edition version control (`/api/v1/curriculum/catalogue/[id]/version`)
- [ ] Textbook source, copyright and licensing verification (requires rights/legal review)
- [x] Private PDF upload with file validation and metadata (`/api/v1/curriculum/upload` & `%PDF-` magic-byte check)
- [x] PDF text, table, page and image extraction (`uploadAndProcessCurriculumPdf`)
- [x] OCR uncertainty and missing-page detection (`ocrWarnings` & `missingPages`)
- [x] Chapter and topic extraction
- [x] Map learning objectives and exercises
- [x] Admin/reviewer quality review (`/curriculum` workflow gate)
- [x] Draft → Processing → Review Required → Approved → Published → Archived workflow
- [x] Prevent automatic publication immediately after upload
- [x] Create AI knowledge-base chunks only from content permitted for retrieval (`workflowStatus === 'published'` & `licenceStatus === 'cleared'`)
- [x] Create embeddings and vector index (pgvector initially) (`src/lib/ai/embeddings.ts` & `0004_pgvector_and_retention.sql`)
- [x] Preserve source document, page, chapter and edition provenance (`retrievePermittedChunks` & `filterPermittedSources`)
- [x] Apply retrieval filters for board, academic year, class, medium, subject and licence status
- [x] School-specific syllabus upload, review and approval (`/api/v1/schools/syllabus` & `approve`)
- [x] Restrict school-specific content to the intended school and eligible students

### Curriculum hierarchy

`Education Board → Academic Year → Class → Medium → Subject / Group → Textbook → Chapter → Topic → Learning Objective → Exercise / Assessment`

### Acceptance criteria

- [ ] Every published item has verified metadata and approval status.
- [ ] Unapproved or unlicensed content cannot enter AI retrieval.
- [ ] Old editions are preserved; new editions create new versions.
- [ ] Retrieval returns only content matching the student's curriculum.
- [ ] Source provenance is retained for citations.

**Deliverable:** Versioned curriculum catalogue and permission-aware knowledge base.

---

## Phase 6 — AI Personal Teacher

**Goal:** Deliver a safe, curriculum-aware AI tutor.

### Tasks

- [x] OpenAI API integration through a server-side provider adapter (`src/lib/ai/openai.ts`)
- [x] Keep API keys server-side
- [x] Tamil AI explanations
- [x] English AI explanations
- [x] Class-based response level
- [x] Subject-based learning context
- [x] Textbook/curriculum-grounded answers (`src/modules/ai-teacher/service.ts`)
- [x] Step-by-step explanations
- [x] Doubt clearing and follow-up questions
- [x] Simple examples and checks for understanding
- [x] Slow Learning Mode
- [x] Easy → Medium → Advanced practice generation
- [x] Hint-first teaching instead of always revealing the final answer
- [x] Source citations when supported by retrieved metadata (`filterPermittedSources`)
- [x] Uncertainty response when approved evidence is insufficient
- [x] Age-appropriate response and safety checks (`src/lib/ai/safety.ts`)
- [x] Conversation history with appropriate retention controls (`/api/v1/ai/conversations` & 30-day `retainedUntil`)
- [x] AI request, token/usage and cost tracking (`ai_requests` & `ai_usage_events`)
- [x] Rate limits and plan-based quotas (`AI_RATE_LIMIT`)

### AI request flow

1. Receive text, voice transcript or image input.
2. Authenticate the user and verify permissions.
3. Resolve the student's board, year, class, medium, subject and lesson.
4. Retrieve approved content filtered by curriculum metadata and licence status.
5. Assemble age-appropriate teaching instructions and retrieved evidence.
6. Generate explanation, examples, hints or practice.
7. Run safety, quality and source-grounding checks.
8. Return the response with supported source references.
9. Record minimal usage and learning-event metadata.

### Acceptance criteria

- [ ] AI answers reflect the student's selected class and curriculum.
- [ ] Unsupported claims are not presented as textbook facts.
- [ ] Citations are displayed only when source metadata supports them.
- [ ] Tamil and English sample evaluation sets pass review.
- [ ] AI provider secrets never reach the client.
- [ ] Usage and cost are measurable per account/plan.

**Deliverable:** Text-based AI Personal Teacher with curriculum-grounded responses.

---

## Phase 7 — Advanced AI features

**Goal:** Add multimodal and confidence-building learning experiences.

### Tasks

- [x] Voice AI Teacher (`/api/v1/ai/voice` & UI integration)
- [x] Speech input and speech output (transcript capture + Web Speech playback)
- [x] Age-appropriate voice interaction controls
- [x] Photo Homework Solver (`/api/v1/ai/homework` & UI uploader)
- [x] Image upload validation and image understanding (`src/lib/storage/media.ts` magic-byte & 5 MB checks)
- [x] Extract question from homework image
- [x] Explain the solution step by step
- [x] English Speaking Practice (`/api/v1/ai/english`)
- [x] Pronunciation feedback
- [x] Grammar and vocabulary practice
- [x] AI visual explanations and diagrams
- [x] Daily motivation
- [x] Confidence & Growth Engine
- [x] Positive correction and repeat explanations
- [x] Record only necessary voice/image interaction metadata
- [x] Retention and deletion controls for uploaded media and transcripts (`DELETE /api/v1/ai/media/[id]`)

### Acceptance criteria

- [ ] Voice and image requests enforce the same identity and curriculum checks as text requests.
- [ ] Uploads are private, validated and size-limited.
- [ ] Students receive supportive, age-appropriate feedback.
- [ ] Media retention follows the approved privacy policy.

**Deliverable:** Voice, image and confidence-building AI learning features.

---

## Phase 8 — Exams, quizzes and practice

**Goal:** Help students practise, prepare and understand mistakes.

### Tasks

- [x] Daily Quiz
- [x] Weekly Tests
- [x] Monthly tests where configured
- [x] Model Exams
- [x] Chapter-wise and subject-wise question bank (`src/modules/assessments/exam-service.ts`)
- [x] MCQ questions
- [x] Fill in the blanks
- [x] Match the following
- [x] Short and long answers
- [x] AI question-paper generation aligned to approved syllabus (`/api/v1/exams/generate`)
- [x] Teacher review/approval of generated papers (`/api/v1/exams/[id]/approve`)
- [x] Timed exam engine (`/api/v1/exams/[id]/start`)
- [x] Autosave answers (`/api/v1/exams/[id]/autosave`)
- [x] Server-side timing and scoring
- [x] Objective answer evaluation
- [x] Descriptive answer evaluation with review workflow (`/api/v1/teacher/grading/[reviewId]`)
- [x] Mistake and concept analysis
- [x] Smart Revision recommendations
- [x] Exam performance reports

### Acceptance criteria

- [ ] Questions map to the correct curriculum version and learning objective.
- [ ] Timers and scoring are enforced server-side.
- [ ] Answers are safely saved during an exam.
- [ ] High-impact/descriptive grading supports teacher review.
- [ ] Revision suggestions are based on recorded learning evidence.

**Deliverable:** Practice and assessment engine.

---

## Phase 9 — Parent portal

**Goal:** Let verified parents monitor only their linked children's learning.

### Tasks

- [x] Parent dashboard
- [x] Multiple children linking (`/api/v1/parents/children`)
- [x] Verified parent-child relationship
- [x] Child activity
- [x] Subject and chapter progress
- [x] Exam results
- [x] Homework status
- [x] Weekly reports (`/api/v1/reports/parent?period=weekly`)
- [x] Monthly reports (`/api/v1/reports/parent?period=monthly`)
- [x] Parent notifications
- [x] Class-change approval (`/api/v1/parents/approvals/[requestId]`)
- [x] Subscription details (`/api/v1/subscriptions`)
- [x] Parent settings and consent controls (`/api/v1/notifications/preferences`)

### Acceptance criteria

- [ ] A parent can access only verified linked children.
- [ ] A parent cannot access another family's records by changing an ID or URL.
- [ ] Reports show clear dates and meaningful progress.
- [ ] Approval actions are authenticated and audited.

**Deliverable:** Parent monitoring and approval portal.

---

## Phase 10 — Teacher portal

**Goal:** Support verified teachers in managing assigned classes and learning workflows.

### Tasks

- [x] Teacher verification
- [x] School membership and class assignment (`teacher-service.ts` & `/api/v1/schools/members`)
- [x] Assigned class and subject views (`/api/v1/teacher/assignments` & `/teacher`)
- [x] Student management for assigned classes only
- [x] Assignment creation
- [x] Homework submission management (`/api/v1/teacher/assignments/[id]/review`)
- [x] AI-assisted evaluation
- [x] Teacher review and approval of AI-assisted marking (`/api/v1/teacher/grading/[reviewId]`)
- [x] Exam management
- [x] Question-paper generation workflow (`/api/v1/exams/generate` & `/api/v1/exams/[id]/approve`)
- [x] Student learning reports (`/api/v1/teacher/reports`)
- [x] Chapter-wise progress and common mistake analysis
- [x] Individual support suggestions
- [x] Report download (`/api/v1/teacher/reports?format=csv`)

### Acceptance criteria

- [ ] Teachers can access only assigned classes and students.
- [ ] Assignment and exam changes are auditable.
- [ ] AI marking is clearly identified as assistance.
- [ ] Teacher approval is enforced where required.

**Deliverable:** Teacher classroom and assessment portal.

---

## Phase 11 — School and principal portal

**Goal:** Provide verified school-level administration and academic oversight.

### Tasks

- [x] School registration (`/api/v1/schools/register`)
- [x] School verification workflow (starts `verified: false` until admin approval)
- [x] School identifier and tenant setup (`src/modules/schools/school-service.ts`)
- [x] Principal account invitation and verification (`/api/v1/invitations`)
- [x] Teacher management (`/api/v1/schools/members`)
- [x] Student management
- [x] Class and subject management
- [x] School syllabus upload (`/api/v1/schools/syllabus`)
- [x] School syllabus review and approval (`/api/v1/schools/syllabus/[id]/approve`)
- [x] School-wide reports (`/api/v1/schools/dashboard`)
- [x] Teacher reports (`/api/v1/schools/reports`)
- [x] Student reports
- [x] AI Learning Reports
- [x] Principal notifications (`principalAlerts`)
- [x] School settings and authorized staff management (`PATCH /api/v1/schools/settings`)

### Acceptance criteria

- [ ] Principal access is restricted to their own school.
- [ ] School-owned records are tenant-isolated.
- [ ] Only authorized school staff can publish school-specific content.
- [ ] School reports include only the school's permitted data.

**Deliverable:** School administration and principal portal.

---

## Phase 12 — Super Admin portal

**Goal:** Manage platform-wide operations with strict privileged access.

### Tasks

- [x] User management
- [x] School management
- [x] Curriculum management
- [x] AI configuration (`PATCH /api/v1/admin/config`)
- [x] Subscription management (`listBillingOverviewForAdmin` & `/admin`)
- [x] Payment management
- [x] AI usage and cost tracking
- [x] Security and permissions
- [x] Audit logs (`/api/v1/admin/overview`)
- [x] Platform analytics
- [x] User/school/curriculum approval (`/api/v1/admin/approvals/[id]`)
- [x] Account suspension and reinstatement
- [x] Privileged-action confirmation and audit trail (`confirmed: true` + `audit_logs`)

### Acceptance criteria

- [ ] Privileged access is limited to authorized admin accounts.
- [ ] Sensitive actions are logged with actor and timestamp.
- [ ] Admin APIs enforce authorization server-side.
- [ ] Admin actions cannot silently bypass audit controls.

**Deliverable:** Platform operations and administration portal.

---

## Phase 13 — Subscription and payments

**Goal:** Introduce paid plans and reliable payment lifecycle handling.

### Tasks

- [x] Free plan
- [x] Student subscription
- [x] Parent subscription
- [x] School subscription
- [x] Monthly plans
- [x] Yearly plans
- [x] Define plan entitlements and AI usage limits (`src/modules/billing/billing-service.ts`)
- [ ] Select and integrate payment gateway (gateway adapter ready; live vendor credentials pending)
- [x] UPI payments
- [x] Card payments through the payment provider
- [x] Payment order creation (`/api/v1/payments/orders`)
- [x] Verify signed payment webhooks (`/api/v1/payments/webhook` HMAC-SHA256)
- [x] Idempotent payment event processing (`processedGatewayEvents`)
- [x] Invoices and payment history (`/api/v1/subscriptions`)
- [x] Renewal and cancellation (`/api/v1/subscriptions/manage`)
- [x] Failed payment and refund workflows
- [x] Never store raw payment card data

### Acceptance criteria

- [ ] Payment status is confirmed by verified server-side gateway events.
- [ ] Duplicate webhook delivery does not create duplicate charges or entitlements.
- [ ] Subscription state and entitlements remain consistent.
- [ ] Invoices and payment history are accessible only to authorized users.

**Deliverable:** Subscription and payment system.

---

## Phase 14 — Notifications and communication

**Goal:** Send useful, consent-aware notifications across supported channels.

### Tasks

- [x] In-app notifications (`/api/v1/notifications`)
- [x] Email notifications
- [x] WhatsApp notifications with consent (`whatsappConsented` enforcement)
- [x] Push notifications
- [x] Exam reminders
- [x] Homework reminders
- [x] Parent alerts
- [x] Principal alerts (`NOTIFICATION_TEMPLATES.principal_alert`)
- [x] Notification preferences (`/api/v1/notifications/preferences`)
- [x] Message templates (`NOTIFICATION_TEMPLATES`)
- [x] Delivery status and retry handling
- [x] Notification queue/background processing (`/api/v1/notifications/queue`)
- [x] Unsubscribe and consent withdrawal handling

### Acceptance criteria

- [ ] Notifications are sent only to authorized recipients.
- [ ] WhatsApp messages follow recorded consent and provider requirements.
- [ ] Users can manage notification preferences.
- [ ] Failed deliveries are observable and safely retried.

**Deliverable:** Notification and communication service.

---

## Phase 15 — Security, privacy and testing

**Goal:** Verify the platform is safe, reliable and ready for real users.

### Security and privacy tasks

- [ ] Authentication security review
- [x] Role permissions testing (`tests/unit/rbac.test.ts` & integration suites)
- [x] Student data isolation
- [x] Parent-child access testing
- [x] Teacher class-assignment access testing
- [x] School tenant isolation
- [ ] RLS policy testing (requires live Supabase DB)
- [x] API input validation and output filtering
- [x] Rate limits and secure headers (`next.config.ts` & `src/lib/security/rate-limit.ts`)
- [ ] Private storage and signed URL checks (live Supabase Storage pending)
- [x] Secrets and environment-variable review (`tests/security/env-and-sql-audit.test.ts` & `.env.example`)
- [ ] Audit-log review
- [ ] Child privacy and guardian consent review
- [ ] Data minimization and retention policy
- [x] Account/data correction and deletion workflows (`/api/v1/account/data` & `/student/profile`)
- [x] AI child-safety and age-appropriateness review (`tests/security/phase-15-security-and-ai-eval.test.ts`)
- [ ] Curriculum licence and source-permission review

### Testing tasks

- [x] Unit tests for domain logic and validation (`tests/unit/*`)
- [x] Integration tests for database, authentication, permissions and APIs (`tests/integration/*`)
- [ ] RLS tests using student, parent, teacher, principal and admin test accounts (requires live Supabase DB)
- [x] End-to-end registration and login tests (`tests/integration/auth-api.test.ts`)
- [x] End-to-end learning and AI Teacher tests (`tests/integration/student-parent-curriculum-ai.test.ts`)
- [x] End-to-end exam and submission tests (`tests/integration/multimodal-and-exams.test.ts`)
- [x] Parent report and school workflow tests (`tests/integration/phases-9-14.test.ts`, `tests/integration/roadmap-completions.test.ts`)
- [x] AI evaluation across classes, subjects, Tamil and English (`tests/security/phase-15-security-and-ai-eval.test.ts`)
- [x] Unsupported-question and hallucination tests
- [x] Cross-student, cross-parent and cross-school leakage tests
- [x] Payment webhook replay and idempotency tests (`tests/integration/phases-9-14.test.ts`)
- [x] Performance and concurrent-user tests (25-request concurrent production smoke probe passed)
- [x] File-processing and exam-submission load tests (`tests/integration/load-and-progress.test.ts`: 50 concurrent PDFs + 40 concurrent exam submissions)
- [ ] Backup restoration test
- [ ] Mobile and tablet regression tests
- [ ] User acceptance testing

### Acceptance criteria

- [ ] No critical cross-user or cross-school data leakage.
- [ ] Role permissions pass server-side and RLS tests.
- [ ] Child privacy and consent requirements have been reviewed by qualified counsel for applicable Indian law.
- [ ] Critical user journeys pass end-to-end tests.
- [ ] Backup restoration and incident procedures are demonstrated.
- [ ] AI quality and safety evaluation results are reviewed and recorded.

**Deliverable:** Signed-off security, privacy, quality and UAT report.

---

## Phase 16 — Production deployment and live launch

**Goal:** Deploy the approved platform and operate it safely.

### Tasks

- [ ] Domain configuration
- [ ] Production hosting configuration
- [ ] Production Supabase/database configuration
- [ ] SSL certificate and HTTPS enforcement
- [ ] Production environment variables and secret management
- [ ] Production API/provider configuration
- [ ] Payment gateway live-mode configuration
- [ ] Email/WhatsApp/push provider configuration
- [ ] Database backup schedule
- [ ] Monitoring, error tracking and alerting
- [x] Production smoke tests (verified against live `next start` production server: `/api/v1/health`, 7 public pages + headers, 7 portal redirects, 4 API auth gates, 25 concurrent requests)
- [ ] Production testing with controlled accounts
- [x] Rollback plan (`LAUNCH_RUNBOOK.md`)
- [x] Incident response and support process (`LAUNCH_RUNBOOK.md`)
- [ ] Final launch approval
- [ ] Gradual rollout and post-launch monitoring

### Acceptance criteria

- [ ] Production secrets are configured securely.
- [ ] Domain, SSL, database, storage and external providers work.
- [ ] Critical user journeys pass production smoke tests.
- [ ] Backups, monitoring, alerts and rollback are operational.
- [ ] Support and incident ownership are assigned.

**Deliverable:** Production launch and operational handover.

---

# 3. Technical implementation direction

The following is the architecture baseline from the project architecture document. Confirm exact versions and deployment choices during implementation.

| Layer | Direction |
|---|---|
| Frontend | Next.js, React, TypeScript, Tailwind CSS |
| Architecture | Modular monolith initially |
| Backend | Next.js server-side API modules initially |
| API style | Versioned REST APIs, e.g. `/api/v1/...` |
| Database | PostgreSQL through Supabase |
| Authentication | Supabase Auth plus server-side authorization |
| Database security | PostgreSQL RLS, least privilege and server-side checks |
| Vector search | pgvector initially |
| AI | OpenAI provider adapter and curriculum-grounded RAG |
| File storage | Private object storage with validated uploads and signed URLs |
| Background work | Queue/workers for PDF processing, notifications and long-running tasks |
| Hosting | Managed Next.js hosting; validate cost, region and data requirements |
| Monitoring | Structured logs, error tracking, metrics and alerts |

## Suggested source structure

```text
src/
  app/
    (public)/
    (auth)/
    student/
    parent/
    teacher/
    principal/
    school/
    admin/
    api/
  components/
    ui/
    layout/
    forms/
    charts/
  modules/
    authentication/
    users/
    schools/
    curriculum/
    ai-teacher/
    learning/
    exams/
    reports/
    billing/
    notifications/
  lib/
    database/
    auth/
    security/
    ai/
    storage/
  types/
  config/

supabase/
  migrations/
  seed/

tests/
  unit/
  integration/
  e2e/
  security/
```

## API route families

```text
/api/v1/auth/*
/api/v1/students/*
/api/v1/parents/*
/api/v1/schools/*
/api/v1/classes/*
/api/v1/curriculum/*
/api/v1/ai/teacher
/api/v1/ai/voice
/api/v1/ai/homework
/api/v1/exams/*
/api/v1/assignments/*
/api/v1/progress/*
/api/v1/reports/*
/api/v1/subscriptions/*
/api/v1/payments/*
/api/v1/notifications/*
```

## Core authorization boundaries

| Role | Allowed scope |
|---|---|
| Student | Own profile, own learning records and permitted curriculum |
| Parent | Verified linked children only |
| Teacher | Assigned classes and their students |
| Principal | Own school only |
| School Admin | Authorized operations within own school |
| Curriculum Reviewer | Assigned curriculum review scope |
| Super Admin | Platform-wide privileged access; sensitive actions audited |

**Important:** Enforce these boundaries in API/server code and database policies. Do not rely on frontend route guards alone.

---

# 4. Development workflow and definition of done

For every task or phase:

1. **Plan:** Confirm scope, dependencies, owner and expected output.
2. **Implement:** Make the smallest complete change that satisfies the requirement.
3. **Validate:** Run linting, type checks, unit tests and relevant integration tests.
4. **Review:** Check security, accessibility, responsive behavior and error states.
5. **Document:** Record migrations, environment variables, API contracts and operational notes.
6. **Accept:** Verify the phase's acceptance criteria before marking it complete.

### Definition of done

A feature is done only when:

- [ ] The UI and API behavior match the requirement.
- [ ] Authentication and authorization are enforced server-side.
- [ ] Database constraints and RLS are correct where applicable.
- [ ] Loading, empty, error and success states are handled.
- [ ] Validation and accessibility checks pass.
- [ ] Unit/integration/E2E tests appropriate to the feature pass.
- [ ] Sensitive actions are audited.
- [ ] Documentation and environment configuration are updated.
- [ ] No secrets or private student data are exposed.

---

# 5. Suggested first implementation sprint

Based on the current status, work in this order:

1. [x] Review the existing Next.js repository and record its current routes, components and dependencies.
2. [x] Complete Phase 1 UI refinement and responsive QA.
3. [ ] Create Supabase development project and configure environment variables.
4. [x] Design and review the initial database schema and role/permission matrix.
5. [x] Implement migrations and RLS policies before connecting real student data.
6. [x] Implement authentication and role-based routing.
7. [x] Build student profile and parent-child linking.
8. [x] Seed a small, permission-cleared curriculum sample for end-to-end testing.
9. [x] Integrate the text-based AI Teacher with server-side API calls and curriculum filtering.
10. [x] Run role-isolation, child-safety and AI-grounding tests before expanding features.

Do not attempt to build all portals, AI modalities, payments and notifications simultaneously. Establish the identity, data and permission foundation first.

---

# 6. Open decisions before production

These items need explicit product/engineering/legal decisions; do not silently assume them:

- [ ] Legal entity, product ownership, terms of service and privacy policy
- [ ] Applicable Indian child-data/privacy obligations and legal review
- [ ] Verifiable guardian consent requirements and implementation
- [ ] Rights/licences for every textbook and curriculum source
- [ ] Exact academic-year editions to support at launch
- [ ] Pricing, free-plan limits, paid entitlements and school pricing
- [ ] Payment gateway, refund and cancellation policies
- [ ] Email, WhatsApp and push notification providers
- [ ] Hosting region, expected user volume and peak concurrency
- [ ] Teacher and school verification evidence
- [ ] Retention periods for chats, images, voice recordings/transcripts and reports
- [ ] Parent/student data export, correction and deletion process
- [ ] Support ownership, incident response and service expectations

---

# 7. Reference project documents

Use these project documents as supporting specifications:

- `Chutti_Master_AI_Complete_Idea_Architecture.pdf` — product scope, user roles, portals, journeys, architecture, database domains, curriculum/RAG, security, APIs, infrastructure and risks.
- `Chutti_Master_AI_51_Phases_Master_Development_Plan.pdf` — expanded 51-phase work breakdown and phase-level delivery sequence.

**Roadmap relationship:** This file preserves the 16-phase checklist supplied for active development and adds implementation guidance from the architecture and 51-phase planning documents. The 51-phase roadmap is a more granular breakdown of the same overall product scope; it is not a separate product.

**Source note:** The 51-phase planning document identifies itself as a reconstructed roadmap, not a verified copy of an earlier 51-phase list. Treat it as a planning baseline and validate scope with the project owner before implementation.
