import { describe, expect, it } from 'vitest';
import { buildContentSecurityPolicy, securityHeaders } from '@/lib/security/headers';

const prod = { NODE_ENV: 'production' } as NodeJS.ProcessEnv;

describe('nonce-based CSP (3 Dec 2026)', () => {
  it('pages: scripts need the per-request nonce; no unsafe-inline scripts', () => {
    const csp = buildContentSecurityPolicy({ embed: false, nonce: 'abc123' }, prod);
    const script = csp.split('; ').find((d) => d.startsWith('script-src'))!;
    expect(script).toContain("'nonce-abc123'");
    expect(script).toContain("'strict-dynamic'");
    expect(script).not.toContain("'unsafe-inline'");
    expect(script).not.toContain("'unsafe-eval'");
    expect(csp).toContain("frame-ancestors 'none'");
  });

  it('embed keeps its Syllabus Sync frame-ancestors with the nonce policy', () => {
    const csp = buildContentSecurityPolicy({ embed: true, nonce: 'n' }, prod);
    expect(csp).toMatch(/frame-ancestors 'self' https:\/\/www\.syllabus-sync\.app/);
    expect(csp).toContain("'nonce-n'");
  });

  it('without a nonce (API responses) no inline script is allowed', () => {
    const script = buildContentSecurityPolicy({ embed: false }, prod)
      .split('; ')
      .find((d) => d.startsWith('script-src'))!;
    expect(script).toBe("script-src 'self'");
  });

  it('page headers omit the static CSP so it cannot override the nonce policy', () => {
    const keys = securityHeaders({ embed: false, csp: false }, prod).map((h) => h.key);
    expect(keys).not.toContain('Content-Security-Policy');
    expect(keys).toContain('X-Frame-Options');
    expect(securityHeaders({ embed: false }, prod).map((h) => h.key)).toContain('Content-Security-Policy');
  });

  it('treats an unknown NODE_ENV as production (OpenNext proxy runtime)', () => {
    const csp = buildContentSecurityPolicy({ embed: false, nonce: 'n' }, {} as NodeJS.ProcessEnv);
    expect(csp).not.toContain('unsafe-eval');
    expect(csp).not.toContain('localhost');
    expect(csp).toContain('upgrade-insecure-requests');
  });
});
