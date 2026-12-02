/**
 * OpenNext bundles .env* values into the Worker script. The build must leave
 * only NEXT_PUBLIC_* there; server credentials belong in Worker secrets.
 */
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  assertNoConfidentialKeys,
  stripBundledEnv,
} from '../tools/cloudflare/strip-bundled-env.mjs';

function fixture(): string {
  const file = join(mkdtempSync(join(tmpdir(), 'next-env-')), 'next-env.mjs');
  writeFileSync(
    file,
    [
      'export const production = {"SUPABASE_SERVICE_ROLE_KEY":"fake-service","RESEND_API_KEY":"fake-resend","NEXT_PUBLIC_APP_URL":"https://x.test"};',
      'export const development = {"KV_URL":"rediss://fake","NEXT_PUBLIC_SUPABASE_URL":"https://y.test"};',
      'export const test = {};',
    ].join('\n'),
  );
  return file;
}

describe('strip-bundled-env', () => {
  it('keeps NEXT_PUBLIC_* values and removes everything else, in every mode', async () => {
    const file = fixture();
    const removed = await stripBundledEnv(file);
    expect(removed).toEqual(['KV_URL', 'RESEND_API_KEY', 'SUPABASE_SERVICE_ROLE_KEY']);
    const text = readFileSync(file, 'utf8');
    expect(text).not.toContain('fake-service');
    expect(text).not.toContain('fake-resend');
    expect(text).not.toContain('rediss://');
    expect(text).toContain('"NEXT_PUBLIC_APP_URL":"https://x.test"');
    expect(text).toContain('export const production = {"NEXT_PUBLIC_APP_URL":"https://x.test"};');
    expect(text).toContain('export const development = {"NEXT_PUBLIC_SUPABASE_URL":"https://y.test"};');
    expect(text).toContain('export const test = {};');
    expect(() => assertNoConfidentialKeys(file)).not.toThrow();
  });

  it('flags a bundle that still holds server keys', () => {
    expect(() => assertNoConfidentialKeys(fixture())).toThrow(/SUPABASE_SERVICE_ROLE_KEY/);
  });

  it('runs at the end of every cf:build', () => {
    expect(readFileSync('tools/cloudflare/build.mjs', 'utf8')).toContain('strip-bundled-env.mjs');
  });
});
