import { getServerEnv, isSupabaseAdminConfigured, isSupabaseAuthConfigured } from '@/config/env';
import { ServiceUnavailableError } from '@/lib/security/api-response';

export interface SupabaseAuthUser {
  id: string;
  email?: string;
  phone?: string;
  email_confirmed_at?: string | null;
  user_metadata?: Record<string, unknown>;
}

export interface SupabaseAuthSessionResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  user?: SupabaseAuthUser | null;
}

/**
 * Performs a server-side request against Supabase Auth GoTrue REST API.
 */
export async function supabaseAuthFetch<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT';
    body?: unknown;
    bearerToken?: string;
    useServiceRole?: boolean;
  } = {},
): Promise<{ status: number; data: T }> {
  const env = getServerEnv();
  if (!isSupabaseAuthConfigured()) {
    throw new ServiceUnavailableError('Supabase authentication is not configured.');
  }
  if (options.useServiceRole && !isSupabaseAdminConfigured()) {
    throw new ServiceUnavailableError('Supabase service-role key is not configured.');
  }

  const apiKey = options.useServiceRole ? env.supabaseServiceRoleKey : env.supabaseAnonKey;
  const headers: Record<string, string> = {
    apikey: apiKey,
    'Content-Type': 'application/json',
  };
  if (options.bearerToken) {
    headers.Authorization = `Bearer ${options.bearerToken}`;
  } else if (options.useServiceRole) {
    headers.Authorization = `Bearer ${env.supabaseServiceRoleKey}`;
  }

  const baseUrl = env.supabaseUrl.replace(/\/$/, '');
  const response = await fetch(`${baseUrl}/auth/v1${path}`, {
    method: options.method ?? 'POST',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    cache: 'no-store',
  });

  const text = await response.text();
  let parsed: T;
  try {
    parsed = (text ? JSON.parse(text) : {}) as T;
  } catch {
    parsed = {} as T;
  }

  return { status: response.status, data: parsed };
}

/**
 * Performs a server-side request against Supabase PostgREST (/rest/v1).
 * Uses user JWT when provided (RLS-enforced) or service_role explicitly on server.
 */
export async function supabaseRestFetch<T>(
  tableAndQuery: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    body?: unknown;
    bearerToken?: string;
    useServiceRole?: boolean;
    prefer?: string;
    range?: string;
  } = {},
): Promise<{ status: number; data: T; totalCount?: number }> {
  const env = getServerEnv();
  if (options.useServiceRole) {
    if (!isSupabaseAdminConfigured()) {
      throw new ServiceUnavailableError('Supabase service-role key is not configured.');
    }
  } else if (!isSupabaseAuthConfigured()) {
    throw new ServiceUnavailableError('Supabase database connection is not configured.');
  }

  const apiKey = options.useServiceRole ? env.supabaseServiceRoleKey : env.supabaseAnonKey;
  const headers: Record<string, string> = {
    apikey: apiKey,
    'Content-Type': 'application/json',
  };
  if (options.bearerToken) {
    headers.Authorization = `Bearer ${options.bearerToken}`;
  } else if (options.useServiceRole) {
    headers.Authorization = `Bearer ${env.supabaseServiceRoleKey}`;
  }
  if (options.prefer) {
    headers.Prefer = options.prefer;
  }
  if (options.range) {
    headers.Range = options.range;
  }

  const baseUrl = env.supabaseUrl.replace(/\/$/, '');
  const response = await fetch(`${baseUrl}/rest/v1/${tableAndQuery}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    cache: 'no-store',
  });

  const contentRange = response.headers.get('content-range');
  let totalCount: number | undefined;
  if (contentRange && contentRange.includes('/')) {
    const rawTotal = contentRange.split('/')[1]?.trim();
    if (rawTotal && /^\d+$/.test(rawTotal)) {
      totalCount = Number(rawTotal);
    }
  }

  const text = await response.text();
  let parsed: T;
  try {
    parsed = (text ? JSON.parse(text) : null) as T;
  } catch {
    parsed = null as T;
  }

  if (!response.ok && (options.method ?? 'GET') === 'GET') {
    return { status: response.status, data: null as T, totalCount };
  }

  return { status: response.status, data: parsed, totalCount };
}

/**
 * Uploads binary bytes to a private Supabase Storage bucket using the service role key.
 */
export async function supabaseStorageUpload(
  bucket: string,
  objectPath: string,
  bytes: Uint8Array,
  contentType: string,
): Promise<{ status: number }> {
  const env = getServerEnv();
  if (!isSupabaseAdminConfigured()) {
    throw new ServiceUnavailableError('Supabase storage service-role key is not configured.');
  }

  const baseUrl = env.supabaseUrl.replace(/\/$/, '');
  const encodedPath = objectPath
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  const response = await fetch(
    `${baseUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${encodedPath}`,
    {
      method: 'POST',
      headers: {
        apikey: env.supabaseServiceRoleKey,
        Authorization: `Bearer ${env.supabaseServiceRoleKey}`,
        'Content-Type': contentType,
        'x-upsert': 'true',
      },
      body: Buffer.from(bytes),
      cache: 'no-store',
    },
  );

  return { status: response.status };
}

/**
 * Deletes an object from a private Supabase Storage bucket using the service role key.
 */
export async function supabaseStorageDelete(
  bucket: string,
  objectPath: string,
): Promise<{ status: number }> {
  const env = getServerEnv();
  if (!isSupabaseAdminConfigured()) {
    throw new ServiceUnavailableError('Supabase storage service-role key is not configured.');
  }

  const baseUrl = env.supabaseUrl.replace(/\/$/, '');
  const encodedPath = objectPath
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  const response = await fetch(
    `${baseUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${encodedPath}`,
    {
      method: 'DELETE',
      headers: {
        apikey: env.supabaseServiceRoleKey,
        Authorization: `Bearer ${env.supabaseServiceRoleKey}`,
      },
      cache: 'no-store',
    },
  );

  return { status: response.status };
}

/**
 * Prevents production environments from silently falling back to in-memory
 * local development stores when Supabase credentials are missing.
 */
export function assertLocalDevDatabaseFallback(domainLabel: string): void {
  const env = getServerEnv();
  if (env.nodeEnv === 'production') {
    throw new ServiceUnavailableError(
      `${domainLabel} database is not configured for production.`,
    );
  }
}
