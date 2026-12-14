type LogLevel = 'info' | 'warn' | 'error';

const SENSITIVE_KEYS = new Set([
  'password',
  'newpassword',
  'confirmpassword',
  'token',
  'accesstoken',
  'refreshtoken',
  'authorization',
  'cookie',
  'secret',
  'servicerolekey',
  'apikey',
  'openai_api_key',
  'supabase_service_role_key',
]);

export function redactValue(key: string, value: unknown): unknown {
  const normalized = key.toLowerCase();
  if (SENSITIVE_KEYS.has(normalized) || normalized.includes('password') || normalized.includes('secret')) {
    return '[REDACTED]';
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return redactObject(value as Record<string, unknown>);
  }
  return value;
}

export function redactObject(input: Record<string, unknown>): Record<string, unknown> {
  const output: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    output[key] = redactValue(key, value);
  }
  return output;
}

export function logServerEvent(
  level: LogLevel,
  event: string,
  meta: { requestId?: string; [key: string]: unknown } = {},
): void {
  const payload = {
    timestamp: new Date().toISOString(),
    level,
    service: 'chutti-master-ai',
    event,
    ...redactObject(meta),
  };

  const line = JSON.stringify(payload);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.info(line);
  }
}
