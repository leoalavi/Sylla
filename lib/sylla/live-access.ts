import type { SupabaseClient, User } from '@supabase/supabase-js';
import { aiProviderMode, type AiProviderMode } from '@/lib/sylla/cost-controls';

/**
 * Who may get live AI. Three independent locks, all server-side, all closed by
 * default, and any failure to read one counts as closed:
 *
 *   1. SYLLA_AI_PROVIDER (deployment): which provider, "mock" by default.
 *   2. app_config 'sylla_live_ai' (database): the kill switch. It takes effect
 *      on the next message, with no deploy.
 *   3. The student: signed in, confirmed 18+, and agreed to the current notice.
 *
 * Everyone else gets the labelled preview replies; nothing they type is sent
 * to an AI provider. See docs/live-ai-requirements.md.
 */

/** Change this when the notice changes materially: everyone is asked again. */
export const AI_CONSENT_VERSION = '2026-12-08';

export type LiveAccess = 'off' | 'sign_in' | 'consent' | 'live';

/** Reads the database kill switch. Only an explicit JSON `true` is on. */
async function liveAiSwitchedOn(admin: SupabaseClient): Promise<boolean> {
  const { data, error } = await admin
    .from('app_config')
    .select('value')
    .eq('key', 'sylla_live_ai')
    .maybeSingle();
  return !error && data?.value === true;
}

export async function resolveLiveAccess(
  admin: SupabaseClient | null,
  user: Pick<User, 'id' | 'is_anonymous'> | null,
  mode: AiProviderMode = aiProviderMode(),
): Promise<LiveAccess> {
  if (mode === 'mock' || !admin) return 'off';
  try {
    if (!(await liveAiSwitchedOn(admin))) return 'off';
    if (!user || user.is_anonymous) return 'sign_in';
    const { data, error } = await admin
      .from('sylla_ai_consents')
      .select('version')
      .eq('user_id', user.id)
      .maybeSingle();
    if (error) return 'off';
    return data?.version === AI_CONSENT_VERSION ? 'live' : 'consent';
  } catch {
    return 'off';
  }
}
