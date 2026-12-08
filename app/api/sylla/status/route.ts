// Tells the client, honestly, what this visitor's messages will get: preview
// replies or live AI, and whether signing in or agreeing would change that.
// Never exposes keys or configuration.

import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { createServerClient } from '@/lib/supabase/server';
import { aiProviderMode } from '@/lib/sylla/cost-controls';
import { AI_CONSENT_VERSION, resolveLiveAccess, type LiveAccess } from '@/lib/sylla/live-access';

export const dynamic = 'force-dynamic';

const PROVIDER_NAMES = { gemini: 'Google', 'workers-ai': 'Cloudflare', mock: null } as const;

export async function GET() {
  const mode = aiProviderMode();
  let access: LiveAccess = 'off';
  // Preview mode (the usual case) needs no session or database lookup.
  if (mode !== 'mock') {
    const supabase = await createServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    access = await resolveLiveAccess(getSupabaseAdminClient(), user, mode);
  }
  return Response.json(
    {
      aiConfigured: access === 'live',
      access,
      provider: PROVIDER_NAMES[mode],
      consentVersion: AI_CONSENT_VERSION,
    },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}
