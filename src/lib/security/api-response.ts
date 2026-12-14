import { NextResponse, type NextRequest } from 'next/server';
import { ZodError } from 'zod';
import { logServerEvent } from './logger';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export class BadRequestError extends ApiError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(400, 'BAD_REQUEST', message, details);
  }
}

export class UnauthorizedError extends ApiError {
  constructor(message = 'Authentication required.') {
    super(401, 'UNAUTHORIZED', message);
  }
}

export class ForbiddenError extends ApiError {
  constructor(message = 'You do not have permission to perform this action.') {
    super(403, 'FORBIDDEN', message);
  }
}

export class NotFoundError extends ApiError {
  constructor(message = 'Requested resource was not found.') {
    super(404, 'NOT_FOUND', message);
  }
}

export class ConflictError extends ApiError {
  constructor(message: string) {
    super(409, 'CONFLICT', message);
  }
}

export class TooManyRequestsError extends ApiError {
  readonly retryAfterSeconds: number;

  constructor(retryAfterSeconds: number, message = 'Too many requests. Please try again shortly.') {
    super(429, 'RATE_LIMITED', message, { retryAfterSeconds });
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export class ServiceUnavailableError extends ApiError {
  constructor(message = 'Service is temporarily unavailable.') {
    super(503, 'SERVICE_UNAVAILABLE', message);
  }
}

export function getOrCreateRequestId(request?: Request | NextRequest): string {
  const incoming = request?.headers.get('x-request-id')?.trim();
  if (incoming && /^[a-zA-Z0-9_-]{8,64}$/.test(incoming)) {
    return incoming;
  }
  return globalThis.crypto.randomUUID();
}

function formatZodIssues(err: ZodError): Record<string, string> {
  const fieldErrors: Record<string, string> = {};
  for (const issue of err.issues) {
    const key = String(issue.path[0] ?? 'form');
    if (!fieldErrors[key]) {
      fieldErrors[key] = issue.message;
    }
  }
  return fieldErrors;
}

export function jsonSuccess<T>(
  data: T,
  options: { status?: number; requestId: string; headers?: HeadersInit } = {
    requestId: globalThis.crypto.randomUUID(),
  },
): NextResponse {
  const headers = new Headers(options.headers);
  headers.set('X-Request-Id', options.requestId);
  headers.set('Cache-Control', 'no-store');
  headers.set('X-Content-Type-Options', 'nosniff');

  return NextResponse.json(
    {
      ok: true,
      requestId: options.requestId,
      data,
    },
    { status: options.status ?? 200, headers },
  );
}

export function jsonError(
  error: unknown,
  requestId: string,
): NextResponse {
  const headers = new Headers({
    'X-Request-Id': requestId,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });

  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        ok: false,
        requestId,
        error: {
          code: 'VALIDATION_ERROR',
          message: error.issues[0]?.message ?? 'Please check the submitted fields.',
          fieldErrors: formatZodIssues(error),
        },
      },
      { status: 400, headers },
    );
  }

  if (error instanceof ApiError) {
    if (error instanceof TooManyRequestsError) {
      headers.set('Retry-After', String(error.retryAfterSeconds));
    }
    return NextResponse.json(
      {
        ok: false,
        requestId,
        error: {
          code: error.code,
          message: error.message,
          ...(error.details ? { details: error.details } : {}),
        },
      },
      { status: error.status, headers },
    );
  }

  logServerEvent('error', 'api.unhandled_error', {
    requestId,
    errorMessage: error instanceof Error ? error.message : 'Unknown error',
  });

  return NextResponse.json(
    {
      ok: false,
      requestId,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Something went wrong while processing your request.',
      },
    },
    { status: 500, headers },
  );
}

export function withApiHandler(
  handler: (request: NextRequest, context: { requestId: string }) => Promise<NextResponse>,
) {
  return async (request: NextRequest): Promise<NextResponse> => {
    const requestId = getOrCreateRequestId(request);
    const startedAt = Date.now();
    try {
      const response = await handler(request, { requestId });
      response.headers.set('X-Request-Id', requestId);
      response.headers.set('Cache-Control', 'no-store');
      response.headers.set('X-Content-Type-Options', 'nosniff');
      logServerEvent('info', 'api.request', {
        requestId,
        method: request.method,
        path: request.nextUrl.pathname,
        status: response.status,
        durationMs: Date.now() - startedAt,
      });
      return response;
    } catch (error) {
      const response = jsonError(error, requestId);
      logServerEvent('warn', 'api.request_error', {
        requestId,
        method: request.method,
        path: request.nextUrl.pathname,
        status: response.status,
        durationMs: Date.now() - startedAt,
      });
      return response;
    }
  };
}

export async function parseJsonBody<T>(
  request: NextRequest,
  schema: { safeParse: (input: unknown) => { success: true; data: T } | { success: false; error: ZodError } },
): Promise<T> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    throw new BadRequestError('Request body must be valid JSON.');
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw parsed.error;
  }
  return parsed.data;
}
