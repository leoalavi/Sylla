'use client';

import { useEffect, useState } from 'react';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { watchSession } from '@/lib/supabase/watch-session';

export interface SessionState {
  /** false until the initial session check settles (or instantly when Supabase is unconfigured). */
  ready: boolean;
  isSignedIn: boolean;
  email: string | null;
}

/**
 * Shared Supabase session state (same project/user base as Syllabus Sync).
 * Handles the unconfigured-env case by resolving to signed-out demo mode.
 */
export function useSupabaseSession(): SessionState {
  const [state, setState] = useState<SessionState>({
    ready: !isSupabaseConfigured(),
    isSignedIn: false,
    email: null,
  });

  useEffect(
    () =>
      watchSession((session) =>
        setState({ ready: true, isSignedIn: Boolean(session), email: session?.user.email ?? null }),
      ),
    [],
  );

  return state;
}
