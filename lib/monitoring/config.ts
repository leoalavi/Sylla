/**
 * Monitoring configuration for Sylla. Both services are OFF unless a founder
 * supplies the public value at build time (see docs/monitoring.md):
 *
 * - NEXT_PUBLIC_SENTRY_DSN: Sentry project DSN (public by design).
 * - NEXT_PUBLIC_CF_WEB_ANALYTICS_TOKEN: Cloudflare Web Analytics site token.
 *
 * Malformed values are treated as unset, so a typo can never widen the CSP to
 * an arbitrary host.
 */
export const CF_WEB_ANALYTICS_BEACON_SRC = 'https://static.cloudflareinsights.com/beacon.min.js';
export const CF_WEB_ANALYTICS_SCRIPT_ORIGIN = 'https://static.cloudflareinsights.com';
export const CF_WEB_ANALYTICS_REPORT_ORIGIN = 'https://cloudflareinsights.com';

const SENTRY_DSN_PATTERN =
  /^https:\/\/[a-f0-9]{32}@(o\d+\.ingest(?:\.[a-z]{2})?\.sentry\.io)\/\d+$/i;

export function sentryDsn(value: string | undefined = process.env.NEXT_PUBLIC_SENTRY_DSN): string | null {
  const dsn = value?.trim();
  return dsn && SENTRY_DSN_PATTERN.test(dsn) ? dsn : null;
}

/** The ingest origin events are sent to, for connect-src. */
export function sentryIngestOrigin(value?: string): string | null {
  const dsn = sentryDsn(value);
  const host = dsn ? SENTRY_DSN_PATTERN.exec(dsn)?.[1] : null;
  return host ? `https://${host}` : null;
}

export function cfWebAnalyticsToken(
  value: string | undefined = process.env.NEXT_PUBLIC_CF_WEB_ANALYTICS_TOKEN,
): string | null {
  const token = value?.trim();
  return token && /^[a-f0-9]{32}$/i.test(token) ? token : null;
}
