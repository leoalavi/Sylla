'use client';

import { useEffect } from 'react';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';
import { watchSession } from '@/lib/supabase/watch-session';
import { shareActivity } from '@/lib/sylla/shared-activity';
import { scopeForUser, setStorageScope } from '@/lib/sylla/store';
import { loadStudentUnits, setStudentUnits } from '@/lib/sylla/student-units';

/**
 * Points Sylla's private browser storage (chat history, drafts, saved items,
 * study plans) at the signed-in account, or at the anonymous bucket when
 * signed out. Signing out, or switching to another account, therefore never
 * shows the previous person's history on a shared browser.
 *
 * Also loads the signed-in student's own units for the unit picker.
 *
 * While signed in, also tells Syllabus Sync's inactivity timer that the student
 * is active.
 *
 * Renders nothing. Mounted once by AppShell, for both the standalone app and
 * the panel embedded in Syllabus Sync.
 */
export function StorageScopeSync() {
  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      // Supabase not configured (local demo mode): nobody can sign in.
      setStorageScope(scopeForUser(null));
      return;
    }

    let loadedFor: string | null = null;
    let stopSharing: (() => void) | null = null;
    const apply = (userId: string | undefined) => {
      setStorageScope(scopeForUser(userId));
      if (!userId) {
        loadedFor = null;
        setStudentUnits([]);
        stopSharing?.();
        stopSharing = null;
      } else {
        stopSharing ??= shareActivity();
        if (loadedFor !== userId) {
          loadedFor = userId;
          void loadStudentUnits(supabase, userId);
        }
      }
    };
    const stopWatching = watchSession((session) => apply(session?.user.id));
    return () => {
      stopWatching();
      stopSharing?.();
    };
  }, []);

  return null;
}
