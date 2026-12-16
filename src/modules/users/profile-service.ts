import { randomUUID } from 'crypto';
import type {
  ClassLevel,
  EducationBoardCode,
  Medium,
  ProfileChangeRequestRecord,
  StudentLearningPreferences,
  StudentProfileRecord,
} from '@/types/domain';
import type { SessionPayload } from '@/lib/auth/session';
import { getServerEnv, isSupabaseAdminConfigured } from '@/config/env';
import { supabaseRestFetch } from '@/lib/database/supabase';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
} from '@/lib/security/api-response';
import { logServerEvent } from '@/lib/security/logger';
import { getEligibleSubjectNamesForGrade } from '@/lib/ai/grade-scope';
import {
  CLASS_1_SUBJECT_CHAPTERS,
  CLASS_10_SUBJECT_CHAPTERS,
  CLASS_8_SUBJECTS,
  type SubjectDetail,
} from '@/modules/curriculum/data';
import { getBundledRecordsForClassLevel } from '@/modules/curriculum/knowledge-bank';

export interface ProfileHistoryEntry {
  id: string;
  studentUserId: string;
  summary: string;
  changedBy: string;
  createdAt: string;
}

export interface ParentChildView {
  studentUserId: string;
  fullName: string;
  email: string;
  classLevel: ClassLevel;
  medium: Medium;
  boardCode: EducationBoardCode;
  academicYear: string;
  weeklyProgress: number;
  upcomingExam: string;
  verified: boolean;
  pendingRequests: ProfileChangeRequestRecord[];
}

interface LocalParentLink {
  parentUserId: string;
  parentName: string;
  studentUserId: string;
  verified: boolean;
}

const localProfiles = new Map<string, StudentProfileRecord>();
const localParentLinks: LocalParentLink[] = [];
const localChangeRequests: ProfileChangeRequestRecord[] = [];
const localProfileHistory: ProfileHistoryEntry[] = [];

const DEMO_STUDENT_ID = '00000000-0000-4000-8000-000000000001';
const DEMO_PARENT_ID = '00000000-0000-4000-8000-000000000002';
const DEMO_CLASS10_TAMIL_STUDENT_ID = '00000000-0000-4000-8000-000000000010';
const DEMO_CHILD_2_ID = '00000000-0000-4000-8000-000000000012';
const DEMO_CLASS1_TAMIL_STUDENT_ID = '00000000-0000-4000-8000-000000000013';

function seedLocalProfiles(): void {
  if (localProfiles.size > 0) return;

  localProfiles.set(DEMO_STUDENT_ID, {
    userId: DEMO_STUDENT_ID,
    fullName: 'Ananya K.',
    email: 'student@chuttimaster.local',
    dateOfBirth: '2013-05-14',
    boardCode: 'TN_STATE',
    academicYear: '2026-27',
    classLevel: '8',
    medium: 'english',
    preferences: {
      preferSimpleExplanations: true,
      slowLearningMode: false,
      enableReminders: true,
      reduceAnimations: false,
      preferredExplanationLanguage: 'Tamil + English',
    },
    verifiedParentNames: ['Kavitha K.'],
  });

  localProfiles.set(DEMO_CLASS10_TAMIL_STUDENT_ID, {
    userId: DEMO_CLASS10_TAMIL_STUDENT_ID,
    fullName: 'Arjun T.',
    email: 'tamil10.student@chuttimaster.local',
    dateOfBirth: '2011-06-15',
    boardCode: 'TN_STATE',
    academicYear: '2026-27',
    classLevel: '10',
    medium: 'tamil',
    preferences: {
      preferSimpleExplanations: true,
      slowLearningMode: false,
      enableReminders: true,
      reduceAnimations: false,
      preferredExplanationLanguage: 'Tamil + English',
    },
    verifiedParentNames: [],
  });

  localProfiles.set(DEMO_CHILD_2_ID, {
    userId: DEMO_CHILD_2_ID,
    fullName: 'Kavin K.',
    email: 'kavin.student@chuttimaster.local',
    dateOfBirth: '2017-08-21',
    boardCode: 'TN_STATE',
    academicYear: '2026-27',
    classLevel: '4',
    medium: 'tamil',
    preferences: {
      preferSimpleExplanations: true,
      slowLearningMode: true,
      enableReminders: true,
      reduceAnimations: false,
      preferredExplanationLanguage: 'Tamil',
    },
    verifiedParentNames: ['Kavitha K.'],
  });

  localProfiles.set(DEMO_CLASS1_TAMIL_STUDENT_ID, {
    userId: DEMO_CLASS1_TAMIL_STUDENT_ID,
    fullName: 'Iniya M.',
    email: 'tamil1.student@chuttimaster.local',
    dateOfBirth: '2020-06-12',
    boardCode: 'TN_STATE',
    academicYear: '2026-27',
    classLevel: '1',
    medium: 'tamil',
    preferences: {
      preferSimpleExplanations: true,
      slowLearningMode: true,
      enableReminders: true,
      reduceAnimations: false,
      preferredExplanationLanguage: 'Tamil + English',
    },
    verifiedParentNames: [],
  });

  localParentLinks.push(
    {
      parentUserId: DEMO_PARENT_ID,
      parentName: 'Kavitha K.',
      studentUserId: DEMO_STUDENT_ID,
      verified: true,
    },
    {
      parentUserId: DEMO_PARENT_ID,
      parentName: 'Kavitha K.',
      studentUserId: DEMO_CHILD_2_ID,
      verified: true,
    },
  );

  localChangeRequests.push({
    id: 'req-demo-101',
    studentUserId: DEMO_STUDENT_ID,
    studentName: 'Ananya K.',
    requestedBy: DEMO_STUDENT_ID,
    requestedChanges: {
      medium: 'tamil',
    },
    reason: 'Prefer Tamil medium Science explanations alongside English terminology',
    status: 'pending',
    createdAt: new Date(Date.now() - 3600_000).toISOString(),
  });
}

function assertLocalModeAllowed(): void {
  const env = getServerEnv();
  if (env.nodeEnv === 'production') {
    throw new ServiceUnavailableError('Database service is not configured for production.');
  }
}

function isParentVerifiedForStudentLocal(parentUserId: string, studentUserId: string): boolean {
  seedLocalProfiles();
  return localParentLinks.some(
    (link) =>
      link.parentUserId === parentUserId &&
      link.studentUserId === studentUserId &&
      link.verified,
  );
}

async function getOrCreateProfileForSessionUser(session: SessionPayload): Promise<StudentProfileRecord> {
  seedLocalProfiles();
  const existing = localProfiles.get(session.userId);
  if (existing) return existing;

  const created: StudentProfileRecord = {
    userId: session.userId,
    fullName: session.fullName,
    email: session.email,
    boardCode: 'TN_STATE',
    academicYear: '2026-27',
    classLevel: '8',
    medium: 'english',
    preferences: {
      preferSimpleExplanations: true,
      slowLearningMode: false,
      enableReminders: true,
      reduceAnimations: false,
      preferredExplanationLanguage: 'Tamil + English',
    },
    verifiedParentNames: [],
  };
  localProfiles.set(session.userId, created);
  return created;
}

export interface PendingParentLink {
  parentUserId: string;
  parentName: string;
  parentEmail?: string;
}

export async function getStudentProfileForViewer(
  targetStudentId: string,
  viewer: SessionPayload,
  requestId: string,
): Promise<{
  profile: StudentProfileRecord;
  pendingRequests: ProfileChangeRequestRecord[];
  history: ProfileHistoryEntry[];
  pendingParentLinks?: PendingParentLink[];
}> {
  const isOwner = viewer.userId === targetStudentId;
  const isAdmin = viewer.roles.includes('super_admin');

  if (isSupabaseAdminConfigured()) {
    if (!isOwner && !isAdmin) {
      if (viewer.roles.includes('parent')) {
        const linkRes = await supabaseRestFetch<Array<{ id: string }>>(
          `parent_child_links?select=id&parent_user_id=eq.${encodeURIComponent(viewer.userId)}&student_user_id=eq.${encodeURIComponent(targetStudentId)}&verified=eq.true`,
          { method: 'GET', useServiceRole: true },
        );
        if (!Array.isArray(linkRes.data) || linkRes.data.length === 0) {
          throw new ForbiddenError('You can access only verified linked children.');
        }
      } else {
        throw new ForbiddenError('Access to this student profile is restricted.');
      }
    }

    const [profileRes, spRes, prefRes, reqRes, parentLinksRes] = await Promise.all([
      supabaseRestFetch<Array<{ id: string; full_name: string; email: string }>>(
        `profiles?select=id,full_name,email&id=eq.${encodeURIComponent(targetStudentId)}`,
        { method: 'GET', useServiceRole: true },
      ),
      supabaseRestFetch<
        Array<{
          user_id: string;
          date_of_birth?: string;
          board_code: EducationBoardCode;
          academic_year: string;
          class_level: ClassLevel;
          medium: Medium;
          subject_group?: string;
        }>
      >(`student_profiles?select=*&user_id=eq.${encodeURIComponent(targetStudentId)}`, {
        method: 'GET',
        useServiceRole: true,
      }),
      supabaseRestFetch<
        Array<{
          prefer_simple_explanations: boolean;
          slow_learning_mode: boolean;
          enable_reminders: boolean;
          reduce_animations: boolean;
          preferred_explanation_language: 'Tamil + English' | 'Tamil' | 'English';
        }>
      >(`learning_preferences?select=*&student_user_id=eq.${encodeURIComponent(targetStudentId)}`, {
        method: 'GET',
        useServiceRole: true,
      }),
      supabaseRestFetch<
        Array<{
          id: string;
          student_user_id: string;
          requested_by: string;
          requested_changes: ProfileChangeRequestRecord['requestedChanges'];
          status: ProfileChangeRequestRecord['status'];
          reviewed_by?: string;
          reviewed_at?: string;
          created_at: string;
        }>
      >(
        `student_profile_change_requests?select=*&student_user_id=eq.${encodeURIComponent(targetStudentId)}&order=created_at.desc`,
        { method: 'GET', useServiceRole: true },
      ),
      supabaseRestFetch<Array<{ parent_user_id: string; verified: boolean }>>(
        `parent_child_links?select=parent_user_id,verified&student_user_id=eq.${encodeURIComponent(targetStudentId)}`,
        { method: 'GET', useServiceRole: true },
      ),
    ]);

    if (profileRes.status === 400) {
      throw new BadRequestError('Invalid student identifier.');
    }

    const baseUser = profileRes.data?.[0];
    const sp = spRes.data?.[0];
    const pref = prefRes.data?.[0];
    if (!baseUser && !sp && !isOwner) {
      throw new NotFoundError('Student profile not found.');
    }
    if (!sp && getServerEnv().nodeEnv !== 'production') {
      seedLocalProfiles();
      const localSeed = localProfiles.get(targetStudentId);
      if (localSeed) {
        return {
          profile: { ...localSeed },
          pendingRequests: [],
          history: [],
        };
      }
    }
    const fullName = baseUser?.full_name ?? viewer.fullName;

    const rawParentLinks = Array.isArray(parentLinksRes.data)
      ? parentLinksRes.data.filter((l) => typeof l.parent_user_id === 'string' && l.parent_user_id)
      : [];
    const parentIds = Array.from(new Set(rawParentLinks.map((l) => l.parent_user_id)));
    const parentNameMap = new Map<string, { fullName: string; email?: string }>();
    if (parentIds.length > 0) {
      const parentProfilesRes = await supabaseRestFetch<
        Array<{ id: string; full_name: string; email?: string }>
      >(
        `profiles?select=id,full_name,email&id=in.(${parentIds.map((id) => encodeURIComponent(id)).join(',')})`,
        { method: 'GET', useServiceRole: true },
      );
      for (const pp of parentProfilesRes.data ?? []) {
        parentNameMap.set(pp.id, { fullName: pp.full_name, email: pp.email });
      }
    }
    const verifiedParentNames = rawParentLinks
      .filter((l) => l.verified)
      .map((l) => parentNameMap.get(l.parent_user_id)?.fullName ?? 'Verified Guardian');
    const pendingParentLinks: PendingParentLink[] = rawParentLinks
      .filter((l) => !l.verified)
      .map((l) => ({
        parentUserId: l.parent_user_id,
        parentName: parentNameMap.get(l.parent_user_id)?.fullName ?? 'Parent / Guardian',
        parentEmail: parentNameMap.get(l.parent_user_id)?.email,
      }));

    const profile: StudentProfileRecord = {
      userId: targetStudentId,
      fullName,
      email: baseUser?.email ?? viewer.email,
      dateOfBirth: sp?.date_of_birth,
      boardCode: sp?.board_code ?? 'TN_STATE',
      academicYear: sp?.academic_year ?? '2026-27',
      classLevel: sp?.class_level ?? '8',
      medium: sp?.medium ?? 'english',
      subjectGroup: sp?.subject_group,
      preferences: {
        preferSimpleExplanations: pref?.prefer_simple_explanations ?? true,
        slowLearningMode: pref?.slow_learning_mode ?? false,
        enableReminders: pref?.enable_reminders ?? true,
        reduceAnimations: pref?.reduce_animations ?? false,
        preferredExplanationLanguage: pref?.preferred_explanation_language ?? 'Tamil + English',
      },
      verifiedParentNames,
    };

    const requests: ProfileChangeRequestRecord[] = (reqRes.data ?? []).map((r) => {
      const rawChanges = (r.requested_changes ?? {}) as ProfileChangeRequestRecord['requestedChanges'] & {
        reason?: string;
      };
      const { reason, ...cleanChanges } = rawChanges;
      return {
        id: r.id,
        studentUserId: r.student_user_id,
        studentName: fullName,
        requestedBy: r.requested_by,
        requestedChanges: cleanChanges,
        reason: typeof reason === 'string' ? reason : undefined,
        status: r.status,
        reviewedBy: r.reviewed_by,
        reviewedAt: r.reviewed_at,
        createdAt: r.created_at,
      };
    });

    const history: ProfileHistoryEntry[] = requests
      .filter((r) => r.status !== 'pending')
      .map((r) => ({
        id: r.id,
        studentUserId: r.studentUserId,
        summary: `${r.status === 'approved' ? 'Approved' : 'Rejected'} change: ${Object.entries(
          r.requestedChanges,
        )
          .map(([k, v]) => `${k}=${String(v)}`)
          .join(', ') || 'curriculum update'}`,
        changedBy: r.reviewedBy ? 'Parent / Guardian' : 'System',
        createdAt: r.reviewedAt ?? r.createdAt,
      }));

    return {
      profile,
      pendingRequests: requests.filter((r) => r.status === 'pending'),
      history,
      pendingParentLinks,
    };
  }

  assertLocalModeAllowed();
  seedLocalProfiles();

  if (!isOwner && !isAdmin) {
    if (!viewer.roles.includes('parent') || !isParentVerifiedForStudentLocal(viewer.userId, targetStudentId)) {
      throw new ForbiddenError('You can access only your own profile or verified linked children.');
    }
  }

  const profile =
    targetStudentId === viewer.userId
      ? await getOrCreateProfileForSessionUser(viewer)
      : localProfiles.get(targetStudentId);

  if (!profile) {
    throw new NotFoundError('Student profile not found.');
  }

  logServerEvent('info', 'student_profile.read', { requestId, targetStudentId });

  return {
    profile,
    pendingRequests: localChangeRequests.filter(
      (r) => r.studentUserId === targetStudentId && r.status === 'pending',
    ),
    history: localProfileHistory.filter((h) => h.studentUserId === targetStudentId),
    pendingParentLinks: localParentLinks
      .filter((l) => l.studentUserId === targetStudentId && !l.verified)
      .map((l) => ({
        parentUserId: l.parentUserId,
        parentName: l.parentName,
      })),
  };
}

export async function updateStudentPreferences(
  studentUserId: string,
  preferences: StudentLearningPreferences,
  viewer: SessionPayload,
  requestId: string,
): Promise<StudentLearningPreferences> {
  if (viewer.userId !== studentUserId) {
    throw new ForbiddenError('Only the student can update their learning preferences.');
  }

  if (isSupabaseAdminConfigured()) {
    const prefRes = await supabaseRestFetch('learning_preferences?on_conflict=student_user_id', {
      method: 'POST',
      useServiceRole: true,
      prefer: 'resolution=merge-duplicates',
      body: {
        student_user_id: studentUserId,
        prefer_simple_explanations: preferences.preferSimpleExplanations,
        slow_learning_mode: preferences.slowLearningMode,
        enable_reminders: preferences.enableReminders,
        reduce_animations: preferences.reduceAnimations,
        preferred_explanation_language: preferences.preferredExplanationLanguage,
      },
    });
    if (prefRes.status >= 400) {
      throw new ServiceUnavailableError('Unable to save learning preferences.');
    }
    await supabaseRestFetch('audit_logs', {
      method: 'POST',
      useServiceRole: true,
      body: {
        actor_user_id: studentUserId,
        action: 'student.preferences.updated',
        resource_type: 'learning_preferences',
        resource_id: studentUserId,
        metadata: preferences,
      },
    }).catch(() => undefined);
    return preferences;
  }

  assertLocalModeAllowed();
  const profile = await getOrCreateProfileForSessionUser(viewer);
  profile.preferences = { ...preferences };
  logServerEvent('info', 'student.preferences.updated', { requestId, studentUserId });
  return profile.preferences;
}

export async function submitProfileChangeRequest(
  viewer: SessionPayload,
  input: {
    boardCode?: EducationBoardCode;
    academicYear?: string;
    classLevel?: ClassLevel;
    medium?: Medium;
    subjectGroup?: string;
    reason: string;
  },
  requestId: string,
): Promise<ProfileChangeRequestRecord> {
  if (!viewer.roles.includes('student')) {
    throw new ForbiddenError('Only students can submit curriculum profile change requests.');
  }

  const targetClass = input.classLevel;
  if (input.subjectGroup && targetClass && targetClass !== '11' && targetClass !== '12') {
    throw new BadRequestError('Subject groups apply only to Classes 11 and 12.');
  }

  const requestedChanges = {
    ...(input.boardCode ? { boardCode: input.boardCode } : {}),
    ...(input.academicYear ? { academicYear: input.academicYear } : {}),
    ...(input.classLevel ? { classLevel: input.classLevel } : {}),
    ...(input.medium ? { medium: input.medium } : {}),
    ...(input.subjectGroup ? { subjectGroup: input.subjectGroup } : {}),
  };

  if (isSupabaseAdminConfigured()) {
    if (input.subjectGroup && !input.classLevel) {
      const currentProfileRes = await supabaseRestFetch<Array<{ class_level: ClassLevel }>>(
        `student_profiles?select=class_level&user_id=eq.${encodeURIComponent(viewer.userId)}&limit=1`,
        { method: 'GET', useServiceRole: true },
      );
      const currentClass = currentProfileRes.data?.[0]?.class_level ?? '8';
      if (currentClass !== '11' && currentClass !== '12') {
        throw new BadRequestError('Subject groups apply only to Classes 11 and 12.');
      }
    }

    const id = randomUUID();
    const insertReqRes = await supabaseRestFetch('student_profile_change_requests', {
      method: 'POST',
      useServiceRole: true,
      body: {
        id,
        student_user_id: viewer.userId,
        requested_by: viewer.userId,
        requested_changes: { ...requestedChanges, reason: input.reason },
        status: 'pending',
      },
    });
    if (insertReqRes.status >= 400) {
      throw new ServiceUnavailableError('Unable to submit profile change request.');
    }
    await supabaseRestFetch('audit_logs', {
      method: 'POST',
      useServiceRole: true,
      body: {
        actor_user_id: viewer.userId,
        action: 'student.profile_change.requested',
        resource_type: 'student_profile_change_requests',
        resource_id: id,
        metadata: requestedChanges,
      },
    }).catch(() => undefined);

    return {
      id,
      studentUserId: viewer.userId,
      studentName: viewer.fullName,
      requestedBy: viewer.userId,
      requestedChanges,
      reason: input.reason,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
  }

  assertLocalModeAllowed();
  const profile = await getOrCreateProfileForSessionUser(viewer);
  if (input.subjectGroup && !input.classLevel && profile.classLevel !== '11' && profile.classLevel !== '12') {
    throw new BadRequestError('Subject groups apply only to Classes 11 and 12.');
  }

  const record: ProfileChangeRequestRecord = {
    id: `req-${randomUUID().slice(0, 8)}`,
    studentUserId: viewer.userId,
    studentName: profile.fullName,
    requestedBy: viewer.userId,
    requestedChanges,
    reason: input.reason,
    status: 'pending',
    createdAt: new Date().toISOString(),
  };
  localChangeRequests.unshift(record);
  logServerEvent('info', 'student.profile_change.requested', {
    requestId,
    studentUserId: viewer.userId,
    changeRequestId: record.id,
  });
  return record;
}

export async function getParentChildrenDashboard(
  parentSession: SessionPayload,
  requestId: string,
): Promise<ParentChildView[]> {
  if (!parentSession.roles.includes('parent')) {
    throw new ForbiddenError('Parent role is required to view linked children.');
  }

  if (isSupabaseAdminConfigured()) {
    const linksRes = await supabaseRestFetch<
      Array<{ student_user_id: string; verified: boolean }>
    >(
      `parent_child_links?select=student_user_id,verified&parent_user_id=eq.${encodeURIComponent(parentSession.userId)}&verified=eq.true`,
      { method: 'GET', useServiceRole: true },
    );

    const children: ParentChildView[] = [];
    for (const link of linksRes.data ?? []) {
      const { profile, pendingRequests } = await getStudentProfileForViewer(
        link.student_user_id,
        parentSession,
        requestId,
      );
      children.push({
        studentUserId: profile.userId,
        fullName: profile.fullName,
        email: profile.email,
        classLevel: profile.classLevel,
        medium: profile.medium,
        boardCode: profile.boardCode,
        academicYear: profile.academicYear,
        weeklyProgress: 75,
        upcomingExam: 'Scheduled weekly check',
        verified: link.verified,
        pendingRequests,
      });
    }
    return children;
  }

  assertLocalModeAllowed();
  seedLocalProfiles();

  const verifiedLinks = localParentLinks.filter(
    (l) => l.parentUserId === parentSession.userId && l.verified,
  );

  return verifiedLinks
    .map((link) => {
      const profile = localProfiles.get(link.studentUserId);
      if (!profile) return null;
      const pendingRequests = localChangeRequests.filter(
        (r) => r.studentUserId === profile.userId && r.status === 'pending',
      );
      return {
        studentUserId: profile.userId,
        fullName: profile.fullName,
        email: profile.email,
        classLevel: profile.classLevel,
        medium: profile.medium,
        boardCode: profile.boardCode,
        academicYear: profile.academicYear,
        weeklyProgress: profile.userId === DEMO_CHILD_2_ID ? 84 : 78,
        upcomingExam:
          profile.userId === DEMO_CHILD_2_ID
            ? 'Mathematics · Next Monday'
            : 'Science · Friday 10:00 AM',
        verified: true,
        pendingRequests,
      };
    })
    .filter((item): item is ParentChildView => item !== null);
}

export async function linkChildForParent(
  parentSession: SessionPayload,
  studentEmail: string,
  requestId: string,
): Promise<{ linked: boolean; studentName: string; verified: boolean }> {
  if (!parentSession.roles.includes('parent')) {
    throw new ForbiddenError('Parent role is required to link a child account.');
  }

  const normalized = studentEmail.trim().toLowerCase();

  if (isSupabaseAdminConfigured()) {
    const profileRes = await supabaseRestFetch<Array<{ id: string; full_name: string }>>(
      `profiles?select=id,full_name&email=eq.${encodeURIComponent(normalized)}`,
      { method: 'GET', useServiceRole: true },
    );
    const student = profileRes.data?.[0];
    if (!student) {
      throw new NotFoundError('No student account found with that email address.');
    }

    const roleRes = await supabaseRestFetch<Array<{ role: string }>>(
      `user_roles?select=role&user_id=eq.${encodeURIComponent(student.id)}&role=eq.student&limit=1`,
      { method: 'GET', useServiceRole: true },
    );
    if (!Array.isArray(roleRes.data) || roleRes.data.length === 0) {
      throw new BadRequestError('Target account is not registered as a student.');
    }

    const linkInsertRes = await supabaseRestFetch('parent_child_links?on_conflict=parent_user_id,student_user_id', {
      method: 'POST',
      useServiceRole: true,
      prefer: 'resolution=ignore-duplicates',
      body: {
        parent_user_id: parentSession.userId,
        student_user_id: student.id,
        verified: false,
      },
    });
    if (linkInsertRes.status >= 400) {
      throw new ServiceUnavailableError('Unable to create parent-child link request.');
    }
    return { linked: true, studentName: student.full_name, verified: false };
  }

  assertLocalModeAllowed();
  seedLocalProfiles();

  const target = Array.from(localProfiles.values()).find((p) => p.email === normalized);
  if (!target) {
    throw new NotFoundError('No student account found with that email address.');
  }

  const existing = localParentLinks.find(
    (l) => l.parentUserId === parentSession.userId && l.studentUserId === target.userId,
  );
  if (!existing) {
    localParentLinks.push({
      parentUserId: parentSession.userId,
      parentName: parentSession.fullName,
      studentUserId: target.userId,
      verified: false,
    });
  }

  logServerEvent('info', 'parent.child_link_requested', {
    requestId,
    parentUserId: parentSession.userId,
    studentUserId: target.userId,
  });

  return { linked: true, studentName: target.fullName, verified: existing?.verified ?? false };
}

export async function verifyLinkedParentForStudent(
  actor: SessionPayload,
  input: { parentUserId: string; studentUserId?: string },
  requestId: string,
): Promise<{ verified: boolean; parentUserId: string; studentUserId: string }> {
  const isAdmin = actor.roles.includes('super_admin');
  const studentUserId = input.studentUserId ?? actor.userId;
  if (!isAdmin && (!actor.roles.includes('student') || actor.userId !== studentUserId)) {
    throw new ForbiddenError('Only the student or a Super Admin can verify a guardian link.');
  }

  if (isSupabaseAdminConfigured()) {
    const patchRes = await supabaseRestFetch<Array<{ id: string }>>(
      `parent_child_links?parent_user_id=eq.${encodeURIComponent(input.parentUserId)}&student_user_id=eq.${encodeURIComponent(studentUserId)}`,
      {
        method: 'PATCH',
        useServiceRole: true,
        prefer: 'return=representation',
        body: { verified: true },
      },
    );
    if (patchRes.status >= 400) {
      throw new ServiceUnavailableError('Unable to verify guardian link.');
    }
    if (!Array.isArray(patchRes.data) || patchRes.data.length === 0) {
      throw new NotFoundError('Pending guardian link not found.');
    }
    return { verified: true, parentUserId: input.parentUserId, studentUserId };
  }

  assertLocalModeAllowed();
  seedLocalProfiles();
  const link = localParentLinks.find(
    (l) => l.parentUserId === input.parentUserId && l.studentUserId === studentUserId,
  );
  if (!link) {
    throw new NotFoundError('Pending guardian link not found.');
  }
  link.verified = true;
  const studentProfile = localProfiles.get(studentUserId);
  if (studentProfile && !studentProfile.verifiedParentNames.includes(link.parentName)) {
    studentProfile.verifiedParentNames.push(link.parentName);
  }
  logServerEvent('info', 'parent.child_verified', {
    requestId,
    parentUserId: input.parentUserId,
    studentUserId,
  });
  return { verified: true, parentUserId: input.parentUserId, studentUserId };
}

export async function reviewProfileChangeRequest(
  parentSession: SessionPayload,
  changeRequestId: string,
  decision: 'approved' | 'rejected',
  requestId: string,
): Promise<ProfileChangeRequestRecord> {
  if (!parentSession.roles.includes('parent')) {
    throw new ForbiddenError('Only a verified parent/guardian can review this request.');
  }

  if (isSupabaseAdminConfigured()) {
    const reqRes = await supabaseRestFetch<
      Array<{
        id: string;
        student_user_id: string;
        requested_by: string;
        requested_changes: ProfileChangeRequestRecord['requestedChanges'];
        status: string;
        created_at: string;
      }>
    >(`student_profile_change_requests?select=*&id=eq.${encodeURIComponent(changeRequestId)}`, {
      method: 'GET',
      useServiceRole: true,
    });

    const record = reqRes.data?.[0];
    if (!record) throw new NotFoundError('Profile change request not found.');

    const linkRes = await supabaseRestFetch<Array<{ id: string }>>(
      `parent_child_links?select=id&parent_user_id=eq.${encodeURIComponent(parentSession.userId)}&student_user_id=eq.${encodeURIComponent(record.student_user_id)}&verified=eq.true`,
      { method: 'GET', useServiceRole: true },
    );
    if (!Array.isArray(linkRes.data) || linkRes.data.length === 0) {
      throw new ForbiddenError('You are not a verified parent for this student.');
    }

    if (record.status !== 'pending') {
      throw new BadRequestError('This request has already been reviewed.');
    }

    const now = new Date().toISOString();
    const patchRes = await supabaseRestFetch<Array<{ id: string }>>(
      `student_profile_change_requests?id=eq.${encodeURIComponent(changeRequestId)}&status=eq.pending`,
      {
        method: 'PATCH',
        useServiceRole: true,
        prefer: 'return=representation',
        body: {
          status: decision,
          reviewed_by: parentSession.userId,
          reviewed_at: now,
        },
      },
    );
    if (patchRes.status >= 400) {
      throw new ServiceUnavailableError('Unable to update profile change request.');
    }
    if (!Array.isArray(patchRes.data) || patchRes.data.length === 0) {
      throw new BadRequestError('This request has already been reviewed.');
    }

    const rawChanges = (record.requested_changes ?? {}) as ProfileChangeRequestRecord['requestedChanges'] & {
      reason?: string;
    };
    const { reason, ...cleanChanges } = rawChanges;

    if (decision === 'approved') {
      const existingSpRes = await supabaseRestFetch<
        Array<{ board_code: EducationBoardCode; academic_year: string; class_level: ClassLevel; medium: Medium }>
      >(
        `student_profiles?select=board_code,academic_year,class_level,medium&user_id=eq.${encodeURIComponent(record.student_user_id)}&limit=1`,
        { method: 'GET', useServiceRole: true },
      );
      const existingSp = existingSpRes.data?.[0];
      const nextClassLevel = cleanChanges.classLevel ?? existingSp?.class_level ?? '8';
      const isHigherSecondary = nextClassLevel === '11' || nextClassLevel === '12';
      const updates: Record<string, unknown> = {
        user_id: record.student_user_id,
        board_code: cleanChanges.boardCode ?? existingSp?.board_code ?? 'TN_STATE',
        academic_year: cleanChanges.academicYear ?? existingSp?.academic_year ?? '2026-27',
        class_level: nextClassLevel,
        medium: cleanChanges.medium ?? existingSp?.medium ?? 'english',
        subject_group: isHigherSecondary ? (cleanChanges.subjectGroup ?? null) : null,
      };

      const upsertRes = await supabaseRestFetch('student_profiles?on_conflict=user_id', {
        method: 'POST',
        useServiceRole: true,
        prefer: 'resolution=merge-duplicates',
        body: updates,
      });
      if (upsertRes.status >= 400) {
        throw new ServiceUnavailableError('Unable to apply approved student profile changes.');
      }
    }

    await supabaseRestFetch('audit_logs', {
      method: 'POST',
      useServiceRole: true,
      body: {
        actor_user_id: parentSession.userId,
        action: `parent.profile_change.${decision}`,
        resource_type: 'student_profile_change_requests',
        resource_id: changeRequestId,
        metadata: { studentUserId: record.student_user_id, changes: cleanChanges },
      },
    }).catch(() => undefined);

    const studentProfRes = await supabaseRestFetch<Array<{ full_name: string }>>(
      `profiles?select=full_name&id=eq.${encodeURIComponent(record.student_user_id)}&limit=1`,
      { method: 'GET', useServiceRole: true },
    );

    return {
      id: record.id,
      studentUserId: record.student_user_id,
      studentName: studentProfRes.data?.[0]?.full_name ?? 'Student',
      requestedBy: record.requested_by,
      requestedChanges: cleanChanges,
      reason: typeof reason === 'string' ? reason : undefined,
      status: decision,
      reviewedBy: parentSession.userId,
      reviewedAt: now,
      createdAt: record.created_at,
    };
  }

  assertLocalModeAllowed();
  seedLocalProfiles();

  const record = localChangeRequests.find((r) => r.id === changeRequestId);
  if (!record) {
    throw new NotFoundError('Profile change request not found.');
  }

  if (!isParentVerifiedForStudentLocal(parentSession.userId, record.studentUserId)) {
    throw new ForbiddenError('You can approve requests only for your verified linked children.');
  }

  if (record.status !== 'pending') {
    throw new BadRequestError('This request has already been reviewed.');
  }

  record.status = decision;
  record.reviewedBy = parentSession.userId;
  record.reviewedAt = new Date().toISOString();

  if (decision === 'approved') {
    const profile = localProfiles.get(record.studentUserId);
    if (profile) {
      if (record.requestedChanges.boardCode) profile.boardCode = record.requestedChanges.boardCode;
      if (record.requestedChanges.academicYear) profile.academicYear = record.requestedChanges.academicYear;
      if (record.requestedChanges.classLevel) profile.classLevel = record.requestedChanges.classLevel;
      if (record.requestedChanges.medium) profile.medium = record.requestedChanges.medium;
      if (record.requestedChanges.subjectGroup) profile.subjectGroup = record.requestedChanges.subjectGroup;
    }

    localProfileHistory.unshift({
      id: `hist-${randomUUID().slice(0, 8)}`,
      studentUserId: record.studentUserId,
      summary: `Approved change: ${JSON.stringify(record.requestedChanges)}`,
      changedBy: parentSession.fullName,
      createdAt: new Date().toISOString(),
    });
  }

  logServerEvent('info', `parent.profile_change.${decision}`, {
    requestId,
    parentUserId: parentSession.userId,
    studentUserId: record.studentUserId,
    changeRequestId,
  });

  return record;
}

export function getEligibleSubjectsForProfile(profile: StudentProfileRecord): {
  scopeNotice: string;
  subjects: SubjectDetail[];
} {
  if (profile.classLevel === 'UKG') {
    return {
      scopeNotice:
        'Early-learning content module for UKG (phonics, Tamil letters, counting & picture stories).',
      subjects: [
        {
          id: 'ukg-tamil',
          name: 'Tamil Early Letters & Rhymes',
          icon: '🔤',
          chaptersTotal: 4,
          chaptersCompleted: 2,
          progressPercent: 50,
          medium: 'tamil',
          chapters: [
            { id: 'ukg-t1', number: 1, title: 'உயிர் எழுத்துகள் (Vowels)', topics: ['அ ஆ இ ஈ', 'Picture matching'], completed: true },
          ],
        },
        {
          id: 'ukg-english',
          name: 'English Phonics & Stories',
          icon: '📚',
          chaptersTotal: 4,
          chaptersCompleted: 3,
          progressPercent: 75,
          medium: 'english',
          chapters: [
            { id: 'ukg-e1', number: 1, title: 'Letter Sounds A–Z', topics: ['Phonics songs', 'Everyday words'], completed: true },
          ],
        },
        {
          id: 'ukg-math',
          name: 'Early Numbers & Shapes',
          icon: '🔢',
          chaptersTotal: 3,
          chaptersCompleted: 1,
          progressPercent: 33,
          medium: profile.medium,
          chapters: [
            { id: 'ukg-m1', number: 1, title: 'Counting 1–20 & Shapes', topics: ['Circle, square, triangle', 'Counting objects'], completed: true },
          ],
        },
        {
          id: 'ukg-env',
          name: 'Environmental Awareness',
          icon: '🌿',
          chaptersTotal: 3,
          chaptersCompleted: 0,
          progressPercent: 0,
          medium: profile.medium,
          chapters: [
            { id: 'ukg-ev1', number: 1, title: 'Animals, Plants & Everyday Surroundings', topics: ['Home, nature & good habits'], completed: false },
          ],
        },
      ],
    };
  }

  const subjectNames = getEligibleSubjectNamesForGrade(
    profile.classLevel,
    profile.subjectGroup,
  );

  const SUBJECT_ICONS: Record<string, string> = {
    Mathematics: '📐',
    Science: '🔬',
    'Environmental Studies': '🌿',
    Tamil: '📖',
    English: '🔤',
    'Social Science': '🌍',
    'Computer Science': '💻',
    Physics: '⚛️',
    Chemistry: '🧪',
    Biology: '🧬',
    Accountancy: '📊',
    Commerce: '💼',
    Economics: '📈',
    'Computer Applications': '🖥️',
  };

  const bundledForClass = getBundledRecordsForClassLevel(profile.classLevel);

  const eligible: SubjectDetail[] = subjectNames.map((name) => {
    const existing = CLASS_8_SUBJECTS.find((s) => s.name === name);
    const subjectMedium: Medium =
      name === 'Tamil' ? 'tamil' : name === 'English' ? 'english' : profile.medium;
    const subjectMatches = bundledForClass.filter(
      (r) => (r.subjectName || '').toLowerCase() === name.toLowerCase(),
    );
    const mediumMatches = subjectMatches.filter((r) => (r.medium ?? subjectMedium) === subjectMedium);
    const bundledChapters = (mediumMatches.length > 0 ? mediumMatches : subjectMatches)
      .slice()
      .sort((a, b) => a.chapterNumber - b.chapterNumber)
      .map((r) => ({
        id: r.conceptSlug,
        number: r.chapterNumber,
        title: r.chapterTitleTa && r.chapterTitleTa !== r.chapterTitleEn
          ? `${r.chapterTitleTa} (${r.chapterTitleEn})`
          : r.chapterTitleEn || r.chapterTitleTa,
        topics: (r.keywords ?? []).slice(0, 4),
        completed: false,
      }));

    if (existing && profile.classLevel === '8') {
      return {
        ...existing,
        id: `${existing.id}-cls-${profile.classLevel}`,
        medium: subjectMedium,
      };
    }
    if (profile.classLevel === '1' && CLASS_1_SUBJECT_CHAPTERS[name]) {
      const chapters = CLASS_1_SUBJECT_CHAPTERS[name];
      return {
        id: `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-cls-1`,
        name,
        icon: SUBJECT_ICONS[name] ?? '📘',
        chaptersTotal: chapters.length,
        chaptersCompleted: 0,
        progressPercent: 0,
        medium: subjectMedium,
        chapters,
      };
    }
    if (profile.classLevel === '10' && CLASS_10_SUBJECT_CHAPTERS[name]) {
      const chapters = CLASS_10_SUBJECT_CHAPTERS[name];
      return {
        id: `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-cls-10`,
        name,
        icon: SUBJECT_ICONS[name] ?? '📘',
        chaptersTotal: chapters.length,
        chaptersCompleted: 0,
        progressPercent: 0,
        medium: subjectMedium,
        chapters,
      };
    }
    if (bundledChapters.length > 0) {
      const subjectSlug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      return {
        id: `${subjectSlug}-cls-${profile.classLevel}`,
        name,
        icon: SUBJECT_ICONS[name] ?? '📘',
        chaptersTotal: bundledChapters.length,
        chaptersCompleted: 0,
        progressPercent: 0,
        medium: subjectMedium,
        chapters: bundledChapters,
      };
    }
    const subjectSlug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const unitTitles = [
      `Class ${profile.classLevel} ${name} — Unit 1`,
      `Class ${profile.classLevel} ${name} — Unit 2`,
      `Class ${profile.classLevel} ${name} — Unit 3`,
      `Class ${profile.classLevel} ${name} — Unit 4`,
    ];
    return {
      id: `${subjectSlug}-cls-${profile.classLevel}`,
      name,
      icon: SUBJECT_ICONS[name] ?? '📘',
      chaptersTotal: unitTitles.length,
      chaptersCompleted: 0,
      progressPercent: 0,
      medium: subjectMedium,
      chapters: unitTitles.map((title, idx) => ({
        id: `${subjectSlug}-cls-${profile.classLevel}-c${idx + 1}`,
        number: idx + 1,
        title,
        topics: [`Class ${profile.classLevel} ${name} Unit ${idx + 1} concepts`],
        completed: false,
      })),
    };
  });

  if (profile.classLevel === '11' || profile.classLevel === '12') {
    const groupLabel = profile.subjectGroup || 'Science (Maths, Physics, Chemistry, Biology)';
    return {
      scopeNotice: `Higher Secondary (${profile.classLevel}th Standard) · Subject Group: ${groupLabel}`,
      subjects: eligible,
    };
  }

  return {
    scopeNotice: `${profile.boardCode === 'TN_STATE' ? 'Tamil Nadu State Board' : profile.boardCode} · Class ${profile.classLevel} · ${profile.medium === 'tamil' ? 'Tamil' : 'English'} Medium · ${profile.academicYear}`,
    subjects: eligible,
  };
}

export async function updateStudentDateOfBirth(
  studentUserId: string,
  dateOfBirth: string,
  viewer: SessionPayload,
  requestId: string,
): Promise<{ dateOfBirth: string }> {
  const isOwner = viewer.userId === studentUserId;
  const isVerifiedParent =
    viewer.roles.includes('parent') &&
    (isSupabaseAdminConfigured()
      ? await (async () => {
          const linkRes = await supabaseRestFetch<Array<{ id: string }>>(
            `parent_child_links?select=id&parent_user_id=eq.${encodeURIComponent(viewer.userId)}&student_user_id=eq.${encodeURIComponent(studentUserId)}&verified=eq.true`,
            { method: 'GET', useServiceRole: true },
          );
          return Array.isArray(linkRes.data) && linkRes.data.length > 0;
        })()
      : isParentVerifiedForStudentLocal(viewer.userId, studentUserId));

  if (!isOwner && !isVerifiedParent && !viewer.roles.includes('super_admin')) {
    throw new ForbiddenError('Only the student or a verified guardian can update date of birth.');
  }

  if (isSupabaseAdminConfigured()) {
    const existingSpRes = await supabaseRestFetch<
      Array<{ class_level: ClassLevel; medium: Medium }>
    >(
      `student_profiles?select=class_level,medium&user_id=eq.${encodeURIComponent(studentUserId)}&limit=1`,
      { method: 'GET', useServiceRole: true },
    );
    const existingSp = existingSpRes.data?.[0];
    if (existingSp) {
      const patchRes = await supabaseRestFetch(
        `student_profiles?user_id=eq.${encodeURIComponent(studentUserId)}`,
        {
          method: 'PATCH',
          useServiceRole: true,
          body: { date_of_birth: dateOfBirth },
        },
      );
      if (patchRes.status >= 400) {
        throw new ServiceUnavailableError('Unable to update student date of birth.');
      }
    } else {
      const insertRes = await supabaseRestFetch('student_profiles?on_conflict=user_id', {
        method: 'POST',
        useServiceRole: true,
        prefer: 'resolution=merge-duplicates',
        body: {
          user_id: studentUserId,
          date_of_birth: dateOfBirth,
          board_code: 'TN_STATE',
          academic_year: '2026-27',
          class_level: '8',
          medium: 'english',
        },
      });
      if (insertRes.status >= 400) {
        throw new ServiceUnavailableError('Unable to save student date of birth.');
      }
    }
    await supabaseRestFetch('audit_logs', {
      method: 'POST',
      useServiceRole: true,
      body: {
        actor_user_id: viewer.userId,
        action: 'student.dob.updated',
        resource_type: 'student_profile',
        resource_id: studentUserId,
        metadata: { dateOfBirth },
      },
    }).catch(() => undefined);
    return { dateOfBirth };
  }

  assertLocalModeAllowed();
  const profile =
    studentUserId === viewer.userId
      ? await getOrCreateProfileForSessionUser(viewer)
      : localProfiles.get(studentUserId);

  if (!profile) {
    throw new NotFoundError('Student profile not found.');
  }

  profile.dateOfBirth = dateOfBirth;
  localProfileHistory.unshift({
    id: `hist-${randomUUID().slice(0, 8)}`,
    studentUserId,
    summary: `Date of birth updated to ${dateOfBirth}`,
    changedBy: viewer.fullName,
    createdAt: new Date().toISOString(),
  });
  logServerEvent('info', 'student.dob.updated', { requestId, studentUserId });

  return { dateOfBirth };
}

export function resetLocalProfileState(): void {
  localProfiles.clear();
  localParentLinks.length = 0;
  localChangeRequests.length = 0;
  localProfileHistory.length = 0;
}
