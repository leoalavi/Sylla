// Records (POST) or withdraws (DELETE) a student's agreement to live AI: that
// they are 18 or older and accept messages going to the AI provider. Written by
// the server for the session's own user only; the table has no client access.

import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { createServerClient } from '@/lib/supabase/server';
import { AI_CONSENT_VERSION } from '@/lib/sylla/live-access';
import { readLimitedJson } from '@/lib/sylla/read-limited-json';

function refuse(status: number, message: string) {
  return Response.json({ error: 'consent_error', message }, { status });
}

/** Browsers always send Origin on POST and DELETE; another site's is refused. */
function sameOrigin(req: Request): boolean {
  const origin = req.headers.get('origin');
  const host = req.headers.get('host');
  try {
    return Boolean(origin && host) && new URL(origin!).host === host;
  } catch {
    return false;
  }
}

async function session() {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user && !user.is_anonymous ? user : null;
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) return refuse(403, 'Request refused.');
  const body = await readLimitedJson(req, 1024);
  const value = body.ok ? (body.value as { adult?: unknown; version?: unknown } | null) : null;
  if (value?.adult !== true || value.version !== AI_CONSENT_VERSION) {
    return refuse(400, 'Please confirm the current notice.');
  }
  const user = await session();
  if (!user) return refuse(401, 'Sign in first.');
  const admin = getSupabaseAdminClient();
  if (!admin) return refuse(503, 'Not available right now.');
  const { error } = await admin.from('sylla_ai_consents').upsert({
    user_id: user.id,
    version: AI_CONSENT_VERSION,
    confirmed_at: new Date().toISOString(),
  });
  return error ? refuse(503, 'Not available right now.') : Response.json({ ok: true });
}

export async function DELETE(req: Request) {
  if (!sameOrigin(req)) return refuse(403, 'Request refused.');
  const user = await session();
  if (!user) return refuse(401, 'Sign in first.');
  const admin = getSupabaseAdminClient();
  if (!admin) return refuse(503, 'Not available right now.');
  const { error } = await admin.from('sylla_ai_consents').delete().eq('user_id', user.id);
  return error ? refuse(503, 'Not available right now.') : Response.json({ ok: true });
}
