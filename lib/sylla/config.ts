// Shared Sylla constants (client + server safe).

/** User messages an anonymous visitor may send before the sign-in gate. */
export const FREE_MESSAGE_LIMIT = 3;

/** localStorage key tracking anonymous usage. */
export const FREE_MESSAGE_STORAGE_KEY = 'sylla_free_message_count';

export const SYLLA_TITLE = 'Sylla — the AI study assistant for Syllabus Sync';

export const SYLLA_SUBTITLE =
  'Sylla helps turn your units, notes, and study goals into summaries, flashcards, quizzes, and study plans.';

// Provisional wording (founder-approved 2026-11-30), pending written
// confirmation from the University.
export const SYLLA_DISCLAIMER =
  'Sylla is independently developed and is not officially affiliated with, endorsed by, or operated by Macquarie University.';

/**
 * Fuller independence statement for the private University review environment,
 * adapted from the wording suggested by Macquarie Commercialisation
 * (1 Dec 2026). Not a statement of permission to use University material.
 */
export const SYLLA_REVIEW_DISCLAIMER =
  'Sylla is an independent AI study assistant. It is not affiliated with, endorsed by, sponsored by, or officially connected to Macquarie University or any of its subsidiaries.';

/** Shown under the chat box (standalone and inside Syllabus Sync's panel). */
export const SYLLA_AI_NOTICE =
  'Sylla can make mistakes. Check important details against your unit guide and official university sources.';

export const LIMIT_REACHED_MESSAGE =
  'You’ve used your free preview messages. Use your Syllabus Sync account to unlock Sylla and keep chatting.';

export const EXAMPLE_PROMPTS = [
  'Help me plan what to study today',
  'Break this assignment into smaller tasks',
  'Explain this unit information in simpler words',
  'Create a weekly study checklist',
] as const;

const DEFAULT_SYLLABUS_SYNC_URL = 'https://www.syllabus-sync.app';

/**
 * Sign-in entry point. Sylla does not have its own auth UI — it reuses the
 * existing Syllabus Sync /login flow (same Supabase project, same accounts).
 *
 * The env value is validated (must parse as an http/https URL) so a
 * misconfigured deployment can never redirect users to a junk destination.
 *
 * Session sharing across apps: code-side support ships via
 * NEXT_PUBLIC_AUTH_COOKIE_DOMAIN (see lib/supabase/cookie-options.ts);
 * the remaining work is deployment configuration, documented in
 * docs/sylla-architecture.md → "Auth & identity".
 */
export function getSignInUrl(returnTo?: string): string {
  const raw = process.env.NEXT_PUBLIC_SYLLABUS_SYNC_URL ?? DEFAULT_SYLLABUS_SYNC_URL;
  let loginUrl: URL;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('bad protocol');
    loginUrl = new URL('/login', url.origin);
  } catch {
    loginUrl = new URL('/login', DEFAULT_SYLLABUS_SYNC_URL);
  }

  // Ask Syllabus Sync to send the user back here after signing in. Syllabus
  // Sync only honours this when Sylla's origin is in its
  // NEXT_PUBLIC_TRUSTED_ORIGINS allowlist; otherwise it falls back to /home.
  const back = safeHttpUrl(returnTo) ?? safeHttpUrl(process.env.NEXT_PUBLIC_SYLLA_URL);
  if (back) loginUrl.searchParams.set('redirectTo', back);
  return loginUrl.toString();
}

function safeHttpUrl(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
}

/**
 * The ecosystem privacy policy and terms are hosted on Syllabus Sync, with a
 * section for each product.
 */
export function getLegalUrls(): { privacy: string; terms: string } {
  let origin = DEFAULT_SYLLABUS_SYNC_URL;
  try {
    const url = new URL(process.env.NEXT_PUBLIC_SYLLABUS_SYNC_URL ?? DEFAULT_SYLLABUS_SYNC_URL);
    if (url.protocol === 'https:' || url.protocol === 'http:') origin = url.origin;
  } catch {
    // keep the default
  }
  return { privacy: `${origin}/privacy#sylla`, terms: `${origin}/terms` };
}
