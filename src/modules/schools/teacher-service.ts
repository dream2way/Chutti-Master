import { randomUUID } from 'crypto';
import type { SessionPayload } from '@/lib/auth/session';
import { isSupabaseAdminConfigured } from '@/config/env';
import {
  ensureSupabaseUserProfile,
  resetVerifiedSupabaseProfiles,
} from '@/lib/database/ensure-profile';
import {
  assertLocalDevDatabaseFallback,
  supabaseRestFetch,
} from '@/lib/database/supabase';
import { ForbiddenError, NotFoundError } from '@/lib/security/api-response';
import { logServerEvent } from '@/lib/security/logger';

interface SupabaseTeacherReportRow {
  id: string;
  owner_user_id: string | null;
  payload?: {
    kind?: string;
    assignment?: TeacherAssignmentRecord;
  };
  created_at?: string;
}

export interface TeacherAssignedClass {
  id: string;
  schoolId: string;
  className: string;
  subject: string;
  teacherUserId: string;
  studentCount: number;
  students: Array<{
    id: string;
    name: string;
    rollNo: string;
    completionPercent: number;
    supportFocus: string;
  }>;
}

export interface TeacherAssignmentRecord {
  id: string;
  classId: string;
  className: string;
  subject: string;
  title: string;
  dueDate: string;
  instructions: string;
  createdByUserId: string;
  submissions: Array<{
    id: string;
    studentName: string;
    submittedAt: string;
    status: 'submitted' | 'reviewed' | 'needs_revision';
    teacherRemarks?: string;
  }>;
}

export interface ChapterMistakeInsight {
  chapterTitle: string;
  subject: string;
  className: string;
  averageMasteryPercent: number;
  commonMistake: string;
  supportSuggestion: string;
}

const DEMO_TEACHER_ID = '00000000-0000-4000-8000-000000000003';
const OTHER_TEACHER_ID = '00000000-0000-4000-8000-000000000033';

const verifiedTeachers = new Set<string>();
const teacherClasses: TeacherAssignedClass[] = [];
const teacherAssignments: TeacherAssignmentRecord[] = [];

function seedTeacherState(): void {
  if (teacherClasses.length > 0) return;

  verifiedTeachers.add(DEMO_TEACHER_ID);
  verifiedTeachers.add(OTHER_TEACHER_ID);

  teacherClasses.push(
    {
      id: 'cls-8a-math',
      schoolId: 'school-bharathi-01',
      className: 'Class 8A',
      subject: 'Mathematics',
      teacherUserId: DEMO_TEACHER_ID,
      studentCount: 3,
      students: [
        {
          id: 'stu-08a-1',
          name: 'Ananya K.',
          rollNo: '08A-01',
          completionPercent: 78,
          supportFocus: 'Practice sign rules in algebraic identities',
        },
        {
          id: 'stu-08a-2',
          name: 'Harish V.',
          rollNo: '08A-08',
          completionPercent: 85,
          supportFocus: 'Ready for multi-step word problems',
        },
        {
          id: 'stu-08a-3',
          name: 'Divya M.',
          rollNo: '08A-14',
          completionPercent: 64,
          supportFocus: 'Review rational number denominators with Slow Mode',
        },
      ],
    },
    {
      id: 'cls-8b-sci',
      schoolId: 'school-bharathi-01',
      className: 'Class 8B',
      subject: 'Science',
      teacherUserId: DEMO_TEACHER_ID,
      studentCount: 2,
      students: [
        {
          id: 'stu-08b-1',
          name: 'Pranav R.',
          rollNo: '08B-03',
          completionPercent: 72,
          supportFocus: 'Revisiting stomata and light reaction steps',
        },
        {
          id: 'stu-08b-2',
          name: 'Nandhini S.',
          rollNo: '08B-11',
          completionPercent: 88,
          supportFocus: 'Strong experimental reasoning',
        },
      ],
    },
    {
      id: 'cls-10a-other',
      schoolId: 'school-bharathi-01',
      className: 'Class 10A',
      subject: 'Physics',
      teacherUserId: OTHER_TEACHER_ID,
      studentCount: 1,
      students: [
        {
          id: 'stu-10a-1',
          name: 'Unassigned Student (Protected)',
          rollNo: '10A-01',
          completionPercent: 90,
          supportFocus: 'Assigned to another teacher',
        },
      ],
    },
  );

  teacherAssignments.push({
    id: 'asg-seed-1',
    classId: 'cls-8a-math',
    className: 'Class 8A',
    subject: 'Mathematics',
    title: 'Algebraic Identities Step-by-Step Worksheet',
    dueDate: '2026-12-18',
    instructions: 'Solve 5 expansion problems showing each intermediate step.',
    createdByUserId: DEMO_TEACHER_ID,
    submissions: [
      {
        id: 'hw-sub-1',
        studentName: 'Ananya K.',
        submittedAt: new Date(Date.now() - 3600_000).toISOString(),
        status: 'submitted',
      },
      {
        id: 'hw-sub-2',
        studentName: 'Harish V.',
        submittedAt: new Date(Date.now() - 7200_000).toISOString(),
        status: 'reviewed',
        teacherRemarks: 'Well-structured step-by-step working.',
      },
    ],
  });
}

async function resolveTeacherClassesAndVerification(session: SessionPayload): Promise<{
  isVerified: boolean;
  assignedClasses: TeacherAssignedClass[];
}> {
  seedTeacherState();
  if (session.roles.includes('super_admin')) {
    return { isVerified: true, assignedClasses: [...teacherClasses] };
  }

  if (isSupabaseAdminConfigured()) {
    const [memberRes, assignRes] = await Promise.all([
      supabaseRestFetch<Array<{ school_id: string; active: boolean }>>(
        `school_members?select=school_id,active&user_id=eq.${encodeURIComponent(session.userId)}&member_role=eq.teacher&limit=1`,
        { method: 'GET', useServiceRole: true },
      ).catch(() => ({ status: 200, data: [] as Array<{ school_id: string; active: boolean }> })),
      supabaseRestFetch<
        Array<{
          id: string;
          school_id: string;
          class_id: string;
          subject_name: string;
        }>
      >(
        `teacher_assignments?select=id,school_id,class_id,subject_name&teacher_user_id=eq.${encodeURIComponent(session.userId)}`,
        { method: 'GET', useServiceRole: true },
      ).catch(() => ({
        status: 200,
        data: [] as Array<{ id: string; school_id: string; class_id: string; subject_name: string }>,
      })),
    ]);

    const memberRow = memberRes.data?.[0];
    const dbAssignments = assignRes.data ?? [];
    if (memberRow || dbAssignments.length > 0) {
      const classIds = Array.from(new Set(dbAssignments.map((a) => a.class_id)));
      const classMap = new Map<string, { class_level: string; section_name: string }>();
      const studentsByClass = new Map<string, TeacherAssignedClass['students']>();

      if (classIds.length > 0) {
        const [classesRes, enrollmentsRes] = await Promise.all([
          supabaseRestFetch<Array<{ id: string; class_level: string; section_name: string }>>(
            `school_classes?select=id,class_level,section_name&id=in.(${classIds.map((id) => encodeURIComponent(id)).join(',')})`,
            { method: 'GET', useServiceRole: true },
          ).catch(() => ({
            status: 200,
            data: [] as Array<{ id: string; class_level: string; section_name: string }>,
          })),
          supabaseRestFetch<Array<{ class_id: string; student_user_id: string }>>(
            `student_enrollments?select=class_id,student_user_id&class_id=in.(${classIds.map((id) => encodeURIComponent(id)).join(',')})&active=eq.true`,
            { method: 'GET', useServiceRole: true },
          ).catch(() => ({
            status: 200,
            data: [] as Array<{ class_id: string; student_user_id: string }>,
          })),
        ]);
        for (const c of classesRes.data ?? []) {
          classMap.set(c.id, { class_level: c.class_level, section_name: c.section_name });
        }
        const stuIds = Array.from(
          new Set((enrollmentsRes.data ?? []).map((e) => e.student_user_id)),
        );
        const stuNameMap = new Map<string, string>();
        if (stuIds.length > 0) {
          const profRes = await supabaseRestFetch<Array<{ id: string; full_name: string }>>(
            `profiles?select=id,full_name&id=in.(${stuIds.map((id) => encodeURIComponent(id)).join(',')})`,
            { method: 'GET', useServiceRole: true },
          ).catch(() => ({ status: 200, data: [] as Array<{ id: string; full_name: string }> }));
          for (const p of profRes.data ?? []) {
            stuNameMap.set(p.id, p.full_name);
          }
        }
        for (const enr of enrollmentsRes.data ?? []) {
          const arr = studentsByClass.get(enr.class_id) ?? [];
          arr.push({
            id: enr.student_user_id,
            name: stuNameMap.get(enr.student_user_id) ?? 'Student',
            rollNo: `${arr.length + 1}`.padStart(2, '0'),
            completionPercent: 0,
            supportFocus: 'Aligned with school syllabus',
          });
          studentsByClass.set(enr.class_id, arr);
        }
      }

      const assignedClasses: TeacherAssignedClass[] = dbAssignments.map((a) => {
        const cls = classMap.get(a.class_id);
        const students = studentsByClass.get(a.class_id) ?? [];
        return {
          id: a.class_id,
          schoolId: a.school_id,
          className: cls ? `Class ${cls.class_level}${cls.section_name || ''}` : 'Assigned Class',
          subject: a.subject_name,
          teacherUserId: session.userId,
          studentCount: students.length,
          students,
        };
      });
      return {
        isVerified: Boolean(memberRow?.active),
        assignedClasses,
      };
    }
  }

  return {
    isVerified: verifiedTeachers.has(session.userId),
    assignedClasses: teacherClasses.filter((c) => c.teacherUserId === session.userId),
  };
}

export async function getTeacherPortalData(
  session: SessionPayload,
  requestId: string,
  requestedClassId?: string,
) {
  const { isVerified, assignedClasses } = await resolveTeacherClassesAndVerification(session);

  if (requestedClassId) {
    const allowed = assignedClasses.some((c) => c.id === requestedClassId);
    if (!allowed) {
      throw new ForbiddenError('Access denied: you can view only your assigned classes.');
    }
  }

  const assignedClassIds = new Set(assignedClasses.map((c) => c.id));
  const localAssigned = teacherAssignments.filter((a) => assignedClassIds.has(a.classId));
  const mergedMap = new Map<string, TeacherAssignmentRecord>();

  if (isSupabaseAdminConfigured()) {
    let queriedOk = false;
    try {
      const res = await supabaseRestFetch<SupabaseTeacherReportRow[]>(
        'reports?select=id,owner_user_id,payload,created_at&scope=eq.teacher&order=created_at.desc&limit=500',
        { method: 'GET', useServiceRole: true },
      );
      if (res.status >= 200 && res.status < 300 && Array.isArray(res.data)) {
        queriedOk = true;
        for (const row of res.data) {
          if (row.payload?.kind !== 'teacher_assignment' || !row.payload.assignment) continue;
          const assignment = row.payload.assignment;
          if (assignedClassIds.has(assignment.classId)) {
            mergedMap.set(assignment.id, assignment);
          }
        }
      }
    } catch {
      // Fall through
    }
    if (!queriedOk) {
      assertLocalDevDatabaseFallback('Teacher assignments');
    }
  }

  for (const localItem of localAssigned) {
    if (!mergedMap.has(localItem.id)) {
      mergedMap.set(localItem.id, localItem);
    }
  }
  const assignments = Array.from(mergedMap.values());

  const reports: ChapterMistakeInsight[] = assignedClasses.map((cls) => ({
    chapterTitle:
      cls.subject === 'Mathematics'
        ? 'Algebra — Algebraic Identities'
        : 'Plant Kingdom & Photosynthesis',
    subject: cls.subject,
    className: cls.className,
    averageMasteryPercent: cls.subject === 'Mathematics' ? 76 : 80,
    commonMistake:
      cls.subject === 'Mathematics'
        ? 'Missing the middle 2ab term when expanding (a + b)^2'
        : 'Confusing chlorophyll light absorption with gas exchange at stomata',
    supportSuggestion:
      cls.subject === 'Mathematics'
        ? 'Assign 10-minute geometric area verification cards in Slow Learning Mode.'
        : 'Run a 5-question labelled diagram check before the weekly test.',
  }));

  logServerEvent('info', 'teacher.portal_loaded', {
    requestId,
    teacherUserId: session.userId,
    assignedClassCount: assignedClasses.length,
  });

  return {
    verified: isVerified,
    assignedClasses,
    assignments,
    reports,
  };
}

export async function createTeacherAssignment(
  session: SessionPayload,
  input: {
    classId: string;
    title: string;
    subject: string;
    dueDate: string;
    instructions: string;
  },
  requestId: string,
): Promise<TeacherAssignmentRecord> {
  const { assignedClasses } = await resolveTeacherClassesAndVerification(session);
  const targetClass = assignedClasses.find((c) => c.id === input.classId);
  if (!targetClass) {
    throw new ForbiddenError(
      'You can create assignments only for classes assigned to your account.',
    );
  }

  const assignmentId = randomUUID();
  const assignment: TeacherAssignmentRecord = {
    id: assignmentId,
    classId: targetClass.id,
    className: targetClass.className,
    subject: input.subject,
    title: input.title,
    dueDate: input.dueDate,
    instructions: input.instructions,
    createdByUserId: session.userId,
    submissions: targetClass.students.slice(0, 1).map((student) => ({
      id: `hw-sub-${randomUUID().slice(0, 6)}`,
      studentName: student.name,
      submittedAt: new Date().toISOString(),
      status: 'submitted',
    })),
  };

  let persisted = false;
  if (isSupabaseAdminConfigured()) {
    try {
      const profileReady = await ensureSupabaseUserProfile(session, requestId);
      if (profileReady) {
        const today = new Date().toISOString().slice(0, 10);
        const periodEnd = /^\d{4}-\d{2}-\d{2}$/.test(input.dueDate) ? input.dueDate : today;
        const res = await supabaseRestFetch('reports', {
          method: 'POST',
          useServiceRole: true,
          prefer: 'return=minimal',
          body: {
            id: assignmentId,
            scope: 'teacher',
            owner_user_id: session.userId,
            period_start: today,
            period_end: periodEnd,
            payload: { kind: 'teacher_assignment', assignment },
          },
        });
        if (res.status >= 200 && res.status < 300) {
          persisted = true;
        }
      }
    } catch {
      // Fall through
    }
    if (!persisted) {
      assertLocalDevDatabaseFallback('Teacher assignments');
    }
  }

  if (!persisted) {
    teacherAssignments.unshift(assignment);
  }

  logServerEvent('info', 'teacher.assignment_created', {
    requestId,
    assignmentId: assignment.id,
    classId: targetClass.id,
    teacherUserId: session.userId,
    persisted,
  });

  return assignment;
}

export async function reviewHomeworkSubmission(
  session: SessionPayload,
  assignmentId: string,
  input: {
    submissionId: string;
    teacherRemarks: string;
    status: 'reviewed' | 'needs_revision';
  },
  requestId: string,
): Promise<TeacherAssignmentRecord> {
  const { assignedClasses } = await resolveTeacherClassesAndVerification(session);

  if (isSupabaseAdminConfigured()) {
    let queriedOk = false;
    try {
      const lookup = await supabaseRestFetch<SupabaseTeacherReportRow[]>(
        `reports?select=id,owner_user_id,payload&id=eq.${encodeURIComponent(assignmentId)}&scope=eq.teacher&limit=1`,
        { method: 'GET', useServiceRole: true },
      );
      if (lookup.status >= 200 && lookup.status < 300 && Array.isArray(lookup.data)) {
        queriedOk = true;
        const row = lookup.data[0];
        if (row?.payload?.kind === 'teacher_assignment' && row.payload.assignment) {
          const assignment: TeacherAssignmentRecord = {
            ...row.payload.assignment,
            submissions: row.payload.assignment.submissions.map((s) => ({ ...s })),
          };
          if (!assignedClasses.some((c) => c.id === assignment.classId)) {
            throw new ForbiddenError('Cannot review submissions for an unassigned class.');
          }
          const submission = assignment.submissions.find((s) => s.id === input.submissionId);
          if (!submission) {
            throw new NotFoundError('Homework submission not found.');
          }
          submission.status = input.status;
          submission.teacherRemarks = input.teacherRemarks;

          const patchRes = await supabaseRestFetch(
            `reports?id=eq.${encodeURIComponent(assignmentId)}&scope=eq.teacher`,
            {
              method: 'PATCH',
              useServiceRole: true,
              prefer: 'return=minimal',
              body: { payload: { kind: 'teacher_assignment', assignment } },
            },
          );
          if (patchRes.status >= 200 && patchRes.status < 300) {
            logServerEvent('info', 'teacher.homework_reviewed', {
              requestId,
              assignmentId,
              submissionId: input.submissionId,
              teacherUserId: session.userId,
            });
            return assignment;
          }
          queriedOk = false;
        }
      }
    } catch (error) {
      if (error instanceof ForbiddenError || error instanceof NotFoundError) {
        throw error;
      }
    }
    if (!queriedOk) {
      assertLocalDevDatabaseFallback('Teacher assignments');
    }
  }

  const assignment = teacherAssignments.find((a) => a.id === assignmentId);
  if (!assignment) {
    throw new NotFoundError('Assignment not found.');
  }

  if (!assignedClasses.some((c) => c.id === assignment.classId)) {
    throw new ForbiddenError('Cannot review submissions for an unassigned class.');
  }

  const submission = assignment.submissions.find((s) => s.id === input.submissionId);
  if (!submission) {
    throw new NotFoundError('Homework submission not found.');
  }

  submission.status = input.status;
  submission.teacherRemarks = input.teacherRemarks;

  logServerEvent('info', 'teacher.homework_reviewed', {
    requestId,
    assignmentId,
    submissionId: input.submissionId,
    teacherUserId: session.userId,
  });

  return assignment;
}

export async function buildTeacherReportCsv(
  session: SessionPayload,
  requestId: string,
): Promise<string> {
  const data = await getTeacherPortalData(session, requestId);
  const header = 'Class,Subject,Student,RollNo,CompletionPercent,SupportFocus';
  const rows: string[] = [header];

  for (const cls of data.assignedClasses) {
    for (const student of cls.students) {
      const safe = (v: string | number) => `"${String(v).replaceAll('"', '""')}"`;
      rows.push(
        [
          safe(cls.className),
          safe(cls.subject),
          safe(student.name),
          safe(student.rollNo),
          student.completionPercent,
          safe(student.supportFocus),
        ].join(','),
      );
    }
  }

  return rows.join('\n');
}

export function resetLocalTeacherState(): void {
  verifiedTeachers.clear();
  teacherClasses.length = 0;
  teacherAssignments.length = 0;
  resetVerifiedSupabaseProfiles();
}
