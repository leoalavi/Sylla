import type { Session } from '@supabase/supabase-js';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';

/**
 * Calls back with the current session now and whenever it may have changed.
 *
 * Students sign in and out on Syllabus Sync, a different origin that shares
 * Sylla's auth cookie but not its auth events. So the cookie is re-read each
 * time this page is looked at again; otherwise an open Sylla tab would keep
 * showing the old account after a sign-out, or stay signed out after a sign-in.
 *
 * Without Supabase (local demo mode) it reports signed out.
 */
export function watchSession(onChange: (session: Session | null) => void): () => void {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) {
    onChange(null);
    return () => {};
  }

  let cancelled = false;
  const check = () => {
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!cancelled) onChange(data.session);
      })
      .catch(() => {}); // Keep the last known state; the next check retries.
  };
  const checkIfVisible = () => {
    if (document.visibilityState === 'visible') check();
  };

  check();
  const {
    data: { subscription },
  } = supabase.auth.onAuthStateChange((_event, session) => {
    if (!cancelled) onChange(session);
  });
  window.addEventListener('focus', check);
  window.addEventListener('pageshow', check);
  document.addEventListener('visibilitychange', checkIfVisible);

  return () => {
    cancelled = true;
    subscription.unsubscribe();
    window.removeEventListener('focus', check);
    window.removeEventListener('pageshow', check);
    document.removeEventListener('visibilitychange', checkIfVisible);
  };
}
