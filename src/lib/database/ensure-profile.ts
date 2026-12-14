import { randomUUID } from 'crypto';
import { supabaseAuthFetch, supabaseRestFetch } from '@/lib/database/supabase';
import { logServerEvent } from '@/lib/security/logger';

const verifiedSupabaseProfileIds = new Set<string>();

export function resetVerifiedSupabaseProfiles(): void {
  verifiedSupabaseProfileIds.clear();
}

/**
 * Ensures a user's auth record and public.profiles row exist in Supabase
 * before inserting foreign-keyed rows (conversations, study_plans, exams, reports).
 */
export async function ensureSupabaseUserProfile(
  user: { userId: string; email?: string; fullName?: string },
  requestId: string,
): Promise<boolean> {
  if (verifiedSupabaseProfileIds.has(user.userId)) {
    return true;
  }

  const fallbackEmail = user.email ?? `${user.userId}@chuttimaster.local`;
  const fallbackName = user.fullName ?? 'Chutti Learner';

  try {
    const existing = await supabaseRestFetch<Array<{ id: string }>>(
      `profiles?select=id&id=eq.${encodeURIComponent(user.userId)}&limit=1`,
      { method: 'GET', useServiceRole: true },
    );

    if (
      existing.status >= 200 &&
      existing.status < 300 &&
      Array.isArray(existing.data) &&
      existing.data.length > 0
    ) {
      verifiedSupabaseProfileIds.add(user.userId);
      return true;
    }

    try {
      await supabaseAuthFetch('/admin/users', {
        method: 'POST',
        useServiceRole: true,
        body: {
          id: user.userId,
          email: fallbackEmail,
          password: `${randomUUID()}Aa1!`,
          email_confirm: true,
          user_metadata: { full_name: fallbackName },
        },
      });
    } catch {
      // Ignore if auth user already exists or admin auth creation is unavailable
    }

    const upsertRes = await supabaseRestFetch('profiles?on_conflict=id', {
      method: 'POST',
      useServiceRole: true,
      prefer: 'resolution=merge-duplicates,return=minimal',
      body: {
        id: user.userId,
        full_name: fallbackName,
        email: fallbackEmail,
      },
    });

    if (upsertRes.status >= 200 && upsertRes.status < 300) {
      verifiedSupabaseProfileIds.add(user.userId);
      return true;
    }

    logServerEvent('warn', 'supabase.profile_sync_failed', {
      requestId,
      userId: user.userId,
      status: upsertRes.status,
    });
    return false;
  } catch (error) {
    logServerEvent('warn', 'supabase.profile_sync_failed', {
      requestId,
      userId: user.userId,
      message: error instanceof Error ? error.message : 'Profile sync error',
    });
    return false;
  }
}
