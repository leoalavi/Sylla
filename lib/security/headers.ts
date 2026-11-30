/**
 * Security headers for every Sylla response (applied in next.config.ts).
 *
 * Sylla only talks to its own API routes and to the shared Supabase project,
 * renders no remote images and embeds nothing, so the policy is strict:
 *
 * - img-src is limited to Sylla itself. Combined with Markdown.tsx refusing to
 *   render images, an AI reply cannot make the browser fetch an
 *   attacker-chosen URL (a prompt-injection data-exfiltration channel).
 * - connect-src is limited to Sylla and the configured Supabase origin.
 * - Scripts and styles allow 'unsafe-inline' because Next.js injects inline
 *   hydration scripts and Sylla does not use per-request nonces. React escapes
 *   all rendered text and AI output goes through react-markdown, which does not
 *   render raw HTML.
 * - Only /embed may be framed, and only by Syllabus Sync.
 */

import {
  CF_WEB_ANALYTICS_REPORT_ORIGIN,
  CF_WEB_ANALYTICS_SCRIPT_ORIGIN,
  cfWebAnalyticsToken,
  sentryIngestOrigin,
} from '../monitoring/config'; // relative: next.config.ts loads this file without path aliases

const SYLLABUS_SYNC_ORIGINS = ['https://www.syllabus-sync.app', 'https://syllabus-sync.app'];

/** Origins allowed to frame /embed. SYLLA_FRAME_ANCESTORS overrides. */
export function embedFrameAncestors(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.SYLLA_FRAME_ANCESTORS?.trim();
  if (configured) return configured;
  const origins = [...SYLLABUS_SYNC_ORIGINS];
  if (env.NODE_ENV !== 'production') origins.push('http://localhost:3000');
  return origins.join(' ');
}

function supabaseOrigins(env: NodeJS.ProcessEnv): string[] {
  try {
    const url = new URL(env.NEXT_PUBLIC_SUPABASE_URL ?? '');
    const ws = url.protocol === 'https:' ? `wss://${url.host}` : `ws://${url.host}`;
    return [url.origin, ws];
  } catch {
    return [];
  }
}

export function buildContentSecurityPolicy(
  { embed }: { embed: boolean },
  env: NodeJS.ProcessEnv = process.env,
): string {
  const dev = env.NODE_ENV !== 'production';
  // Monitoring hosts are added only when that service is configured.
  const sentry = sentryIngestOrigin(env.NEXT_PUBLIC_SENTRY_DSN);
  const analytics = cfWebAnalyticsToken(env.NEXT_PUBLIC_CF_WEB_ANALYTICS_TOKEN);
  const scriptExtra = analytics ? ` ${CF_WEB_ANALYTICS_SCRIPT_ORIGIN}` : '';
  const connectExtra = [
    ...(sentry ? [sentry] : []),
    ...(analytics ? [CF_WEB_ANALYTICS_REPORT_ORIGIN] : []),
  ];
  const directives = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}${scriptExtra}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src ${["'self'", ...supabaseOrigins(env), ...connectExtra, ...(dev ? ['ws://localhost:*'] : [])].join(' ')}`,
    "worker-src 'self' blob:",
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    `form-action 'self' ${SYLLABUS_SYNC_ORIGINS.join(' ')}`,
    embed ? `frame-ancestors 'self' ${embedFrameAncestors(env)}` : "frame-ancestors 'none'",
  ];
  if (!dev) directives.push('upgrade-insecure-requests');
  return directives.join('; ');
}

export function securityHeaders(
  { embed }: { embed: boolean },
  env: NodeJS.ProcessEnv = process.env,
): { key: string; value: string }[] {
  const headers = [
    { key: 'Content-Security-Policy', value: buildContentSecurityPolicy({ embed }, env) },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    {
      key: 'Permissions-Policy',
      value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()',
    },
    { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
  ];
  // X-Frame-Options cannot express "only Syllabus Sync", so /embed relies on
  // frame-ancestors alone; everything else also sends DENY for old browsers.
  if (!embed) {
    headers.push({ key: 'X-Frame-Options', value: 'DENY' });
    headers.push({ key: 'Cross-Origin-Opener-Policy', value: 'same-origin' });
  }
  return headers;
}
