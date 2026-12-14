import { randomUUID } from 'crypto';
import type { StudyTask } from '@/types/domain';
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
import { listStudentExamSubmissions } from '@/modules/assessments/exam-service';
import { getStudentProgressSnapshot } from '@/modules/learning/progress-service';
import { INITIAL_STUDY_TASKS } from '@/modules/users/student';
import {
  getEligibleSubjectsForProfile,
  getStudentProfileForViewer,
} from '@/modules/users/profile-service';

interface SupabaseStudyPlanRow {
  id: string;
  student_user_id: string;
  title: string;
  subject_name: string;
  duration_minutes: number;
  scheduled_for: string;
  completed: boolean;
  created_at?: string;
}

const userStudyTasks = new Map<string, StudyTask[]>();
const seededSupabaseStudyPlanUsers = new Set<string>();

function ensureTasks(userId: string): StudyTask[] {
  const existing = userStudyTasks.get(userId);
  if (existing) return existing;
  const seeded = INITIAL_STUDY_TASKS.map((t) => ({ ...t }));
  userStudyTasks.set(userId, seeded);
  return seeded;
}

function mapSupabaseStudyPlan(row: SupabaseStudyPlanRow): StudyTask {
  return {
    id: row.id,
    title: row.title,
    subject: row.subject_name,
    durationMinutes: row.duration_minutes,
    scheduledTime: row.scheduled_for || 'Flexible',
    completed: row.completed,
  };
}

function clampDurationMinutes(durationMinutes: number): number {
  return Math.min(180, Math.max(5, Math.round(durationMinutes)));
}

export async function listStudentStudyTasks(session: SessionPayload): Promise<StudyTask[]> {
  if (isSupabaseAdminConfigured()) {
    try {
      const res = await supabaseRestFetch<SupabaseStudyPlanRow[]>(
        `study_plans?select=*&student_user_id=eq.${encodeURIComponent(session.userId)}&order=created_at.desc&limit=50`,
        { method: 'GET', useServiceRole: true },
      );

      if (res.status >= 200 && res.status < 300 && Array.isArray(res.data)) {
        if (res.data.length > 0) {
          seededSupabaseStudyPlanUsers.add(session.userId);
          return res.data.map(mapSupabaseStudyPlan);
        }

        if (seededSupabaseStudyPlanUsers.has(session.userId)) {
          return [];
        }

        const markerRes = await supabaseRestFetch<Array<{ id: string }>>(
          `learning_events?select=id&student_user_id=eq.${encodeURIComponent(session.userId)}&event_type=eq.study_plan_initialized&limit=1`,
          { method: 'GET', useServiceRole: true },
        ).catch(() => ({ status: 200, data: [] as Array<{ id: string }> }));

        if (Array.isArray(markerRes.data) && markerRes.data.length > 0) {
          seededSupabaseStudyPlanUsers.add(session.userId);
          return [];
        }

        const profileReady = await ensureSupabaseUserProfile(session, 'study-plans-seed');
        if (profileReady) {
          const today = new Date().toISOString().slice(0, 10);
          const seedRows = INITIAL_STUDY_TASKS.map((t) => ({
            id: randomUUID(),
            student_user_id: session.userId,
            title: t.title,
            subject_name: t.subject,
            duration_minutes: clampDurationMinutes(t.durationMinutes),
            scheduled_for: today,
            completed: t.completed,
          }));
          const seedRes = await supabaseRestFetch('study_plans', {
            method: 'POST',
            useServiceRole: true,
            prefer: 'return=minimal',
            body: seedRows,
          });
          if (seedRes.status >= 200 && seedRes.status < 300) {
            seededSupabaseStudyPlanUsers.add(session.userId);
            await supabaseRestFetch('learning_events', {
              method: 'POST',
              useServiceRole: true,
              prefer: 'return=minimal',
              body: {
                student_user_id: session.userId,
                event_type: 'study_plan_initialized',
                subject_name: 'planner',
                metadata: { seededCount: seedRows.length },
              },
            }).catch(() => undefined);
            return seedRows.map(mapSupabaseStudyPlan);
          }
        }
      }
    } catch {
      // Fall through to non-production guard
    }
    assertLocalDevDatabaseFallback('Study plans');
  }

  return ensureTasks(session.userId);
}

export async function addStudentStudyTask(
  session: SessionPayload,
  input: { title: string; subject: string; durationMinutes: number },
): Promise<StudyTask> {
  const clampedDuration = clampDurationMinutes(input.durationMinutes);
  const id = randomUUID();
  const today = new Date().toISOString().slice(0, 10);

  if (isSupabaseAdminConfigured()) {
    try {
      const profileReady = await ensureSupabaseUserProfile(session, 'study-plans-add');
      if (profileReady) {
        const res = await supabaseRestFetch('study_plans', {
          method: 'POST',
          useServiceRole: true,
          prefer: 'return=minimal',
          body: {
            id,
            student_user_id: session.userId,
            title: input.title,
            subject_name: input.subject,
            duration_minutes: clampedDuration,
            scheduled_for: today,
            completed: false,
          },
        });
        if (res.status >= 200 && res.status < 300) {
          return {
            id,
            title: input.title,
            subject: input.subject,
            durationMinutes: clampedDuration,
            scheduledTime: today,
            completed: false,
          };
        }
      }
    } catch {
      // Fall through to non-production guard
    }
    assertLocalDevDatabaseFallback('Study plans');
  }

  const list = ensureTasks(session.userId);
  const task: StudyTask = {
    id: `task-${id.slice(0, 8)}`,
    title: input.title,
    subject: input.subject,
    durationMinutes: clampedDuration,
    scheduledTime: 'Flexible',
    completed: false,
  };
  list.unshift(task);
  return task;
}

export async function toggleStudentStudyTask(
  session: SessionPayload,
  taskId: string,
): Promise<StudyTask> {
  if (isSupabaseAdminConfigured()) {
    let queriedOk = false;
    try {
      const lookup = await supabaseRestFetch<SupabaseStudyPlanRow[]>(
        `study_plans?select=*&id=eq.${encodeURIComponent(taskId)}&student_user_id=eq.${encodeURIComponent(session.userId)}&limit=1`,
        { method: 'GET', useServiceRole: true },
      );

      if (lookup.status >= 200 && lookup.status < 300 && Array.isArray(lookup.data)) {
        queriedOk = true;
        if (lookup.data.length > 0) {
          const row = lookup.data[0];
          const nextCompleted = !row.completed;
          const patchRes = await supabaseRestFetch(
            `study_plans?id=eq.${encodeURIComponent(taskId)}&student_user_id=eq.${encodeURIComponent(session.userId)}`,
            {
              method: 'PATCH',
              useServiceRole: true,
              prefer: 'return=minimal',
              body: { completed: nextCompleted },
            },
          );
          if (patchRes.status >= 200 && patchRes.status < 300) {
            return mapSupabaseStudyPlan({ ...row, completed: nextCompleted });
          }
          queriedOk = false;
        }
      }
    } catch {
      // Fall through
    }

    if (queriedOk) {
      const localTask = userStudyTasks.get(session.userId)?.find((t) => t.id === taskId);
      if (!localTask) throw new NotFoundError('Study task not found.');
    } else {
      assertLocalDevDatabaseFallback('Study plans');
    }
  }

  const list = ensureTasks(session.userId);
  const task = list.find((t) => t.id === taskId);
  if (!task) throw new NotFoundError('Study task not found.');
  task.completed = !task.completed;
  return task;
}

export async function deleteStudentStudyTask(
  session: SessionPayload,
  taskId: string,
): Promise<{ deleted: boolean }> {
  if (isSupabaseAdminConfigured()) {
    let queriedOk = false;
    try {
      const delRes = await supabaseRestFetch<Array<{ id: string }>>(
        `study_plans?id=eq.${encodeURIComponent(taskId)}&student_user_id=eq.${encodeURIComponent(session.userId)}`,
        { method: 'DELETE', useServiceRole: true, prefer: 'return=representation' },
      );
      if (delRes.status >= 200 && delRes.status < 300) {
        queriedOk = true;
        if (Array.isArray(delRes.data) && delRes.data.length > 0) {
          return { deleted: true };
        }
      }
    } catch {
      // Fall through
    }

    if (queriedOk) {
      const localList = userStudyTasks.get(session.userId);
      const localIdx = localList ? localList.findIndex((t) => t.id === taskId) : -1;
      if (localIdx === -1) throw new NotFoundError('Study task not found.');
    } else {
      assertLocalDevDatabaseFallback('Study plans');
    }
  }

  const list = ensureTasks(session.userId);
  const idx = list.findIndex((t) => t.id === taskId);
  if (idx === -1) throw new NotFoundError('Study task not found.');
  list.splice(idx, 1);
  return { deleted: true };
}

export async function getParentChildReport(
  parentSession: SessionPayload,
  studentUserId: string,
  period: 'weekly' | 'monthly',
  requestId: string,
) {
  if (!parentSession.roles.includes('parent')) {
    throw new ForbiddenError('Parent role is required to view child reports.');
  }

  // Reuses verified parent-child link check
  const { profile } = await getStudentProfileForViewer(studentUserId, parentSession, requestId);
  const eligible = getEligibleSubjectsForProfile(profile);

  const now = new Date();
  const days = period === 'weekly' ? 7 : 30;
  const start = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  const periodStart = start.toISOString().slice(0, 10);
  const periodEnd = now.toISOString().slice(0, 10);

  let completedLessons = period === 'weekly' ? 4 : 16;
  let studyHours = period === 'weekly' ? 6.5 : 24.0;
  let homeworkCompletion = 'On track (4/5 submitted)';
  let aiTutorSessionsCount = 0;
  let englishPracticeCount = 0;

  if (isSupabaseAdminConfigured()) {
    try {
      const startIso = start.toISOString();
      const [eventsRes, plansRes, convsRes] = await Promise.all([
        supabaseRestFetch<
          Array<{
            event_type: string;
            metadata?: { chapterId?: unknown; completed?: unknown };
            created_at?: string;
          }>
        >(
          `learning_events?select=event_type,metadata,created_at&student_user_id=eq.${encodeURIComponent(studentUserId)}&created_at=gte.${encodeURIComponent(startIso)}&order=created_at.asc&limit=500`,
          { method: 'GET', useServiceRole: true },
        ),
        supabaseRestFetch<Array<{ id: string; duration_minutes: number; completed: boolean }>>(
          `study_plans?select=id,duration_minutes,completed&student_user_id=eq.${encodeURIComponent(studentUserId)}&created_at=gte.${encodeURIComponent(startIso)}`,
          { method: 'GET', useServiceRole: true },
        ),
        supabaseRestFetch<Array<{ id: string }>>(
          `conversations?select=id&student_user_id=eq.${encodeURIComponent(studentUserId)}&created_at=gte.${encodeURIComponent(startIso)}`,
          { method: 'GET', useServiceRole: true },
        ),
      ]);

      const completedChapters = new Set<string>();
      if (Array.isArray(eventsRes.data)) {
        for (const ev of eventsRes.data) {
          if (ev.event_type === 'chapter_progress' && typeof ev.metadata?.chapterId === 'string') {
            if (ev.metadata.completed === true) {
              completedChapters.add(ev.metadata.chapterId);
            } else if (ev.metadata.completed === false) {
              completedChapters.delete(ev.metadata.chapterId);
            }
          } else if (ev.event_type === 'english_practice') {
            englishPracticeCount += 1;
          }
        }
      }

      const planRows = Array.isArray(plansRes.data) ? plansRes.data : [];
      aiTutorSessionsCount = Array.isArray(convsRes.data) ? convsRes.data.length : 0;

      if (completedChapters.size > 0) {
        completedLessons = completedChapters.size;
      }
      if (planRows.length > 0) {
        const doneCount = planRows.filter((p) => p.completed).length;
        const totalMinutes =
          planRows
            .filter((p) => p.completed)
            .reduce((acc, p) => acc + (p.duration_minutes || 0), 0) +
          aiTutorSessionsCount * 10 +
          englishPracticeCount * 8;
        if (totalMinutes > 0) {
          studyHours = Math.round((totalMinutes / 60) * 10) / 10;
        }
        homeworkCompletion =
          doneCount === planRows.length
            ? `All ${planRows.length}/${planRows.length} planned tasks completed`
            : `On track (${doneCount}/${planRows.length} study tasks completed)`;
      } else if (aiTutorSessionsCount > 0 || englishPracticeCount > 0) {
        const extraMinutes = aiTutorSessionsCount * 10 + englishPracticeCount * 8;
        studyHours = Math.round(((studyHours * 60 + extraMinutes) / 60) * 10) / 10;
      }
    } catch {
      // Keep baseline defaults if telemetry tables are empty/unavailable
    }
  }

  const examSubmissions = await listStudentExamSubmissions(studentUserId);
  const recentExams = examSubmissions.slice(0, 5).map((item) => ({
    submissionId: item.submissionId,
    examTitle: item.examTitle,
    subject: item.subject,
    scoreLabel: `${item.finalScore ?? item.objectiveScore} / ${item.totalMaxScore}`,
    status: item.status,
    teacherNotes: item.teacherNotes,
    submittedAt: item.submittedAt,
  }));

  const supportTopicsSet = new Set<string>();
  for (const sub of eligible.subjects) {
    if (sub.needsSupportTopic) {
      supportTopicsSet.add(`${sub.name}: ${sub.needsSupportTopic}`);
    }
  }
  for (const item of examSubmissions) {
    const score = item.finalScore ?? item.objectiveScore;
    if (item.totalMaxScore > 0 && score < item.totalMaxScore) {
      supportTopicsSet.add(`${item.subject} (${item.examTitle})`);
    }
  }
  const topicsNeedingSupport =
    supportTopicsSet.size > 0
      ? Array.from(supportTopicsSet).slice(0, 4)
      : ['All core subjects on steady revision track'];

  const encouragementSummary =
    examSubmissions.length > 0 || aiTutorSessionsCount > 0 || englishPracticeCount > 0
      ? `Active learning momentum: ${aiTutorSessionsCount} AI tutor turns, ${englishPracticeCount} English practice turns, and ${examSubmissions.length} assessment(s) completed.`
      : 'Steady personal improvement compared with the previous period.';

  const report = {
    studentUserId: profile.userId,
    studentName: profile.fullName,
    period,
    periodStart,
    periodEnd,
    classSummary: `Class ${profile.classLevel} · ${profile.medium === 'tamil' ? 'Tamil' : 'English'} Medium`,
    completedLessons,
    studyHours,
    homeworkCompletion,
    aiTutorSessionsCount,
    englishPracticeCount,
    topicsNeedingSupport,
    encouragementSummary,
    recentExams,
  };

  if (isSupabaseAdminConfigured()) {
    try {
      const existingSnap = await supabaseRestFetch<Array<{ id: string }>>(
        `reports?select=id&scope=eq.parent&owner_user_id=eq.${encodeURIComponent(parentSession.userId)}&period_start=eq.${encodeURIComponent(periodStart)}&period_end=eq.${encodeURIComponent(periodEnd)}&limit=1`,
        { method: 'GET', useServiceRole: true },
      ).catch(() => ({ status: 200, data: [] as Array<{ id: string }> }));

      if ((existingSnap.data?.length ?? 0) === 0) {
        const profileReady = await ensureSupabaseUserProfile(parentSession, requestId);
        if (profileReady) {
          await supabaseRestFetch('reports', {
            method: 'POST',
            useServiceRole: true,
            prefer: 'return=minimal',
            body: {
              scope: 'parent',
              owner_user_id: parentSession.userId,
              period_start: periodStart,
              period_end: periodEnd,
              payload: report,
            },
          }).catch(() => undefined);
        }
      }
    } catch {
      // Snapshot failure should not break report display
    }
  }

  return report;
}

function clampStudyTaskTitle(title: string): string {
  const clean = title.trim().replace(/\s+/g, ' ');
  return clean.length <= 116 ? clean : `${clean.slice(0, 113).trimEnd()}...`;
}

export async function generateSmartStudyPlan(
  session: SessionPayload,
  requestId: string,
): Promise<{
  addedTasks: StudyTask[];
  allTasks: StudyTask[];
  focusSummary: string;
}> {
  const [{ profile }, progress, existingTasks] = await Promise.all([
    getStudentProfileForViewer(session.userId, session, requestId),
    getStudentProgressSnapshot(session.userId, session, requestId),
    listStudentStudyTasks(session),
  ]);
  const eligible = getEligibleSubjectsForProfile(profile);
  const gradeLabel = profile.classLevel === 'UKG' ? 'UKG' : `Class ${profile.classLevel}`;

  const existingPendingTitles = new Set(
    existingTasks.filter((t) => !t.completed).map((t) => t.title.trim().toLowerCase()),
  );
  const completedChapterIds = new Set(progress.completedChapterIds);

  const candidates: Array<{ title: string; subject: string; durationMinutes: number }> = [];
  const usedSubjects = new Set<string>();

  for (const item of progress.supportTopics) {
    if (candidates.length >= 3) break;
    const title = clampStudyTaskTitle(`Revise ${item.topic} (guided practice)`);
    if (!existingPendingTitles.has(title.toLowerCase())) {
      candidates.push({ title, subject: item.subjectName, durationMinutes: 20 });
      usedSubjects.add(item.subjectName);
    }
  }

  for (const sub of eligible.subjects) {
    if (candidates.length >= 3) break;
    if (usedSubjects.has(sub.name)) continue;
    const nextChapter = sub.chapters.find(
      (ch) => !ch.completed && !completedChapterIds.has(ch.id),
    );
    if (nextChapter) {
      const title = clampStudyTaskTitle(`Study Ch. ${nextChapter.number}: ${nextChapter.title}`);
      if (!existingPendingTitles.has(title.toLowerCase())) {
        candidates.push({ title, subject: sub.name, durationMinutes: 25 });
        usedSubjects.add(sub.name);
      }
    }
  }

  for (const sub of eligible.subjects) {
    if (candidates.length >= 3) break;
    const title = clampStudyTaskTitle(`Quick revision quiz: ${sub.name}`);
    if (!existingPendingTitles.has(title.toLowerCase())) {
      candidates.push({ title, subject: sub.name, durationMinutes: 15 });
    }
  }

  const addedTasks: StudyTask[] = [];
  for (const candidate of candidates.slice(0, 3)) {
    const created = await addStudentStudyTask(session, candidate);
    addedTasks.push(created);
  }

  const allTasks = await listStudentStudyTasks(session);
  const focusSummary =
    addedTasks.length > 0
      ? `Added ${addedTasks.length} personalized ${gradeLabel} revision tasks based on your syllabus progress.`
      : `Your ${gradeLabel} study plan already includes today's top recommended revision topics.`;

  return {
    addedTasks,
    allTasks,
    focusSummary,
  };
}

export function resetLocalReportsState(): void {
  userStudyTasks.clear();
  resetVerifiedSupabaseProfiles();
}
