import { randomUUID } from 'crypto';
import type { ClassLevel, Medium } from '@/types/domain';
import type { SessionPayload } from '@/lib/auth/session';
import { isSupabaseAdminConfigured } from '@/config/env';
import {
  assertLocalDevDatabaseFallback,
  supabaseRestFetch,
} from '@/lib/database/supabase';
import { ConflictError, ForbiddenError, NotFoundError } from '@/lib/security/api-response';
import { logServerEvent } from '@/lib/security/logger';

export interface SchoolRecord {
  id: string;
  name: string;
  code: string;
  city?: string;
  mediums?: Medium[];
  verified: boolean;
  principalUserId: string;
}

export interface SchoolRosterMember {
  id: string;
  schoolId: string;
  role: 'principal' | 'school_admin' | 'teacher' | 'student';
  name: string;
  email: string;
  verified: boolean;
  assignedClass?: string;
  subject?: string;
}

export interface SchoolSettingsRecord {
  schoolId: string;
  academicYear: string;
  allowSchoolSyllabus: boolean;
  principalAlertsEnabled: boolean;
  defaultExplanationLanguage: 'Tamil + English' | 'Tamil' | 'English';
}

export interface SchoolClassReport {
  id: string;
  schoolId: string;
  className: string;
  students: number;
  teacher: string;
  avgCompletion: string;
  status: string;
}

export interface SchoolSyllabusItem {
  id: string;
  schoolId: string;
  title: string;
  classLevel: ClassLevel;
  subject: string;
  uploadedBy: string;
  status: 'Review Required' | 'School Approved';
  approvedBy?: string;
}

const schools: SchoolRecord[] = [];
const schoolMemberMap = new Map<string, string>(); // userId -> schoolId
const classReports: SchoolClassReport[] = [];
const schoolSyllabusItems: SchoolSyllabusItem[] = [];
const schoolRoster: SchoolRosterMember[] = [];
const schoolSettingsMap = new Map<string, SchoolSettingsRecord>();

const DEMO_PRINCIPAL_ID = '00000000-0000-4000-8000-000000000004';
const DEMO_TEACHER_ID = '00000000-0000-4000-8000-000000000003';
const SCHOOL_A_ID = 'school-bharathi-01';
const SCHOOL_B_ID = 'school-kaveri-02';

function seedSchools(): void {
  if (schools.length > 0) return;

  schools.push(
    {
      id: SCHOOL_A_ID,
      name: 'Bharathi Matric Higher Secondary School',
      code: 'TN-BMHSS-001',
      city: 'Chennai',
      mediums: ['english', 'tamil'],
      verified: true,
      principalUserId: DEMO_PRINCIPAL_ID,
    },
    {
      id: SCHOOL_B_ID,
      name: 'Kaveri Public School',
      code: 'TN-KPS-002',
      city: 'Madurai',
      mediums: ['english'],
      verified: true,
      principalUserId: '00000000-0000-4000-8000-000000000044',
    },
  );

  schoolRoster.push(
    {
      id: 'mem-a-1',
      schoolId: SCHOOL_A_ID,
      role: 'teacher',
      name: 'Meenakshi R.',
      email: 'teacher@chuttimaster.local',
      verified: true,
      assignedClass: 'Class 8A',
      subject: 'Mathematics',
    },
    {
      id: 'mem-a-2',
      schoolId: SCHOOL_A_ID,
      role: 'teacher',
      name: 'Karthik S.',
      email: 'karthik.teacher@bharathi.edu.in',
      verified: false,
      assignedClass: 'Class 8B',
      subject: 'Science',
    },
    {
      id: 'mem-a-3',
      schoolId: SCHOOL_A_ID,
      role: 'student',
      name: 'Ananya K.',
      email: 'student@chuttimaster.local',
      verified: true,
      assignedClass: 'Class 8A',
    },
    {
      id: 'mem-b-1',
      schoolId: SCHOOL_B_ID,
      role: 'teacher',
      name: 'Ramesh P. (Other School)',
      email: 'ramesh@kaveri.edu.in',
      verified: true,
      assignedClass: 'Class 10A',
      subject: 'Physics',
    },
  );

  schoolSettingsMap.set(SCHOOL_A_ID, {
    schoolId: SCHOOL_A_ID,
    academicYear: '2026-27',
    allowSchoolSyllabus: true,
    principalAlertsEnabled: true,
    defaultExplanationLanguage: 'Tamil + English',
  });
  schoolSettingsMap.set(SCHOOL_B_ID, {
    schoolId: SCHOOL_B_ID,
    academicYear: '2026-27',
    allowSchoolSyllabus: true,
    principalAlertsEnabled: false,
    defaultExplanationLanguage: 'English',
  });

  schoolMemberMap.set(DEMO_PRINCIPAL_ID, SCHOOL_A_ID);
  schoolMemberMap.set(DEMO_TEACHER_ID, SCHOOL_A_ID);
  schoolMemberMap.set('00000000-0000-4000-8000-000000000044', SCHOOL_B_ID);

  classReports.push(
    {
      id: 'cls-a-1',
      schoolId: SCHOOL_A_ID,
      className: 'Class 8A',
      students: 32,
      teacher: 'Meenakshi R.',
      avgCompletion: '76%',
      status: 'On track',
    },
    {
      id: 'cls-a-2',
      schoolId: SCHOOL_A_ID,
      className: 'Class 8B',
      students: 30,
      teacher: 'Karthik S.',
      avgCompletion: '71%',
      status: 'Active',
    },
    {
      id: 'cls-b-1',
      schoolId: SCHOOL_B_ID,
      className: 'Class 10A (Other School)',
      students: 40,
      teacher: 'Ramesh P.',
      avgCompletion: '88%',
      status: 'Confidential',
    },
  );

  schoolSyllabusItems.push(
    {
      id: 'syl-a-1',
      schoolId: SCHOOL_A_ID,
      title: 'Class 8 Lab Manual Supplement',
      classLevel: '8',
      subject: 'Science',
      uploadedBy: 'Science Dept',
      status: 'Review Required',
    },
    {
      id: 'syl-a-2',
      schoolId: SCHOOL_A_ID,
      title: 'Class 10 Model Revision Notes',
      classLevel: '10',
      subject: 'Mathematics',
      uploadedBy: 'Math Dept',
      status: 'School Approved',
      approvedBy: DEMO_PRINCIPAL_ID,
    },
    {
      id: 'syl-b-1',
      schoolId: SCHOOL_B_ID,
      title: 'Kaveri Internal Chemistry Booklet',
      classLevel: '12',
      subject: 'Chemistry',
      uploadedBy: 'Kaveri Science Dept',
      status: 'Review Required',
    },
  );
}

export function resolveUserSchoolId(session: SessionPayload): string {
  assertLocalDevDatabaseFallback('School');
  seedSchools();
  const schoolId = schoolMemberMap.get(session.userId);
  if (!schoolId) {
    throw new ForbiddenError('Your account is not linked to a verified school tenant.');
  }
  return schoolId;
}

export async function resolveSchoolIdForSession(
  session: SessionPayload,
  options?: { allowUnverified?: boolean },
): Promise<string> {
  if (isSupabaseAdminConfigured()) {
    const res = await supabaseRestFetch<Array<{ school_id: string }>>(
      `school_members?select=school_id&user_id=eq.${encodeURIComponent(session.userId)}&active=eq.true&limit=1`,
      { method: 'GET', useServiceRole: true },
    );
    const schoolId = res.data?.[0]?.school_id;
    if (!schoolId) {
      throw new ForbiddenError('Your account is not linked to a verified school tenant.');
    }
    if (!options?.allowUnverified) {
      const schoolRes = await supabaseRestFetch<Array<{ verified: boolean }>>(
        `schools?select=verified&id=eq.${encodeURIComponent(schoolId)}&limit=1`,
        { method: 'GET', useServiceRole: true },
      );
      if (schoolRes.data && schoolRes.data[0] && schoolRes.data[0].verified === false) {
        throw new ForbiddenError('School tenant is awaiting Super Admin verification.');
      }
    }
    return schoolId;
  }
  return resolveUserSchoolId(session);
}

export async function getSchoolDashboard(session: SessionPayload, requestId: string) {
  if (isSupabaseAdminConfigured()) {
    const schoolId = await resolveSchoolIdForSession(session, { allowUnverified: true });
    const [schoolRes, membersRes, classesRes, syllabusRes, settingsReportsRes] = await Promise.all([
      supabaseRestFetch<Array<{ id: string; name: string; code: string; verified: boolean }>>(
        `schools?select=id,name,code,verified&id=eq.${encodeURIComponent(schoolId)}`,
        { method: 'GET', useServiceRole: true },
      ),
      supabaseRestFetch<
        Array<{
          id: string;
          user_id: string;
          member_role: 'principal' | 'school_admin' | 'teacher' | 'student';
          active: boolean;
        }>
      >(
        `school_members?select=id,user_id,member_role,active&school_id=eq.${encodeURIComponent(schoolId)}`,
        { method: 'GET', useServiceRole: true },
      ),
      supabaseRestFetch<Array<{ id: string; class_level: string; section_name: string }>>(
        `school_classes?select=id,class_level,section_name&school_id=eq.${encodeURIComponent(schoolId)}`,
        { method: 'GET', useServiceRole: true },
      ),
      supabaseRestFetch<
        Array<{ id: string; class_level: string; subject_name: string; workflow_status: string }>
      >(
        `source_documents?select=id,class_level,subject_name,workflow_status&school_id=eq.${encodeURIComponent(schoolId)}`,
        { method: 'GET', useServiceRole: true },
      ),
      supabaseRestFetch<
        Array<{ payload?: { kind?: string; settings?: SchoolSettingsRecord } }>
      >(
        `reports?select=payload&scope=eq.school&school_id=eq.${encodeURIComponent(schoolId)}&order=created_at.desc&limit=50`,
        { method: 'GET', useServiceRole: true },
      ),
    ]);

    const schoolRow = schoolRes.data?.[0];
    if (!schoolRow) throw new NotFoundError('School not found.');
    const memberRows = membersRes.data ?? [];
    const memberUserIds = Array.from(new Set(memberRows.map((m) => m.user_id)));
    const profileMap = new Map<string, { fullName: string; email: string }>();
    if (memberUserIds.length > 0) {
      const profilesRes = await supabaseRestFetch<
        Array<{ id: string; full_name: string; email: string }>
      >(
        `profiles?select=id,full_name,email&id=in.(${memberUserIds.map((id) => encodeURIComponent(id)).join(',')})`,
        { method: 'GET', useServiceRole: true },
      );
      for (const p of profilesRes.data ?? []) {
        profileMap.set(p.id, { fullName: p.full_name, email: p.email });
      }
    }

    const teacherCount = memberRows.filter((m) => m.member_role === 'teacher').length;
    const studentCount = memberRows.filter((m) => m.member_role === 'student').length;
    const principalMember =
      memberRows.find((m) => m.member_role === 'principal' && m.active) ??
      memberRows.find((m) => m.member_role === 'school_admin' && m.active);
    const savedSettings = (settingsReportsRes.data ?? []).find(
      (r) => r.payload?.kind === 'school_settings' && r.payload.settings,
    )?.payload?.settings;

    return {
      school: {
        id: schoolRow.id,
        name: schoolRow.name,
        code: schoolRow.code,
        verified: schoolRow.verified,
        principalUserId: principalMember?.user_id ?? session.userId,
      },
      stats: {
        students: studentCount,
        teachers: teacherCount,
        classes: classesRes.data?.length ?? 0,
        aiReports: 0,
      },
      classReports: (classesRes.data ?? []).map((c) => ({
        id: c.id,
        schoolId,
        className: `Class ${c.class_level}${c.section_name ? c.section_name : ''}`,
        students: 0,
        teacher: 'Assigned staff',
        avgCompletion: '—',
        status: 'Active',
      })),
      syllabusItems: (syllabusRes.data ?? []).map((s) => ({
        id: s.id,
        schoolId,
        title: `${s.subject_name} (Class ${s.class_level})`,
        classLevel: s.class_level as ClassLevel,
        subject: s.subject_name,
        uploadedBy: 'School staff',
        status: (s.workflow_status === 'approved' || s.workflow_status === 'published'
          ? 'School Approved'
          : 'Review Required') as SchoolSyllabusItem['status'],
      })),
      members: memberRows.map((m): SchoolRosterMember => {
        const prof = profileMap.get(m.user_id);
        return {
          id: m.id,
          schoolId,
          role: m.member_role,
          name: prof?.fullName ?? m.user_id,
          email: prof?.email ?? '',
          verified: m.active,
          assignedClass: undefined,
          subject: undefined,
        };
      }),
      settings: savedSettings ?? {
        schoolId,
        academicYear: '2026-27',
        allowSchoolSyllabus: true,
        principalAlertsEnabled: true,
        defaultExplanationLanguage: 'Tamil + English' as const,
      },
      principalAlerts: [],
    };
  }

  assertLocalDevDatabaseFallback('School');
  seedSchools();
  const schoolId = resolveUserSchoolId(session);
  const school = schools.find((s) => s.id === schoolId);
  if (!school) throw new NotFoundError('School not found.');

  logServerEvent('info', 'school.dashboard_read', {
    requestId,
    schoolId,
    actorUserId: session.userId,
  });

  return {
    school,
    stats: {
      students: schoolId === SCHOOL_A_ID ? 842 : 410,
      teachers: schoolId === SCHOOL_A_ID ? 46 : 22,
      classes: schoolId === SCHOOL_A_ID ? 28 : 14,
      aiReports: 16,
    },
    classReports: classReports.filter((c) => c.schoolId === schoolId),
    syllabusItems: schoolSyllabusItems.filter((s) => s.schoolId === schoolId),
    members: schoolRoster.filter((m) => m.schoolId === schoolId),
    settings: schoolSettingsMap.get(schoolId) ?? {
      schoolId,
      academicYear: '2026-27',
      allowSchoolSyllabus: true,
      principalAlertsEnabled: true,
      defaultExplanationLanguage: 'Tamil + English',
    },
    principalAlerts: [
      {
        id: 'palert-1',
        title: 'Teacher verification pending',
        detail: 'Karthik S. is awaiting school verification for Class 8B Science.',
        severity: 'warning',
      },
      {
        id: 'palert-2',
        title: 'AI grounding health',
        detail: '100% of student AI Teacher responses used cleared curriculum citations.',
        severity: 'info',
      },
    ],
  };
}

export async function submitSchoolSyllabus(
  session: SessionPayload,
  input: {
    title: string;
    classLevel: ClassLevel;
    subject: string;
    notes?: string;
  },
  requestId: string,
): Promise<SchoolSyllabusItem> {
  if (isSupabaseAdminConfigured()) {
    const schoolId = await resolveSchoolIdForSession(session);
    const id = randomUUID();
    await supabaseRestFetch('source_documents', {
      method: 'POST',
      useServiceRole: true,
      body: {
        id,
        board_code: 'TN_STATE',
        academic_year: '2026-27',
        class_level: input.classLevel,
        medium: 'english',
        subject_name: input.subject,
        edition: '2026-27',
        licence_status: 'cleared',
        workflow_status: 'review_required',
        school_id: schoolId,
      },
    });
    return {
      id,
      schoolId,
      title: input.title,
      classLevel: input.classLevel,
      subject: input.subject,
      uploadedBy: session.fullName,
      status: 'Review Required',
    };
  }

  assertLocalDevDatabaseFallback('School');
  seedSchools();
  const schoolId = resolveUserSchoolId(session);

  const item: SchoolSyllabusItem = {
    id: `syl-${randomUUID().slice(0, 8)}`,
    schoolId,
    title: input.title,
    classLevel: input.classLevel,
    subject: input.subject,
    uploadedBy: session.fullName,
    status: 'Review Required',
  };
  schoolSyllabusItems.unshift(item);

  logServerEvent('info', 'school.syllabus_submitted', {
    requestId,
    schoolId,
    syllabusId: item.id,
    actorUserId: session.userId,
  });

  return item;
}

export async function approveSchoolSyllabus(
  session: SessionPayload,
  syllabusId: string,
  requestId: string,
): Promise<SchoolSyllabusItem> {
  if (isSupabaseAdminConfigured()) {
    const schoolId = await resolveSchoolIdForSession(session);
    const existing = await supabaseRestFetch<
      Array<{ id: string; school_id: string | null; class_level: ClassLevel; subject_name: string }>
    >(
      `source_documents?select=id,school_id,class_level,subject_name&id=eq.${encodeURIComponent(syllabusId)}`,
      { method: 'GET', useServiceRole: true },
    );
    const row = existing.data?.[0];
    if (!row) throw new NotFoundError('School syllabus item not found.');
    if (row.school_id !== schoolId) {
      throw new ForbiddenError('Access denied: syllabus belongs to another school tenant.');
    }
    const patchRes = await supabaseRestFetch(`source_documents?id=eq.${encodeURIComponent(syllabusId)}`, {
      method: 'PATCH',
      useServiceRole: true,
      body: { workflow_status: 'published' },
    });
    if (patchRes.status >= 400) {
      throw new ForbiddenError('Unable to approve school syllabus.');
    }
    return {
      id: row.id,
      schoolId,
      title: `${row.subject_name} (Class ${row.class_level})`,
      classLevel: row.class_level,
      subject: row.subject_name,
      uploadedBy: 'School staff',
      status: 'School Approved',
      approvedBy: session.userId,
    };
  }

  assertLocalDevDatabaseFallback('School');
  seedSchools();
  const schoolId = resolveUserSchoolId(session);
  const item = schoolSyllabusItems.find((s) => s.id === syllabusId);
  if (!item) throw new NotFoundError('School syllabus item not found.');

  // Strict tenant isolation: principal of School A cannot approve School B's syllabus
  if (item.schoolId !== schoolId) {
    throw new ForbiddenError('Access denied: syllabus belongs to another school tenant.');
  }

  item.status = 'School Approved';
  item.approvedBy = session.userId;

  logServerEvent('info', 'school.syllabus_approved', {
    requestId,
    schoolId,
    syllabusId,
    actorUserId: session.userId,
  });

  return item;
}

export function linkMemberToSchoolLocal(
  schoolId: string,
  userId: string,
  isPrincipal = false,
): void {
  seedSchools();
  schoolMemberMap.set(userId, schoolId);
  if (isPrincipal) {
    const school = schools.find((s) => s.id === schoolId);
    if (school) {
      school.principalUserId = userId;
    }
  }
}

export async function registerSchoolTenant(
  session: SessionPayload,
  input: { name: string; code: string; city: string; mediums: Medium[] },
  requestId: string,
): Promise<SchoolRecord> {
  const normalizedCode = input.code.trim().toUpperCase();
  if (isSupabaseAdminConfigured()) {
    const schoolId = randomUUID();
    const res = await supabaseRestFetch<{ message?: string }>('schools', {
      method: 'POST',
      useServiceRole: true,
      body: {
        id: schoolId,
        name: input.name.trim(),
        code: normalizedCode,
        verified: false,
      },
    });
    if (res.status >= 400) {
      throw new ConflictError(res.data?.message || 'A school with this code is already registered.');
    }
    await supabaseRestFetch('school_members', {
      method: 'POST',
      useServiceRole: true,
      body: {
        school_id: schoolId,
        user_id: session.userId,
        member_role: session.roles.includes('principal') ? 'principal' : 'school_admin',
        active: true,
      },
    });
    return {
      id: schoolId,
      name: input.name.trim(),
      code: normalizedCode,
      city: input.city.trim(),
      mediums: input.mediums,
      verified: false,
      principalUserId: session.userId,
    };
  }

  assertLocalDevDatabaseFallback('School');
  seedSchools();
  if (schools.some((s) => s.code.toUpperCase() === normalizedCode)) {
    throw new ConflictError('A school with this code is already registered.');
  }

  const school: SchoolRecord = {
    id: `school-${randomUUID().slice(0, 8)}`,
    name: input.name.trim(),
    code: normalizedCode,
    city: input.city.trim(),
    mediums: input.mediums,
    verified: false, // Requires Super Admin verification before live activation
    principalUserId: session.userId,
  };
  schools.push(school);
  schoolMemberMap.set(session.userId, school.id);
  schoolSettingsMap.set(school.id, {
    schoolId: school.id,
    academicYear: '2026-27',
    allowSchoolSyllabus: true,
    principalAlertsEnabled: true,
    defaultExplanationLanguage: 'Tamil + English',
  });

  logServerEvent('info', 'school.registered', {
    requestId,
    schoolId: school.id,
    code: school.code,
    actorUserId: session.userId,
  });

  return school;
}

export async function manageSchoolMember(
  session: SessionPayload,
  input: {
    action: 'verify_teacher' | 'assign_class' | 'add_student';
    memberName: string;
    memberEmail: string;
    className?: string;
    subject?: string;
  },
  requestId: string,
): Promise<SchoolRosterMember> {
  const normalizedEmail = input.memberEmail.trim().toLowerCase();

  if (isSupabaseAdminConfigured()) {
    const schoolId = await resolveSchoolIdForSession(session);
    const role: SchoolRosterMember['role'] = input.action === 'add_student' ? 'student' : 'teacher';

    const profileRes = await supabaseRestFetch<Array<{ id: string; full_name: string }>>(
      `profiles?select=id,full_name&email=eq.${encodeURIComponent(normalizedEmail)}&limit=1`,
      { method: 'GET', useServiceRole: true },
    );
    const matchedProfile = profileRes.data?.[0];
    if (!matchedProfile) {
      throw new NotFoundError('No registered account found with that email address.');
    }

    const existingMemberRes = await supabaseRestFetch<
      Array<{ id: string; school_id: string; member_role: string; active: boolean }>
    >(
      `school_members?select=id,school_id,member_role,active&user_id=eq.${encodeURIComponent(matchedProfile.id)}&limit=1`,
      { method: 'GET', useServiceRole: true },
    );
    const existingMember = existingMemberRes.data?.[0];
    if (existingMember && existingMember.school_id !== schoolId) {
      throw new ForbiddenError('Cannot modify a member belonging to another school tenant.');
    }

    let memberId = existingMember?.id;
    let verified = existingMember?.active ?? false;
    if (existingMember) {
      if (input.action === 'verify_teacher' && !existingMember.active) {
        const patchRes = await supabaseRestFetch(
          `school_members?id=eq.${encodeURIComponent(existingMember.id)}`,
          {
            method: 'PATCH',
            useServiceRole: true,
            body: { active: true },
          },
        );
        if (patchRes.status >= 400) {
          throw new ForbiddenError('Unable to verify teacher membership.');
        }
        verified = true;
      }
    } else {
      memberId = randomUUID();
      verified = input.action === 'verify_teacher' || input.action === 'add_student';
      const insertMemberRes = await supabaseRestFetch(
        'school_members?on_conflict=school_id,user_id,member_role',
        {
          method: 'POST',
          useServiceRole: true,
          prefer: 'resolution=merge-duplicates',
          body: {
            id: memberId,
            school_id: schoolId,
            user_id: matchedProfile.id,
            member_role: role,
            active: verified,
          },
        },
      );
      if (insertMemberRes.status >= 400) {
        throw new ForbiddenError('Unable to add school member.');
      }
    }

    if ((input.action === 'assign_class' || input.action === 'add_student') && input.className) {
      const classMatch = input.className.trim().match(/(\d{1,2}|UKG)\s*([A-Za-z]*)/i);
      const classLevel = (classMatch?.[1]?.toUpperCase() || '8') as ClassLevel;
      const sectionName = (classMatch?.[2] || 'A').toUpperCase();
      const classRes = await supabaseRestFetch<Array<{ id: string }>>(
        `school_classes?select=id&school_id=eq.${encodeURIComponent(schoolId)}&class_level=eq.${encodeURIComponent(classLevel)}&section_name=eq.${encodeURIComponent(sectionName)}&limit=1`,
        { method: 'GET', useServiceRole: true },
      );
      let classId = classRes.data?.[0]?.id;
      if (!classId) {
        classId = randomUUID();
        await supabaseRestFetch('school_classes', {
          method: 'POST',
          useServiceRole: true,
          body: {
            id: classId,
            school_id: schoolId,
            academic_year: '2026-27',
            class_level: classLevel,
            section_name: sectionName,
          },
        });
      }
      if (input.action === 'assign_class') {
        await supabaseRestFetch('teacher_assignments', {
          method: 'POST',
          useServiceRole: true,
          body: {
            school_id: schoolId,
            teacher_user_id: matchedProfile.id,
            class_id: classId,
            subject_name: input.subject?.trim() || 'General',
          },
        });
      } else {
        await supabaseRestFetch('student_enrollments?on_conflict=school_id,student_user_id,academic_year', {
          method: 'POST',
          useServiceRole: true,
          prefer: 'resolution=merge-duplicates',
          body: {
            school_id: schoolId,
            student_user_id: matchedProfile.id,
            class_id: classId,
            academic_year: '2026-27',
            active: true,
          },
        });
      }
    }

    return {
      id: memberId ?? randomUUID(),
      schoolId,
      role,
      name: matchedProfile.full_name || input.memberName.trim(),
      email: normalizedEmail,
      verified,
      assignedClass: input.className,
      subject: input.subject,
    };
  }

  seedSchools();
  const schoolId = resolveUserSchoolId(session);
  const existing = schoolRoster.find(
    (m) => m.email.toLowerCase() === normalizedEmail,
  );

  if (existing && existing.schoolId !== schoolId) {
    throw new ForbiddenError('Cannot modify a member belonging to another school tenant.');
  }

  if (existing) {
    if (input.action === 'verify_teacher') {
      existing.verified = true;
    }
    if (input.className) existing.assignedClass = input.className;
    if (input.subject) existing.subject = input.subject;
    logServerEvent('info', 'school.member_updated', {
      requestId,
      schoolId,
      memberId: existing.id,
      action: input.action,
    });
    return existing;
  }

  const created: SchoolRosterMember = {
    id: `mem-${randomUUID().slice(0, 8)}`,
    schoolId,
    role: input.action === 'add_student' ? 'student' : 'teacher',
    name: input.memberName.trim(),
    email: normalizedEmail,
    verified: input.action === 'verify_teacher' || input.action === 'add_student',
    assignedClass: input.className,
    subject: input.subject,
  };
  schoolRoster.unshift(created);

  logServerEvent('info', 'school.member_added', {
    requestId,
    schoolId,
    memberId: created.id,
    action: input.action,
  });

  return created;
}

export async function getSchoolDetailedReports(session: SessionPayload, requestId: string) {
  const dash = await getSchoolDashboard(session, requestId);
  return {
    school: dash.school,
    teacherReports: dash.members
      .filter((m) => m.role === 'teacher')
      .map((t) => ({
        teacherName: t.name,
        assignedClass: t.assignedClass ?? 'Unassigned',
        subject: t.subject ?? 'General',
        verified: t.verified,
        gradingTurnaroundHours: 14,
      })),
    studentReports: dash.classReports.map((c) => ({
      className: c.className,
      studentCount: c.students,
      avgCompletion: c.avgCompletion,
      supportFocus: 'Algebraic identities & scientific terminology',
    })),
    aiLearningReports: [
      {
        period: 'This Week',
        totalTutorSessions: 312,
        slowModeUsagePercent: 28,
        groundedCitationRate: '100%',
      },
    ],
  };
}

export async function updateSchoolSettings(
  session: SessionPayload,
  input: Omit<SchoolSettingsRecord, 'schoolId'>,
  requestId: string,
): Promise<SchoolSettingsRecord> {
  if (isSupabaseAdminConfigured()) {
    const schoolId = await resolveSchoolIdForSession(session);
    const updated: SchoolSettingsRecord = {
      schoolId,
      ...input,
    };
    const today = new Date().toISOString().slice(0, 10);
    await supabaseRestFetch('reports', {
      method: 'POST',
      useServiceRole: true,
      prefer: 'return=minimal',
      body: {
        scope: 'school',
        school_id: schoolId,
        owner_user_id: session.userId,
        period_start: today,
        period_end: today,
        payload: { kind: 'school_settings', settings: updated },
      },
    }).catch(() => undefined);
    await supabaseRestFetch('audit_logs', {
      method: 'POST',
      useServiceRole: true,
      body: {
        actor_user_id: session.userId,
        action: 'school.settings_updated',
        resource_type: 'school',
        resource_id: schoolId,
        metadata: updated,
      },
    }).catch(() => undefined);
    logServerEvent('info', 'school.settings_updated', {
      requestId,
      schoolId,
      actorUserId: session.userId,
      provider: 'supabase',
    });
    return updated;
  }

  seedSchools();
  const schoolId = resolveUserSchoolId(session);
  const updated: SchoolSettingsRecord = {
    schoolId,
    ...input,
  };
  schoolSettingsMap.set(schoolId, updated);
  logServerEvent('info', 'school.settings_updated', {
    requestId,
    schoolId,
    actorUserId: session.userId,
  });
  return updated;
}

export function listLocalSchoolsForAdmin(): Array<{
  school: SchoolRecord;
  studentsCount: number;
  teachersCount: number;
  adminsCount: number;
  classesCount: number;
}> {
  seedSchools();
  return schools.map((school) => {
    const members = schoolRoster.filter((m) => m.schoolId === school.id);
    const classes = classReports.filter((c) => c.schoolId === school.id);
    return {
      school: { ...school },
      studentsCount: members.filter((m) => m.role === 'student').length,
      teachersCount: members.filter((m) => m.role === 'teacher').length,
      adminsCount: members.filter((m) => m.role === 'principal' || m.role === 'school_admin').length + 1,
      classesCount: classes.length,
    };
  });
}

export function createLocalSchoolForAdmin(input: {
  name: string;
  code: string;
  verified: boolean;
}): SchoolRecord {
  seedSchools();
  const normalizedCode = input.code.trim().toUpperCase();
  if (schools.some((s) => s.code.toUpperCase() === normalizedCode)) {
    throw new ConflictError('A school with this code is already registered.');
  }
  const school: SchoolRecord = {
    id: `school-${randomUUID().slice(0, 8)}`,
    name: input.name.trim(),
    code: normalizedCode,
    verified: input.verified,
    principalUserId: '',
  };
  schools.unshift(school);
  schoolSettingsMap.set(school.id, {
    schoolId: school.id,
    academicYear: '2026-27',
    allowSchoolSyllabus: true,
    principalAlertsEnabled: true,
    defaultExplanationLanguage: 'Tamil + English',
  });
  return { ...school };
}

export function updateLocalSchoolVerificationForAdmin(
  schoolId: string,
  verified: boolean,
): SchoolRecord | null {
  seedSchools();
  const target = schools.find((s) => s.id === schoolId);
  if (!target) return null;
  target.verified = verified;
  return { ...target };
}

export function linkLocalUserToSchoolForAdmin(input: {
  schoolId: string;
  userId: string;
  fullName: string;
  email: string;
  memberRole: SchoolRosterMember['role'];
  active: boolean;
}): SchoolRecord {
  seedSchools();
  const target = schools.find((s) => s.id === input.schoolId);
  if (!target) {
    throw new NotFoundError('School tenant not found.');
  }
  schoolMemberMap.set(input.userId, input.schoolId);
  if (input.memberRole === 'principal') {
    target.principalUserId = input.userId;
  }
  const normalizedEmail = input.email.trim().toLowerCase();
  const existing = schoolRoster.find(
    (m) => m.schoolId === input.schoolId && m.email.toLowerCase() === normalizedEmail,
  );
  if (existing) {
    existing.role = input.memberRole;
    existing.verified = input.active;
  } else {
    schoolRoster.unshift({
      id: `mem-${randomUUID().slice(0, 8)}`,
      schoolId: input.schoolId,
      role: input.memberRole,
      name: input.fullName,
      email: normalizedEmail,
      verified: input.active,
    });
  }
  return { ...target };
}

export function resetLocalSchoolState(): void {
  schools.length = 0;
  schoolMemberMap.clear();
  classReports.length = 0;
  schoolSyllabusItems.length = 0;
  schoolRoster.length = 0;
  schoolSettingsMap.clear();
}
