import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Cloudflare serves static files without running the Worker, so their security
// headers can only come from public/_headers.
describe('static asset headers on Cloudflare', () => {
  const text = readFileSync('public/_headers', 'utf8');
  const all = text.split(/^\/\*$/m)[1]?.split(/^\//m)[0] ?? '';

  it.each([
    /Content-Security-Policy: default-src 'none'.*frame-ancestors 'none'/,
    /X-Content-Type-Options: nosniff/,
    /X-Frame-Options: DENY/,
    /Strict-Transport-Security: max-age=31536000/,
  ])('every file gets %s', (header) => {
    expect(all).toMatch(header);
  });

  it('never allows scripts', () => {
    expect(all).not.toContain('script-src');
  });
});
