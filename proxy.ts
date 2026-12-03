// Next.js 16 proxy (formerly middleware) — same convention as Syllabus Sync.
//
// Refreshes the shared Supabase session cookie on navigation so a login from
// Syllabus Sync (same Supabase project) stays valid while using Sylla, and
// server components always see a fresh session. No routes are auth-GATED
// here: Sylla is usable anonymously by design (preview limit is a UX gate).
//
// Skips silently when Supabase env vars are absent (local demo mode).

import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { getAuthCookieOptions } from '@/lib/supabase/cookie-options';
import { buildContentSecurityPolicy } from '@/lib/security/headers';

// NEXT_PUBLIC_* values are compiled in only where read by their literal
// name, so pass them explicitly (the Worker's runtime env lacks them).
// SYLLA_FRAME_ANCESTORS is a runtime Worker var and is read as usual.
function cspEnv(): NodeJS.ProcessEnv {
  return {
    NODE_ENV: process.env.NODE_ENV,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN,
    NEXT_PUBLIC_CF_WEB_ANALYTICS_TOKEN: process.env.NEXT_PUBLIC_CF_WEB_ANALYTICS_TOKEN,
    SYLLA_FRAME_ANCESTORS: process.env.SYLLA_FRAME_ANCESTORS,
  } as NodeJS.ProcessEnv;
}

export async function proxy(request: NextRequest) {
  // Per-request CSP nonce (Next applies it to its own scripts during
  // dynamic rendering; app/layout.tsx passes it to the theme script).
  const nonce = btoa(crypto.randomUUID());
  const csp = buildContentSecurityPolicy(
    { embed: request.nextUrl.pathname === '/embed', nonce },
    cspEnv(),
  );
  const next = () => {
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set('x-nonce', nonce);
    requestHeaders.set('content-security-policy', csp);
    const res = NextResponse.next({ request: { headers: requestHeaders } });
    res.headers.set('Content-Security-Policy', csp);
    return res;
  };
  let response = next();

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseAnonKey || supabaseUrl.includes('your-project-id')) {
    return response;
  }

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookieOptions: getAuthCookieOptions(),
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = next();
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
      },
    },
  });

  // Touching auth state refreshes an expired session cookie if needed.
  // Never throws on missing sessions; anonymous visitors pass straight through.
  await supabase.auth.getUser();

  return response;
}

export const config = {
  // Skip static assets and Next internals; API routes handle their own auth.
  // Must stay the exact complement of STATIC_PATHS in next.config.ts plus
  // /api (tests/csp-coverage.test.ts checks this). Next needs a literal here.
  matcher: ['/((?!_next/|favicon\\.ico$|api/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|json)$).*)'],
};
