import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Deployment-level cost controls (prepared 1 Dec 2026 for the private
 * University review environment; usable anywhere).
 *
 * These sit ON TOP of the per-identity quotas enforced in Postgres
 * (sylla_reserve_chat_request), and are all server-side. They do not rely on
 * Google Cloud budget alerts, which only notify and never stop spending.
 *
 *   SYLLA_AI_PROVIDER=mock               serve canned replies even when a Gemini
 *                                        key is configured (instant kill switch,
 *                                        no redeploy of code needed, only a var)
 *   SYLLA_GLOBAL_DAILY_REQUEST_CAP=<n>   at most n chat requests across ALL users
 *                                        in any rolling 24 hours. Fails closed:
 *                                        if it is set and usage can't be counted,
 *                                        Sylla refuses rather than spends.
 *
 * Unset, both keep today's production behaviour.
 */

export type AiProviderMode = 'gemini' | 'mock';

type Env = Readonly<Record<string, string | undefined>>;

export function aiProviderMode(env: Env = process.env): AiProviderMode {
  if (env.SYLLA_AI_PROVIDER?.trim().toLowerCase() === 'mock') return 'mock';
  return env.GOOGLE_GENERATIVE_AI_API_KEY ? 'gemini' : 'mock';
}

/** The configured global cap, or null when unset/invalid (no global cap). */
export function globalDailyRequestCap(env: Env = process.env): number | null {
  const raw = env.SYLLA_GLOBAL_DAILY_REQUEST_CAP?.trim();
  if (!raw) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 ? n : null;
}

export const GLOBAL_WINDOW_MS = 24 * 60 * 60 * 1000;

export type GlobalCapDecision =
  | { allowed: true }
  | { allowed: false; reason: 'limit'; limit: number; resetAt: string }
  | { allowed: false; reason: 'unavailable' };

/**
 * Counts chat requests (every status: reserved, succeeded and failed all may
 * have cost tokens) in the last 24 hours and compares with the cap.
 *
 * The check runs before the per-identity reservation; concurrent requests can
 * overshoot by at most the number in flight, which the per-identity
 * concurrency lock keeps to one per user.
 */
export async function checkGlobalDailyCap(
  admin: SupabaseClient | null,
  cap: number,
  now: Date = new Date(),
): Promise<GlobalCapDecision> {
  if (!admin) return { allowed: false, reason: 'unavailable' };
  const since = new Date(now.getTime() - GLOBAL_WINDOW_MS).toISOString();
  const { count, error } = await admin
    .from('sylla_ai_requests')
    .select('id', { count: 'exact', head: true })
    .eq('kind', 'chat')
    .gte('created_at', since);
  if (error || typeof count !== 'number') return { allowed: false, reason: 'unavailable' };
  if (count < cap) return { allowed: true };

  // Capacity frees up when the oldest request in the window rolls off.
  const { data: oldest } = await admin
    .from('sylla_ai_requests')
    .select('created_at')
    .eq('kind', 'chat')
    .gte('created_at', since)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();
  const oldestAt = oldest?.created_at ? Date.parse(oldest.created_at) : NaN;
  const resetAt = Number.isNaN(oldestAt)
    ? new Date(now.getTime() + GLOBAL_WINDOW_MS)
    : new Date(oldestAt + GLOBAL_WINDOW_MS);
  return { allowed: false, reason: 'limit', limit: cap, resetAt: resetAt.toISOString() };
}
