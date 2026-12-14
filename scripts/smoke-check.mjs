import { spawn } from 'child_process';
import { existsSync } from 'fs';
import { join } from 'path';

const PORT = Number(process.env.SMOKE_PORT || 3108);
const BASE_URL = `http://127.0.0.1:${PORT}`;

async function waitForHealth(timeoutMs = 20000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(`${BASE_URL}/api/v1/health`);
      if (res.ok) return await res.json();
    } catch {
      // Server still booting
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error('Timed out waiting for Next.js production server health endpoint.');
}

async function run() {
  const buildIdPath = join(process.cwd(), '.next', 'BUILD_ID');
  if (!existsSync(buildIdPath)) {
    throw new Error(
      'Production build not found (.next/BUILD_ID missing). Run "npm run build" before running smoke-check.',
    );
  }

  const server = spawn(
    process.execPath,
    ['node_modules/next/dist/bin/next', 'start', '-p', String(PORT)],
    { cwd: process.cwd(), stdio: 'pipe' },
  );

  try {
    const health = await waitForHealth();
    if (health.status !== 'ok' || health.apiVersion !== 'v1') {
      throw new Error(`Unexpected health payload: ${JSON.stringify(health)}`);
    }

    const publicRoutes = [
      '/',
      '/login',
      '/register',
      '/forgot-password',
      '/reset-password',
      '/accept-invite',
      '/unauthorized',
    ];
    for (const route of publicRoutes) {
      const res = await fetch(`${BASE_URL}${route}`, { redirect: 'manual' });
      if (res.status !== 200) throw new Error(`Public route ${route} returned ${res.status}`);
      if (res.headers.get('x-frame-options') !== 'DENY') {
        throw new Error(`Missing X-Frame-Options: DENY on ${route}`);
      }
      if (res.headers.get('x-content-type-options') !== 'nosniff') {
        throw new Error(`Missing X-Content-Type-Options: nosniff on ${route}`);
      }
      if (!res.headers.get('content-security-policy')) {
        throw new Error(`Missing Content-Security-Policy on ${route}`);
      }
    }

    const protectedRoutes = [
      '/student',
      '/student/ai-teacher',
      '/parent',
      '/teacher',
      '/principal',
      '/curriculum',
      '/admin',
    ];
    for (const route of protectedRoutes) {
      const res = await fetch(`${BASE_URL}${route}`, { redirect: 'manual' });
      if (res.status !== 307 || !res.headers.get('location')?.includes('/login')) {
        throw new Error(`Protected route ${route} failed redirect check: status=${res.status}`);
      }
    }

    const protectedApis = [
      '/api/v1/students/profile',
      '/api/v1/admin/overview',
      '/api/v1/teacher/queue',
      '/api/v1/account/data',
    ];
    for (const route of protectedApis) {
      const res = await fetch(`${BASE_URL}${route}`);
      if (res.status !== 401) {
        throw new Error(`Protected API ${route} returned ${res.status} instead of 401`);
      }
    }

    const loadResults = await Promise.all(
      Array.from({ length: 25 }, (_, i) =>
        fetch(`${BASE_URL}${i % 2 === 0 ? '/api/v1/health' : '/'}`),
      ),
    );
    const failed = loadResults.filter((r) => r.status !== 200);
    if (failed.length > 0) {
      throw new Error(`Concurrent load probe had ${failed.length} non-200 responses`);
    }

    console.log(
      `Smoke verification passed: ${publicRoutes.length} public pages, ${protectedRoutes.length} portal gates, ${protectedApis.length} API gates, 25/25 concurrent load probes.`,
    );
  } finally {
    if (!server.killed) {
      server.kill(process.platform === 'win32' ? undefined : 'SIGTERM');
    }
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
