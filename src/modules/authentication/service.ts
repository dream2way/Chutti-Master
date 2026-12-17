import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'crypto';
import type { UserRole } from '@/types/domain';
import { ROLE_PORTAL_META } from '@/config/navigation';
import { getServerEnv, isSupabaseAdminConfigured, isSupabaseAuthConfigured } from '@/config/env';
import type { SessionPayload } from '@/lib/auth/session';
import {
  supabaseAuthFetch,
  supabaseRestFetch,
  type SupabaseAuthSessionResponse,
} from '@/lib/database/supabase';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  ServiceUnavailableError,
  UnauthorizedError,
} from '@/lib/security/api-response';
import { logServerEvent } from '@/lib/security/logger';

export const SELF_REGISTRATION_ROLES = new Set<UserRole>([
  'student',
  'parent',
  'teacher',
  'school_admin',
]);

export interface AuthenticatedAccount {
  userId: string;
  email: string;
  fullName: string;
  roles: UserRole[];
  homeHref: string;
  provider: 'supabase' | 'local_dev';
  supabaseAccessToken?: string;
  verificationRequired?: boolean;
}

interface LocalDevAccount {
  userId: string;
  email: string;
  fullName: string;
  passwordHash: string;
  roles: UserRole[];
  guardianConsent: boolean;
}

function hashPassword(password: string): string {
  const salt = 'chutti-dev-salt';
  return scryptSync(password, salt, 32).toString('hex');
}

function verifyPassword(password: string, storedHash: string): boolean {
  const computed = Buffer.from(hashPassword(password), 'hex');
  const stored = Buffer.from(storedHash, 'hex');
  if (computed.length !== stored.length) return false;
  return timingSafeEqual(computed, stored);
}

const localDevUsers = new Map<string, LocalDevAccount>();
const localDevAuditTrail: Array<{
  actorUserId: string;
  action: string;
  resourceType: string;
  resourceId: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}> = [];

function seedLocalDevAccounts(): void {
  if (localDevUsers.size > 0) return;

  const demoPasswordHash = hashPassword('ChuttiDemo@2026');
  const seeds: LocalDevAccount[] = [
    {
      userId: '00000000-0000-4000-8000-000000000001',
      email: 'student@chuttimaster.local',
      fullName: 'Ananya K. (Demo Student)',
      passwordHash: demoPasswordHash,
      roles: ['student'],
      guardianConsent: true,
    },
    {
      userId: '00000000-0000-4000-8000-000000000010',
      email: 'tamil10.student@chuttimaster.local',
      fullName: 'Arjun T. (Class 10 Tamil Student)',
      passwordHash: demoPasswordHash,
      roles: ['student'],
      guardianConsent: true,
    },
    {
      userId: '00000000-0000-4000-8000-000000000013',
      email: 'tamil1.student@chuttimaster.local',
      fullName: 'Iniya M. (Class 1 Tamil Student)',
      passwordHash: demoPasswordHash,
      roles: ['student'],
      guardianConsent: true,
    },
    {
      userId: '00000000-0000-4000-8000-000000000002',
      email: 'parent@chuttimaster.local',
      fullName: 'Kavitha K. (Demo Parent)',
      passwordHash: demoPasswordHash,
      roles: ['parent'],
      guardianConsent: true,
    },
    {
      userId: '00000000-0000-4000-8000-000000000003',
      email: 'teacher@chuttimaster.local',
      fullName: 'Meenakshi R. (Demo Teacher)',
      passwordHash: demoPasswordHash,
      roles: ['teacher'],
      guardianConsent: true,
    },
    {
      userId: '00000000-0000-4000-8000-000000000004',
      email: 'principal@chuttimaster.local',
      fullName: 'Dr. Sundar V. (Demo Principal)',
      passwordHash: demoPasswordHash,
      roles: ['principal'],
      guardianConsent: true,
    },
    {
      userId: '00000000-0000-4000-8000-000000000005',
      email: 'reviewer@chuttimaster.local',
      fullName: 'Arul M. (Curriculum Reviewer)',
      passwordHash: demoPasswordHash,
      roles: ['curriculum_reviewer'],
      guardianConsent: true,
    },
    {
      userId: '00000000-0000-4000-8000-000000000006',
      email: 'admin@chuttimaster.local',
      fullName: 'Platform Admin (Demo)',
      passwordHash: demoPasswordHash,
      roles: ['super_admin'],
      guardianConsent: true,
    },
  ];

  for (const acc of seeds) {
    localDevUsers.set(acc.email, acc);
  }
}

export function resolveHomeHref(roles: readonly UserRole[]): string {
  const priority: UserRole[] = [
    'super_admin',
    'curriculum_reviewer',
    'principal',
    'school_admin',
    'teacher',
    'parent',
    'student',
  ];
  for (const role of priority) {
    if (roles.includes(role)) {
      return ROLE_PORTAL_META[role].homeHref;
    }
  }
  return '/student';
}

function assertLocalDevAllowed(): void {
  const env = getServerEnv();
  if (env.nodeEnv === 'production') {
    throw new ServiceUnavailableError(
      'Authentication provider is not configured for production.',
    );
  }
}

async function writeAuditEntry(entry: {
  actorUserId: string;
  action: string;
  resourceType: string;
  resourceId: string;
  metadata?: Record<string, unknown>;
  requestId: string;
}): Promise<void> {
  if (isSupabaseAdminConfigured()) {
    await supabaseRestFetch('audit_logs', {
      method: 'POST',
      useServiceRole: true,
      body: {
        actor_user_id: entry.actorUserId,
        action: entry.action,
        resource_type: entry.resourceType,
        resource_id: entry.resourceId,
        metadata: entry.metadata ?? {},
      },
    }).catch((err) => {
      logServerEvent('warn', 'audit.write_failed', {
        requestId: entry.requestId,
        message: err instanceof Error ? err.message : 'Unknown error',
      });
    });
    return;
  }

  localDevAuditTrail.push({
    actorUserId: entry.actorUserId,
    action: entry.action,
    resourceType: entry.resourceType,
    resourceId: entry.resourceId,
    metadata: entry.metadata ?? {},
    createdAt: new Date().toISOString(),
  });
}

export function getLocalDevAuditTrail() {
  return [...localDevAuditTrail];
}

export function listLocalDevAccounts(): Array<{
  userId: string;
  email: string;
  fullName: string;
  roles: UserRole[];
}> {
  assertLocalDevAllowed();
  seedLocalDevAccounts();
  return Array.from(localDevUsers.values()).map((u) => ({
    userId: u.userId,
    email: u.email,
    fullName: u.fullName,
    roles: [...u.roles],
  }));
}

export function updateLocalDevAccountRole(
  userId: string,
  role: UserRole,
  action: 'grant' | 'revoke',
): { userId: string; email: string; fullName: string; roles: UserRole[] } | null {
  assertLocalDevAllowed();
  seedLocalDevAccounts();
  const target = Array.from(localDevUsers.values()).find((u) => u.userId === userId);
  if (!target) return null;
  if (action === 'grant') {
    if (!target.roles.includes(role)) {
      target.roles.push(role);
    }
  } else {
    target.roles = target.roles.filter((r) => r !== role);
  }
  return {
    userId: target.userId,
    email: target.email,
    fullName: target.fullName,
    roles: [...target.roles],
  };
}

export async function registerAccount(
  input: {
    fullName: string;
    email: string;
    role: string;
    password: string;
    guardianConsent: boolean;
  },
  requestId: string,
): Promise<AuthenticatedAccount> {
  if (!SELF_REGISTRATION_ROLES.has(input.role as UserRole)) {
    throw new ForbiddenError(
      'This role cannot be self-assigned. Principal, Curriculum Reviewer, and Super Admin accounts require invitation.',
    );
  }
  const role = input.role as UserRole;

  if (role === 'student' && !input.guardianConsent) {
    throw new BadRequestError(
      'Student accounts require verified parent/guardian consent before activation.',
    );
  }

  const normalizedEmail = input.email.trim().toLowerCase();

  if (isSupabaseAuthConfigured()) {
    const signupRes = await supabaseAuthFetch<
      SupabaseAuthSessionResponse & { msg?: string; error_description?: string }
    >('/signup', {
      method: 'POST',
      body: {
        email: normalizedEmail,
        password: input.password,
        data: { full_name: input.fullName },
      },
    });

    if (signupRes.status >= 400 || !signupRes.data.user?.id) {
      const msg = signupRes.data.msg || signupRes.data.error_description || 'Registration failed.';
      if (signupRes.status === 422 || msg.toLowerCase().includes('already')) {
        throw new ConflictError('An account with this email already exists.');
      }
      throw new BadRequestError(msg);
    }

    const userId = signupRes.data.user.id;
    if (isSupabaseAdminConfigured()) {
      const profileRes = await supabaseRestFetch('profiles?on_conflict=id', {
        method: 'POST',
        useServiceRole: true,
        prefer: 'resolution=merge-duplicates',
        body: {
          id: userId,
          full_name: input.fullName,
          email: normalizedEmail,
        },
      });
      if (profileRes.status >= 400) {
        throw new ServiceUnavailableError('Unable to provision account profile in database.');
      }

      const roleRes = await supabaseRestFetch('user_roles?on_conflict=user_id,role', {
        method: 'POST',
        useServiceRole: true,
        prefer: 'resolution=ignore-duplicates',
        body: {
          user_id: userId,
          role,
        },
      });
      if (roleRes.status >= 400) {
        throw new ServiceUnavailableError('Unable to assign account role in database.');
      }

      if (role === 'student') {
        const spRes = await supabaseRestFetch('student_profiles?on_conflict=user_id', {
          method: 'POST',
          useServiceRole: true,
          prefer: 'resolution=ignore-duplicates',
          body: {
            user_id: userId,
            board_code: 'TN_STATE',
            academic_year: '2026-27',
            class_level: '8',
            medium: 'english',
          },
        });
        if (spRes.status >= 400) {
          throw new ServiceUnavailableError('Unable to initialize student curriculum profile.');
        }

        const consentRes = await supabaseRestFetch('consent_records', {
          method: 'POST',
          useServiceRole: true,
          body: {
            student_user_id: userId,
            consent_type: 'student_registration_guardian_attestation',
            granted: true,
            granted_at: new Date().toISOString(),
          },
        });
        if (consentRes.status >= 400) {
          throw new ServiceUnavailableError('Unable to persist guardian consent record.');
        }
      }
    }

    await writeAuditEntry({
      actorUserId: userId,
      action: 'auth.register',
      resourceType: 'user',
      resourceId: userId,
      metadata: { role, guardianConsent: input.guardianConsent },
      requestId,
    });

    const verificationRequired = !signupRes.data.access_token;
    return {
      userId,
      email: normalizedEmail,
      fullName: input.fullName,
      roles: [role],
      homeHref: resolveHomeHref([role]),
      provider: 'supabase',
      supabaseAccessToken: signupRes.data.access_token,
      verificationRequired,
    };
  }

  // Non-production local dev fallback when Supabase env vars are not yet configured
  assertLocalDevAllowed();
  seedLocalDevAccounts();

  if (localDevUsers.has(normalizedEmail)) {
    throw new ConflictError('An account with this email already exists.');
  }

  const userId = randomUUID();
  const created: LocalDevAccount = {
    userId,
    email: normalizedEmail,
    fullName: input.fullName,
    passwordHash: hashPassword(input.password),
    roles: [role],
    guardianConsent: input.guardianConsent,
  };
  localDevUsers.set(normalizedEmail, created);

  await writeAuditEntry({
    actorUserId: userId,
    action: 'auth.register',
    resourceType: 'user',
    resourceId: userId,
    metadata: { role, guardianConsent: input.guardianConsent, mode: 'local_dev' },
    requestId,
  });

  return {
    userId,
    email: created.email,
    fullName: created.fullName,
    roles: created.roles,
    homeHref: resolveHomeHref(created.roles),
    provider: 'local_dev',
    verificationRequired: false,
  };
}

export async function loginAccount(
  input: { identifier: string; password: string },
  requestId: string,
): Promise<AuthenticatedAccount> {
  const email = input.identifier.trim().toLowerCase();
  const isLocalDemoEmail =
    email.endsWith('@chuttimaster.local') && getServerEnv().nodeEnv !== 'production';

  if (isSupabaseAuthConfigured() && !isLocalDemoEmail) {
    const tokenRes = await supabaseAuthFetch<
      SupabaseAuthSessionResponse & { error_description?: string; msg?: string }
    >('/token?grant_type=password', {
      method: 'POST',
      body: { email, password: input.password },
    });

    if (tokenRes.status >= 400 || !tokenRes.data.user?.id || !tokenRes.data.access_token) {
      throw new UnauthorizedError('Invalid email or password.');
    }

    const userId = tokenRes.data.user.id;
    let roles: UserRole[] = [];
    let fullName =
      typeof tokenRes.data.user.user_metadata?.full_name === 'string'
        ? tokenRes.data.user.user_metadata.full_name
        : email;

    const rolesRes = await supabaseRestFetch<Array<{ role: UserRole }>>(
      `user_roles?select=role&user_id=eq.${encodeURIComponent(userId)}`,
      {
        method: 'GET',
        bearerToken: tokenRes.data.access_token,
      },
    );
    if (rolesRes.status === 200 && Array.isArray(rolesRes.data)) {
      roles = rolesRes.data.map((r) => r.role);
    }

    const profileRes = await supabaseRestFetch<Array<{ full_name: string }>>(
      `profiles?select=full_name&id=eq.${encodeURIComponent(userId)}`,
      {
        method: 'GET',
        bearerToken: tokenRes.data.access_token,
      },
    );
    if (profileRes.status === 200 && Array.isArray(profileRes.data) && profileRes.data[0]?.full_name) {
      fullName = profileRes.data[0].full_name;
    }

    if (roles.length === 0) {
      throw new ForbiddenError('No active role is assigned to this account yet.');
    }

    await writeAuditEntry({
      actorUserId: userId,
      action: 'auth.login',
      resourceType: 'session',
      resourceId: userId,
      metadata: { roles },
      requestId,
    });

    return {
      userId,
      email,
      fullName,
      roles,
      homeHref: resolveHomeHref(roles),
      provider: 'supabase',
      supabaseAccessToken: tokenRes.data.access_token,
    };
  }

  assertLocalDevAllowed();
  seedLocalDevAccounts();

  const existing = localDevUsers.get(email);
  if (!existing || !verifyPassword(input.password, existing.passwordHash)) {
    throw new UnauthorizedError('Invalid email or password.');
  }

  await writeAuditEntry({
    actorUserId: existing.userId,
    action: 'auth.login',
    resourceType: 'session',
    resourceId: existing.userId,
    metadata: { roles: existing.roles, mode: 'local_dev' },
    requestId,
  });

  return {
    userId: existing.userId,
    email: existing.email,
    fullName: existing.fullName,
    roles: existing.roles,
    homeHref: resolveHomeHref(existing.roles),
    provider: 'local_dev',
  };
}

export async function requestPasswordReset(email: string, requestId: string): Promise<void> {
  const normalized = email.trim().toLowerCase();
  const env = getServerEnv();

  if (isSupabaseAuthConfigured()) {
    await supabaseAuthFetch('/recover', {
      method: 'POST',
      body: {
        email: normalized,
        redirect_to: `${env.appUrl.replace(/\/$/, '')}/reset-password`,
      },
    });
  } else {
    assertLocalDevAllowed();
  }

  logServerEvent('info', 'auth.password_reset_requested', {
    requestId,
    provider: isSupabaseAuthConfigured() ? 'supabase' : 'local_dev',
  });
}

export async function resetPasswordWithToken(
  input: { accessToken: string; newPassword: string },
  requestId: string,
): Promise<void> {
  if (isSupabaseAuthConfigured()) {
    const res = await supabaseAuthFetch<{ msg?: string }>('/user', {
      method: 'PUT',
      bearerToken: input.accessToken,
      body: { password: input.newPassword },
    });
    if (res.status >= 400) {
      throw new BadRequestError(res.data.msg || 'Reset link is invalid or expired.');
    }
  } else {
    assertLocalDevAllowed();
  }

  logServerEvent('info', 'auth.password_reset_completed', { requestId });
}

export async function verifyEmailOrOtp(
  input: { email: string; token: string; type: 'signup' | 'recovery' | 'email' },
  requestId: string,
): Promise<{ verified: boolean }> {
  if (isSupabaseAuthConfigured()) {
    const res = await supabaseAuthFetch<{ msg?: string }>('/verify', {
      method: 'POST',
      body: {
        email: input.email.trim().toLowerCase(),
        token: input.token.trim(),
        type: input.type,
      },
    });
    if (res.status >= 400) {
      throw new BadRequestError(res.data.msg || 'Verification code is invalid or expired.');
    }
  } else {
    assertLocalDevAllowed();
  }

  logServerEvent('info', 'auth.otp_verified', { requestId, type: input.type });
  return { verified: true };
}

export interface AccountInvitationRecord {
  id: string;
  email: string;
  targetRole: 'principal' | 'school_admin' | 'teacher' | 'curriculum_reviewer' | 'super_admin';
  schoolId?: string;
  invitedBy: string;
  expiresAt: string;
  acceptedAt?: string;
  createdAt: string;
}

interface LocalAccountInvitation extends AccountInvitationRecord {
  tokenHash: string;
}

const localInvitations: LocalAccountInvitation[] = [];

function hashInviteToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export async function createAccountInvitation(
  actor: SessionPayload,
  input: {
    email: string;
    targetRole: AccountInvitationRecord['targetRole'];
    schoolId?: string;
    confirmed?: boolean;
  },
  requestId: string,
): Promise<{ invitation: AccountInvitationRecord; inviteToken: string; acceptUrl: string }> {
  const isSuperAdmin = actor.roles.includes('super_admin');
  const isSchoolLeader = actor.roles.includes('principal') || actor.roles.includes('school_admin');

  if (!isSuperAdmin && !isSchoolLeader) {
    throw new ForbiddenError('Only Super Admin or verified school leaders can issue invitations.');
  }

  let resolvedSchoolId = input.schoolId;
  if (!isSuperAdmin) {
    if (input.targetRole !== 'teacher' && input.targetRole !== 'school_admin') {
      throw new ForbiddenError(
        'School leaders may only invite teachers or school admins within their own school.',
      );
    }
    const { resolveSchoolIdForSession } = await import('@/modules/schools/school-service');
    const actorSchoolId = await resolveSchoolIdForSession(actor);
    if (input.schoolId && input.schoolId !== actorSchoolId) {
      throw new ForbiddenError('Cannot issue invitations for another school tenant.');
    }
    resolvedSchoolId = actorSchoolId;
  }

  if (input.targetRole === 'super_admin' && !input.confirmed) {
    throw new BadRequestError(
      'Controlled Super Admin provisioning requires explicit confirmation (confirmed: true).',
    );
  }

  if ((input.targetRole === 'principal' || input.targetRole === 'school_admin') && !resolvedSchoolId) {
    throw new BadRequestError('schoolId is required when inviting a Principal or School Admin.');
  }

  const normalizedEmail = input.email.trim().toLowerCase();
  const rawToken = randomBytes(24).toString('base64url');
  const tokenHash = hashInviteToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 72 * 3600_000).toISOString();

  if (isSupabaseAdminConfigured()) {
    let dbSchoolId = resolvedSchoolId ?? null;
    if (
      dbSchoolId &&
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(dbSchoolId)
    ) {
      const schoolLookup = await supabaseRestFetch<Array<{ id: string }>>(
        `schools?select=id&code=eq.${encodeURIComponent(dbSchoolId)}&limit=1`,
        { method: 'GET', useServiceRole: true },
      );
      if (schoolLookup.data?.[0]?.id) {
        dbSchoolId = schoolLookup.data[0].id;
      } else {
        throw new BadRequestError('School ID must be a valid school UUID or registered school code.');
      }
    }

    const insertRes = await supabaseRestFetch<
      Array<{
        id: string;
        email: string;
        target_role: AccountInvitationRecord['targetRole'];
        school_id?: string | null;
        invited_by: string;
        expires_at: string;
        accepted_at?: string | null;
        created_at: string;
      }>
    >('account_invitations', {
      method: 'POST',
      useServiceRole: true,
      prefer: 'return=representation',
      body: {
        email: normalizedEmail,
        target_role: input.targetRole,
        school_id: dbSchoolId,
        invited_by: actor.userId,
        token_hash: tokenHash,
        expires_at: expiresAt,
      },
    });
    const row = insertRes.data?.[0];
    if (!row) {
      throw new ServiceUnavailableError('Unable to persist invitation in Supabase.');
    }
    await writeAuditEntry({
      actorUserId: actor.userId,
      action: 'auth.invitation_created',
      resourceType: 'account_invitation',
      resourceId: row.id,
      metadata: { targetRole: input.targetRole, schoolId: resolvedSchoolId },
      requestId,
    });
    const env = getServerEnv();
    return {
      invitation: {
        id: row.id,
        email: row.email,
        targetRole: row.target_role,
        schoolId: row.school_id ?? undefined,
        invitedBy: row.invited_by,
        expiresAt: row.expires_at,
        acceptedAt: row.accepted_at ?? undefined,
        createdAt: row.created_at,
      },
      inviteToken: rawToken,
      acceptUrl: `${env.appUrl.replace(/\/$/, '')}/accept-invite?token=${encodeURIComponent(rawToken)}`,
    };
  }

  assertLocalDevAllowed();
  const invitation: LocalAccountInvitation = {
    id: `inv-${randomUUID().slice(0, 8)}`,
    email: normalizedEmail,
    targetRole: input.targetRole,
    schoolId: resolvedSchoolId,
    invitedBy: actor.userId,
    tokenHash,
    expiresAt,
    createdAt: now.toISOString(),
  };
  localInvitations.unshift(invitation);

  await writeAuditEntry({
    actorUserId: actor.userId,
    action: 'auth.invitation_created',
    resourceType: 'account_invitation',
    resourceId: invitation.id,
    metadata: { targetRole: input.targetRole, schoolId: resolvedSchoolId },
    requestId,
  });

  const env = getServerEnv();
  const { tokenHash: _hidden, ...publicInvite } = invitation;
  void _hidden;
  return {
    invitation: publicInvite,
    inviteToken: rawToken,
    acceptUrl: `${env.appUrl.replace(/\/$/, '')}/accept-invite?token=${encodeURIComponent(rawToken)}`,
  };
}

export async function listAccountInvitations(
  actor: SessionPayload,
): Promise<AccountInvitationRecord[]> {
  const isSuperAdmin = actor.roles.includes('super_admin');
  const isSchoolLeader = actor.roles.includes('principal') || actor.roles.includes('school_admin');
  if (!isSuperAdmin && !isSchoolLeader) {
    throw new ForbiddenError('Access denied.');
  }

  let actorSchoolId: string | undefined;
  if (!isSuperAdmin) {
    const { resolveSchoolIdForSession } = await import('@/modules/schools/school-service');
    actorSchoolId = await resolveSchoolIdForSession(actor);
  }

  if (isSupabaseAdminConfigured()) {
    const query = actorSchoolId
      ? `account_invitations?select=*&school_id=eq.${encodeURIComponent(actorSchoolId)}&order=created_at.desc`
      : 'account_invitations?select=*&order=created_at.desc';
    const res = await supabaseRestFetch<
      Array<{
        id: string;
        email: string;
        target_role: AccountInvitationRecord['targetRole'];
        school_id?: string | null;
        invited_by: string;
        expires_at: string;
        accepted_at?: string | null;
        created_at: string;
      }>
    >(query, { method: 'GET', useServiceRole: true });
    return (res.data ?? []).map((row) => ({
      id: row.id,
      email: row.email,
      targetRole: row.target_role,
      schoolId: row.school_id ?? undefined,
      invitedBy: row.invited_by,
      expiresAt: row.expires_at,
      acceptedAt: row.accepted_at ?? undefined,
      createdAt: row.created_at,
    }));
  }

  assertLocalDevAllowed();
  const visible = actorSchoolId
    ? localInvitations.filter((inv) => inv.schoolId === actorSchoolId)
    : localInvitations;
  return visible.map(({ tokenHash: _hidden, ...rest }) => {
    void _hidden;
    return rest;
  });
}

export async function acceptAccountInvitation(
  input: { token: string; fullName: string; password: string },
  requestId: string,
): Promise<AuthenticatedAccount> {
  const tokenHash = hashInviteToken(input.token.trim());
  const nowIso = new Date().toISOString();

  if (isSupabaseAdminConfigured() && isSupabaseAuthConfigured()) {
    const res = await supabaseRestFetch<
      Array<{
        id: string;
        email: string;
        target_role: AccountInvitationRecord['targetRole'];
        school_id?: string | null;
        expires_at: string;
        accepted_at?: string | null;
      }>
    >(
      `account_invitations?select=*&token_hash=eq.${encodeURIComponent(tokenHash)}`,
      { method: 'GET', useServiceRole: true },
    );
    const inv = res.data?.[0];
    if (!inv) throw new BadRequestError('Invitation token is invalid.');
    if (inv.accepted_at) throw new ConflictError('Invitation has already been accepted.');
    if (new Date(inv.expires_at).getTime() < Date.now()) {
      throw new BadRequestError('Invitation has expired.');
    }

    const signupRes = await supabaseAuthFetch<
      SupabaseAuthSessionResponse & { msg?: string; error_description?: string }
    >('/signup', {
      method: 'POST',
      body: {
        email: inv.email,
        password: input.password,
        data: { full_name: input.fullName.trim() },
      },
    });
    if (signupRes.status >= 400 || !signupRes.data.user?.id) {
      throw new BadRequestError(
        signupRes.data.msg || signupRes.data.error_description || 'Could not activate invited account.',
      );
    }

    const userId = signupRes.data.user.id;
    const [profileRes, roleRes, inviteRes] = await Promise.all([
      supabaseRestFetch('profiles?on_conflict=id', {
        method: 'POST',
        useServiceRole: true,
        prefer: 'resolution=merge-duplicates',
        body: { id: userId, full_name: input.fullName.trim(), email: inv.email },
      }),
      supabaseRestFetch('user_roles?on_conflict=user_id,role', {
        method: 'POST',
        useServiceRole: true,
        prefer: 'resolution=ignore-duplicates',
        body: { user_id: userId, role: inv.target_role },
      }),
      supabaseRestFetch(
        `account_invitations?id=eq.${encodeURIComponent(inv.id)}&accepted_at=is.null`,
        {
          method: 'PATCH',
          useServiceRole: true,
          body: { accepted_at: nowIso },
        },
      ),
    ]);
    if (profileRes.status >= 400 || roleRes.status >= 400 || inviteRes.status >= 400) {
      throw new ServiceUnavailableError('Unable to finalize invited account in database.');
    }

    if (
      inv.school_id &&
      (inv.target_role === 'principal' ||
        inv.target_role === 'school_admin' ||
        inv.target_role === 'teacher')
    ) {
      const memberRes = await supabaseRestFetch('school_members?on_conflict=school_id,user_id,member_role', {
        method: 'POST',
        useServiceRole: true,
        prefer: 'resolution=ignore-duplicates',
        body: {
          school_id: inv.school_id,
          user_id: userId,
          member_role: inv.target_role,
          active: true,
        },
      });
      if (memberRes.status >= 400) {
        throw new ServiceUnavailableError('Unable to assign school membership for invited account.');
      }
    }

    await writeAuditEntry({
      actorUserId: userId,
      action: 'auth.invitation_accepted',
      resourceType: 'account_invitation',
      resourceId: inv.id,
      metadata: { targetRole: inv.target_role, schoolId: inv.school_id ?? null },
      requestId,
    });

    return {
      userId,
      email: inv.email,
      fullName: input.fullName.trim(),
      roles: [inv.target_role],
      homeHref: resolveHomeHref([inv.target_role]),
      provider: 'supabase',
      supabaseAccessToken: signupRes.data.access_token,
      verificationRequired: !signupRes.data.access_token,
    };
  }

  assertLocalDevAllowed();
  seedLocalDevAccounts();

  const inv = localInvitations.find((item) => item.tokenHash === tokenHash);
  if (!inv) {
    throw new BadRequestError('Invitation token is invalid.');
  }
  if (inv.acceptedAt) {
    throw new ConflictError('Invitation has already been accepted.');
  }
  if (new Date(inv.expiresAt).getTime() < Date.now()) {
    throw new BadRequestError('Invitation has expired.');
  }
  if (localDevUsers.has(inv.email)) {
    throw new ConflictError('An account with this email already exists.');
  }

  const userId = randomUUID();
  const created: LocalDevAccount = {
    userId,
    email: inv.email,
    fullName: input.fullName.trim(),
    passwordHash: hashPassword(input.password),
    roles: [inv.targetRole],
    guardianConsent: true,
  };
  localDevUsers.set(inv.email, created);
  inv.acceptedAt = nowIso;

  if (inv.schoolId) {
    const { linkMemberToSchoolLocal } = await import('@/modules/schools/school-service');
    linkMemberToSchoolLocal(inv.schoolId, userId, inv.targetRole === 'principal');
  }

  await writeAuditEntry({
    actorUserId: userId,
    action: 'auth.invitation_accepted',
    resourceType: 'account_invitation',
    resourceId: inv.id,
    metadata: { targetRole: inv.targetRole, schoolId: inv.schoolId ?? null },
    requestId,
  });

  return {
    userId: created.userId,
    email: created.email,
    fullName: created.fullName,
    roles: created.roles,
    homeHref: resolveHomeHref(created.roles),
    provider: 'local_dev',
    verificationRequired: false,
  };
}

export function resetLocalDevAuthState(): void {
  localDevUsers.clear();
  localDevAuditTrail.length = 0;
  localInvitations.length = 0;
}
