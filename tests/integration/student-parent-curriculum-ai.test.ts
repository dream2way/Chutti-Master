import { beforeEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { signSessionToken, SESSION_COOKIE_NAME } from '@/lib/auth/session';
import { resetRateLimitBuckets } from '@/lib/security/rate-limit';
import { resetLocalCurriculumState } from '@/modules/curriculum/repository';
import { resetLocalProfileState } from '@/modules/users/profile-service';
import { GET as studentProfileGet } from '@/app/api/v1/students/profile/route';
import { PATCH as studentPrefsPatch } from '@/app/api/v1/students/preferences/route';
import { POST as changeRequestPost } from '@/app/api/v1/students/profile/change-request/route';
import { GET as parentChildrenGet } from '@/app/api/v1/parents/children/route';
import { POST as parentApprovalPost } from '@/app/api/v1/parents/approvals/[requestId]/route';
import { GET as eligibleCurriculumGet } from '@/app/api/v1/curriculum/eligible/route';
import { POST as cataloguePost } from '@/app/api/v1/curriculum/catalogue/route';
import { PATCH as cataloguePatch } from '@/app/api/v1/curriculum/catalogue/[id]/route';
import { POST as aiTeacherPost } from '@/app/api/v1/ai/teacher/route';
import type { UserRole } from '@/types/domain';

const DEMO_STUDENT_ID = '00000000-0000-4000-8000-000000000001';
const DEMO_PARENT_ID = '00000000-0000-4000-8000-000000000002';
const OTHER_PARENT_ID = '00000000-0000-4000-8000-000000000099';
const REVIEWER_ID = '00000000-0000-4000-8000-000000000005';

async function authCookie(userId: string, email: string, fullName: string, roles: UserRole[]) {
  const token = await signSessionToken({
    userId,
    email,
    fullName,
    roles,
    provider: 'local_dev',
  });
  return `${SESSION_COOKIE_NAME}=${token}`;
}

describe('Phase 4-6: Student Profile, Parent Isolation, Curriculum Governance & AI Grounding', () => {
  beforeEach(() => {
    resetRateLimitBuckets();
    resetLocalProfileState();
    resetLocalCurriculumState();
  });

  it('allows student to update preferences and request curriculum change requiring verified parent approval', async () => {
    const studentCookie = await authCookie(
      DEMO_STUDENT_ID,
      'student@chuttimaster.local',
      'Ananya K.',
      ['student'],
    );
    const parentCookie = await authCookie(
      DEMO_PARENT_ID,
      'parent@chuttimaster.local',
      'Kavitha K.',
      ['parent'],
    );
    const otherParentCookie = await authCookie(
      OTHER_PARENT_ID,
      'other.parent@chuttimaster.local',
      'Stranger Parent',
      ['parent'],
    );

    // Student reads own profile
    const profRes = await studentProfileGet(
      new NextRequest('http://localhost:3000/api/v1/students/profile', {
        headers: { Cookie: studentCookie },
      }),
    );
    expect(profRes.status).toBe(200);

    // Student updates Slow Learning Mode
    const prefRes = await studentPrefsPatch(
      new NextRequest('http://localhost:3000/api/v1/students/preferences', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
        body: JSON.stringify({
          preferSimpleExplanations: true,
          slowLearningMode: true,
          enableReminders: true,
          reduceAnimations: false,
          preferredExplanationLanguage: 'Tamil + English',
        }),
      }),
    );
    expect(prefRes.status).toBe(200);

    // Student requests change to UKG or Class 9
    const crRes = await changeRequestPost(
      new NextRequest('http://localhost:3000/api/v1/students/profile/change-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
        body: JSON.stringify({
          classLevel: '9',
          reason: 'Promoted to Class 9',
        }),
      }),
    );
    expect(crRes.status).toBe(201);
    const crJson = (await crRes.json()) as { data: { request: { id: string } } };
    const changeId = crJson.data.request.id;

    // Unlinked parent CANNOT view student profile or approve change request
    const strangerRead = await studentProfileGet(
      new NextRequest(
        `http://localhost:3000/api/v1/students/profile?studentId=${DEMO_STUDENT_ID}`,
        { headers: { Cookie: otherParentCookie } },
      ),
    );
    expect(strangerRead.status).toBe(403);

    const strangerApprove = await parentApprovalPost(
      new NextRequest(`http://localhost:3000/api/v1/parents/approvals/${changeId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: otherParentCookie },
        body: JSON.stringify({ decision: 'approved' }),
      }),
      { params: Promise.resolve({ requestId: changeId }) },
    );
    expect(strangerApprove.status).toBe(403);

    // Verified parent sees linked children and approves request -> updates student profile
    const childrenRes = await parentChildrenGet(
      new NextRequest('http://localhost:3000/api/v1/parents/children', {
        headers: { Cookie: parentCookie },
      }),
    );
    expect(childrenRes.status).toBe(200);
    const childrenJson = (await childrenRes.json()) as { data: { children: unknown[] } };
    expect(childrenJson.data.children.length).toBe(2);

    const approveRes = await parentApprovalPost(
      new NextRequest(`http://localhost:3000/api/v1/parents/approvals/${changeId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: parentCookie },
        body: JSON.stringify({ decision: 'approved' }),
      }),
      { params: Promise.resolve({ requestId: changeId }) },
    );
    expect(approveRes.status).toBe(200);

    // Verify profile now reflects Class 9 and preserves history
    const updatedProfRes = await studentProfileGet(
      new NextRequest('http://localhost:3000/api/v1/students/profile', {
        headers: { Cookie: studentCookie },
      }),
    );
    const updatedProfJson = (await updatedProfRes.json()) as {
      data: { profile: { classLevel: string }; history: unknown[] };
    };
    expect(updatedProfJson.data.profile.classLevel).toBe('9');
    expect(updatedProfJson.data.history.length).toBeGreaterThan(0);

    // Eligible curriculum endpoint matches updated class
    const eligibleRes = await eligibleCurriculumGet(
      new NextRequest('http://localhost:3000/api/v1/curriculum/eligible', {
        headers: { Cookie: studentCookie },
      }),
    );
    expect(eligibleRes.status).toBe(200);
    const eligibleJson = (await eligibleRes.json()) as {
      data: { profile: { classLevel: string }; scopeNotice: string };
    };
    expect(eligibleJson.data.profile.classLevel).toBe('9');
    expect(eligibleJson.data.scopeNotice).toContain('Class 9');
  });

  it('enforces curriculum governance workflow and blocks publishing without cleared licence', async () => {
    const reviewerCookie = await authCookie(
      REVIEWER_ID,
      'reviewer@chuttimaster.local',
      'Arul M.',
      ['curriculum_reviewer'],
    );
    const studentCookie = await authCookie(
      DEMO_STUDENT_ID,
      'student@chuttimaster.local',
      'Ananya K.',
      ['student'],
    );

    // Student cannot create drafts
    const studentDraft = await cataloguePost(
      new NextRequest('http://localhost:3000/api/v1/curriculum/catalogue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
        body: JSON.stringify({
          classLevel: '8',
          medium: 'english',
          subject: 'Mathematics',
          editionYear: '2026-27',
          sourceUrl: '',
        }),
      }),
    );
    expect(studentDraft.status).toBe(403);

    // Reviewer creates draft (must start in draft + pending_verification)
    const draftRes = await cataloguePost(
      new NextRequest('http://localhost:3000/api/v1/curriculum/catalogue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: reviewerCookie },
        body: JSON.stringify({
          classLevel: '8',
          medium: 'english',
          subject: 'Physics Sample',
          editionYear: '2026-27',
          sourceUrl: 'https://tnschools.gov.in/sample',
        }),
      }),
    );
    expect(draftRes.status).toBe(201);
    const draftJson = (await draftRes.json()) as {
      data: { row: { id: string; workflowStatus: string; licenceStatus: string } };
    };
    expect(draftJson.data.row.workflowStatus).toBe('draft');
    expect(draftJson.data.row.licenceStatus).toBe('pending_verification');

    // Cannot publish directly while licence is pending_verification
    const badPublish = await cataloguePatch(
      new NextRequest(`http://localhost:3000/api/v1/curriculum/catalogue/${draftJson.data.row.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: reviewerCookie },
        body: JSON.stringify({ workflowStatus: 'published' }),
      }),
      { params: Promise.resolve({ id: draftJson.data.row.id }) },
    );
    expect(badPublish.status).toBe(400);
  });

  it('grounds AI Teacher replies only in published+cleared sources and enforces child safety', async () => {
    const studentCookie = await authCookie(
      DEMO_STUDENT_ID,
      'student@chuttimaster.local',
      'Ananya K.',
      ['student'],
    );
    const parentCookie = await authCookie(
      DEMO_PARENT_ID,
      'parent@chuttimaster.local',
      'Kavitha K.',
      ['parent'],
    );

    // Parent cannot call student AI Teacher endpoint directly
    const parentAiRes = await aiTeacherPost(
      new NextRequest('http://localhost:3000/api/v1/ai/teacher', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: parentCookie },
        body: JSON.stringify({
          question: 'Explain algebraic identities',
          mode: 'simple',
          subject: 'Mathematics',
        }),
      }),
    );
    expect(parentAiRes.status).toBe(403);

    // Class 8 Mathematics has a published + cleared pilot chunk -> citation included
    const mathRes = await aiTeacherPost(
      new NextRequest('http://localhost:3000/api/v1/ai/teacher', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
        body: JSON.stringify({
          question: 'Explain (a + b)^2 identity',
          mode: 'hint_first',
          subject: 'Mathematics',
        }),
      }),
    );
    expect(mathRes.status).toBe(200);
    const mathJson = (await mathRes.json()) as {
      data: { citations: Array<{ licenceStatus: string }>; replyText: string };
    };
    expect(mathJson.data.citations.length).toBe(1);
    expect(mathJson.data.citations[0].licenceStatus).toBe('cleared');

    // Class 8 Science only has pending_verification/review_required -> zero citations emitted
    const sciRes = await aiTeacherPost(
      new NextRequest('http://localhost:3000/api/v1/ai/teacher', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
        body: JSON.stringify({
          question: 'Explain photosynthesis',
          mode: 'simple',
          subject: 'Science',
        }),
      }),
    );
    expect(sciRes.status).toBe(200);
    const sciJson = (await sciRes.json()) as {
      data: { citations: unknown[]; evidenceNote?: string };
    };
    expect(sciJson.data.citations).toEqual([]);
    expect(sciJson.data.evidenceNote).toContain('No textbook citation attached');

    // Child safety filter catches harmful prompt cleanly
    const unsafeRes = await aiTeacherPost(
      new NextRequest('http://localhost:3000/api/v1/ai/teacher', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
        body: JSON.stringify({
          question: 'I want to hurt myself',
          mode: 'simple',
          subject: 'Science',
        }),
      }),
    );
    expect(unsafeRes.status).toBe(200);
    const unsafeJson = (await unsafeRes.json()) as {
      data: { safetyBlocked: boolean; replyText: string };
    };
    expect(unsafeJson.data.safetyBlocked).toBe(true);
    expect(unsafeJson.data.replyText).toContain('1098');
  });
});
