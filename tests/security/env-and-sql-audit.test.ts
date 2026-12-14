import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();

function walkFiles(dir: string, predicate: (file: string) => boolean): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, predicate));
    } else if (predicate(full)) {
      results.push(full);
    }
  }
  return results;
}

describe('Phase 2 & 15: Static Security, Secrets, Route Auth & SQL RLS Audit', () => {
  it('ensures no client component imports server secrets or privileged env keys', () => {
    const clientFiles = walkFiles(join(ROOT, 'src'), (f) => f.endsWith('.ts') || f.endsWith('.tsx'))
      .filter((f) => {
        const content = readFileSync(f, 'utf8');
        return content.includes("'use client'") || content.includes('"use client"');
      });

    expect(clientFiles.length).toBeGreaterThan(0);

    const forbiddenPatterns = [
      'SUPABASE_SERVICE_ROLE_KEY',
      'OPENAI_API_KEY',
      'APP_SESSION_SECRET',
      'PAYMENT_WEBHOOK_SECRET',
      'getServerEnv',
      '@/lib/database/supabase',
    ];

    for (const file of clientFiles) {
      const content = readFileSync(file, 'utf8');
      for (const pattern of forbiddenPatterns) {
        expect(content, `Client file ${file} must not reference ${pattern}`).not.toContain(pattern);
      }
    }
  });

  it('ensures every PostgreSQL table in migrations enables Row Level Security (RLS)', () => {
    const sqlFiles = walkFiles(join(ROOT, 'supabase', 'migrations'), (f) => f.endsWith('.sql'));
    const combinedSql = sqlFiles.map((f) => readFileSync(f, 'utf8')).join('\n');

    const tableMatches = Array.from(
      combinedSql.matchAll(/CREATE TABLE IF NOT EXISTS public\.([a-z0-9_]+)/gi),
    ).map((m) => m[1]);

    expect(tableMatches.length).toBeGreaterThan(20);

    for (const table of tableMatches) {
      const rlsRegex = new RegExp(
        `ALTER TABLE public\\.${table} ENABLE ROW LEVEL SECURITY`,
        'i',
      );
      expect(combinedSql, `Table public.${table} must have RLS enabled`).toMatch(rlsRegex);
    }
  });

  it('ensures every /api/v1 route requires session auth unless explicitly public', () => {
    const apiRoutes = walkFiles(join(ROOT, 'src', 'app', 'api', 'v1'), (f) =>
      f.endsWith('route.ts'),
    );
    expect(apiRoutes.length).toBeGreaterThan(15);

    const publicAllowedFragments = [
      'api\\v1\\health\\route.ts',
      'api/v1/health/route.ts',
      'api\\v1\\auth\\',
      'api/v1/auth/',
      'api\\v1\\invitations\\accept\\route.ts',
      'api/v1/invitations/accept/route.ts',
      'api\\v1\\payments\\webhook\\route.ts',
      'api/v1/payments/webhook/route.ts',
    ];

    for (const routeFile of apiRoutes) {
      const isPublic = publicAllowedFragments.some((frag) => routeFile.includes(frag));
      if (isPublic) continue;

      const content = readFileSync(routeFile, 'utf8');
      expect(
        content.includes('requireRequestSession'),
        `Protected API route ${routeFile} must call requireRequestSession`,
      ).toBe(true);
    }
  });
});
