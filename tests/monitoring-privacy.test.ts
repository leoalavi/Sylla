import { describe, expect, it } from 'vitest';
import { cfWebAnalyticsToken, sentryDsn, sentryIngestOrigin } from '@/lib/monitoring/config';
import { scrubBreadcrumb, scrubEvent } from '@/lib/monitoring/scrub';
import { buildContentSecurityPolicy } from '@/lib/security/headers';

const DSN = 'https://0123456789abcdef0123456789abcdef@o123456.ingest.us.sentry.io/4507';
const TOKEN = '0123456789abcdef0123456789abcdef';
const prod = (extra: Record<string, string> = {}) =>
  ({ NODE_ENV: 'production', NEXT_PUBLIC_SUPABASE_URL: 'https://abc.supabase.co', ...extra }) as unknown as NodeJS.ProcessEnv;

describe('monitoring is off unless configured', () => {
  it('accepts only well-formed Sentry DSNs and analytics tokens', () => {
    expect(sentryDsn(DSN)).toBe(DSN);
    expect(sentryIngestOrigin(DSN)).toBe('https://o123456.ingest.us.sentry.io');
    expect(sentryDsn('https://key@evil.example.com/1')).toBeNull();
    expect(sentryDsn(undefined)).toBeNull();
    expect(cfWebAnalyticsToken(TOKEN)).toBe(TOKEN);
    expect(cfWebAnalyticsToken('not-a-token')).toBeNull();
  });

  it('adds monitoring hosts to the CSP only when each service is configured', () => {
    const off = buildContentSecurityPolicy({ embed: false }, prod());
    expect(off).not.toMatch(/sentry|cloudflareinsights/);

    const on = buildContentSecurityPolicy(
      { embed: false },
      prod({ NEXT_PUBLIC_SENTRY_DSN: DSN, NEXT_PUBLIC_CF_WEB_ANALYTICS_TOKEN: TOKEN }),
    );
    expect(on).toMatch(/connect-src [^;]*https:\/\/o123456\.ingest\.us\.sentry\.io/);
    expect(on).toMatch(/connect-src [^;]*https:\/\/cloudflareinsights\.com/);
    expect(on).toMatch(/script-src [^;]*https:\/\/static\.cloudflareinsights\.com/);
    expect(on).toContain("img-src 'self' data: blob:"); // images still locked down
  });
});

describe('Sentry events never carry AI content or identifiers', () => {
  it('drops request bodies, cookies, headers, query strings, extra data and user details', () => {
    const event = scrubEvent({
      request: {
        url: 'https://sylla.syllabus-sync.app/chat/abc?prompt=secret#frag',
        data: { messages: [{ role: 'user', parts: [{ type: 'text', text: 'my essay' }] }] },
        cookies: { 'sb-access-token': 'x' },
        headers: { authorization: 'Bearer x' },
        query_string: 'prompt=secret',
      },
      user: { id: 'u1', email: 'student@example.com', ip_address: '1.2.3.4' },
      extra: { studentContext: 'COMP1010' },
    });
    expect(event.request).toEqual({ url: 'https://sylla.syllabus-sync.app/chat/abc' });
    expect(event.user).toEqual({ id: 'u1' });
    expect(event.extra).toBeUndefined();
    expect(JSON.stringify(event)).not.toMatch(/essay|secret|student@|Bearer|COMP1010/);
  });

  it('drops console and input breadcrumbs and strips payloads from the rest', () => {
    expect(scrubBreadcrumb({ category: 'console', message: 'reply: my essay' })).toBeNull();
    expect(scrubBreadcrumb({ category: 'ui.input', message: 'typed text' })).toBeNull();
    expect(
      scrubBreadcrumb({
        category: 'fetch',
        data: { method: 'POST', url: '/api/sylla/chat?x=1', status_code: 200, request_body: 'my essay' },
      }),
    ).toEqual({ category: 'fetch', data: { method: 'POST', status_code: 200, url: '/api/sylla/chat' } });
    expect(scrubBreadcrumb({ category: 'ui.click', message: 'button.send', data: { text: 'x' } })).toEqual({
      category: 'ui.click',
      message: 'button.send',
    });
  });
});
