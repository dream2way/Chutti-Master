import type { SessionPayload } from '@/lib/auth/session';
import { isSupabaseAdminConfigured } from '@/config/env';
import {
  assertLocalDevDatabaseFallback,
  supabaseRestFetch,
} from '@/lib/database/supabase';
import { ForbiddenError } from '@/lib/security/api-response';
import { logServerEvent } from '@/lib/security/logger';
import {
  getEligibleSubjectsForProfile,
  getStudentProfileForViewer,
} from '@/modules/users/profile-service';

export interface StudentProgressSnapshot {
  studentUserId: string;
  lessonsCompletedCount: number;
  practiceSessionsCount: number;
  badgesCount: number;
  streakDays: number;
  completedChapterIds: string[];
  subjects: Array<{
    id: string;
    name: string;
    icon: string;
    chaptersTotal: number;
    chaptersCompleted: number;
    progressPercent: number;
    needsSupportTopic?: string;
  }>;
  supportTopics: Array<{
    subjectId: string;
    subjectName: string;
    icon: string;
    topic: string;
  }>;
  badges: Array<{
    id: string;
    title: string;
    description: string;
    unlocked: boolean;
  }>;
}

const completedChaptersByStudent = new Map<string, Set<string>>();
const practiceSessionsByStudent = new Map<string, number>();

function ensureSeededProgress(studentUserId: string): Set<string> {
  const existing = completedChaptersByStudent.get(studentUserId);
  if (existing) return existing;

  const initial = new Set<string>(['m1', 'm2', 's1', 's2', 't1', 'e1', 'so1', 'c1']);
  completedChaptersByStudent.set(studentUserId, initial);
  if (!practiceSessionsByStudent.has(studentUserId)) {
    practiceSessionsByStudent.set(studentUserId, 16);
  }
  return initial;
}

export async function getStudentProgressSnapshot(
  targetStudentId: string,
  viewer: SessionPayload,
  requestId: string,
): Promise<StudentProgressSnapshot> {
  if (viewer.userId !== targetStudentId && !viewer.roles.includes('super_admin')) {
    throw new ForbiddenError('You can view only your own learning progress here.');
  }

  if (!isSupabaseAdminConfigured()) {
    assertLocalDevDatabaseFallback('Learning progress');
  }
  const completedSet = ensureSeededProgress(targetStudentId);
  if (isSupabaseAdminConfigured()) {
    const res = await supabaseRestFetch<Array<{ chapter_id: string; progress_percent: number }>>(
      `lesson_progress?select=chapter_id,progress_percent&student_user_id=eq.${encodeURIComponent(targetStudentId)}`,
      { method: 'GET', useServiceRole: true },
    );
    if (Array.isArray(res.data)) {
      for (const row of res.data) {
        if (row.progress_percent >= 100) {
          completedSet.add(row.chapter_id);
        }
      }
    }
  }
  const profileData = await getStudentProfileForViewer(targetStudentId, viewer, requestId);
  const curriculum = getEligibleSubjectsForProfile(profileData.profile);

  const subjects = curriculum.subjects.map((sub) => {
    const baseCompleted = sub.chapters.filter((ch) => ch.completed || completedSet.has(ch.id)).length;
    const total = Math.max(sub.chaptersTotal, sub.chapters.length, 1);
    const completed = Math.min(total, Math.max(baseCompleted, sub.chaptersCompleted));
    const progressPercent = Math.min(100, Math.round((completed / total) * 100));
    return {
      id: sub.id,
      name: sub.name,
      icon: sub.icon,
      chaptersTotal: total,
      chaptersCompleted: completed,
      progressPercent,
      needsSupportTopic: sub.needsSupportTopic,
    };
  });

  const supportTopics = subjects
    .filter((s) => Boolean(s.needsSupportTopic))
    .map((s) => ({
      subjectId: s.id,
      subjectName: s.name,
      icon: s.icon,
      topic: s.needsSupportTopic!,
    }));

  const lessonsCompletedCount = subjects.reduce((sum, s) => sum + s.chaptersCompleted, 0);
  const practiceSessionsCount = practiceSessionsByStudent.get(targetStudentId) ?? 16;

  const badges = [
    {
      id: 'badge-first-step',
      title: 'Curious Questioner',
      description: 'Asked step-by-step doubts with the AI Teacher',
      unlocked: true,
    },
    {
      id: 'badge-steady-5',
      title: '5-Day Study Rhythm',
      description: 'Maintained a calm daily learning streak',
      unlocked: true,
    },
    {
      id: 'badge-chapter-master',
      title: 'Chapter Finisher',
      description: 'Completed 10+ textbook chapters across subjects',
      unlocked: lessonsCompletedCount >= 10,
    },
  ];

  return {
    studentUserId: targetStudentId,
    lessonsCompletedCount,
    practiceSessionsCount,
    badgesCount: badges.filter((b) => b.unlocked).length,
    streakDays: 5,
    completedChapterIds: Array.from(completedSet),
    subjects,
    supportTopics,
    badges,
  };
}

export async function toggleLessonCompletion(
  viewer: SessionPayload,
  input: { chapterId: string; completed: boolean },
  requestId: string,
): Promise<StudentProgressSnapshot> {
  if (isSupabaseAdminConfigured()) {
    await supabaseRestFetch('lesson_progress', {
      method: 'POST',
      useServiceRole: true,
      prefer: 'resolution=merge-duplicates',
      body: {
        student_user_id: viewer.userId,
        chapter_id: input.chapterId,
        progress_percent: input.completed ? 100 : 25,
        last_studied_at: new Date().toISOString(),
      },
    }).catch(() => undefined);
  } else {
    assertLocalDevDatabaseFallback('Learning progress');
  }

  const completedSet = ensureSeededProgress(viewer.userId);
  if (input.completed) {
    completedSet.add(input.chapterId);
  } else {
    completedSet.delete(input.chapterId);
  }

  logServerEvent('info', 'learning.chapter_progress_updated', {
    requestId,
    studentUserId: viewer.userId,
    chapterId: input.chapterId,
    completed: input.completed,
  });

  return getStudentProgressSnapshot(viewer.userId, viewer, requestId);
}

export function resetLocalProgressState(): void {
  completedChaptersByStudent.clear();
  practiceSessionsByStudent.clear();
}
