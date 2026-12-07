'use client';

import { useCallback, useSyncExternalStore } from 'react';
import { FREE_MESSAGE_LIMIT, FREE_MESSAGE_STORAGE_KEY } from '@/lib/sylla/config';
import { useSupabaseSession } from '@/lib/supabase/use-session';

// The anonymous counter lives in localStorage, exposed to React through a
// tiny external store so reads stay hydration-safe (server snapshot is 0).
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // Keep multiple open tabs in sync.
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

function readStoredCount(): number {
  try {
    const raw = window.localStorage.getItem(FREE_MESSAGE_STORAGE_KEY);
    const parsed = raw === null ? 0 : Number.parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  } catch {
    // localStorage unavailable (private mode / blocked) — treat as fresh.
    return 0;
  }
}

function incrementStoredCount(): void {
  try {
    window.localStorage.setItem(FREE_MESSAGE_STORAGE_KEY, String(readStoredCount() + 1));
  } catch {
    // Ignore storage failures; the send itself still goes through.
  }
  listeners.forEach((listener) => listener());
}

/**
 * Tracks the anonymous free-message allowance in localStorage and lifts the
 * limit for signed-in Supabase users.
 *
 * STANDALONE MODE ONLY: the embedded assistant inside Syllabus Sync never
 * uses this hook — its users are always signed in via the host app session.
 *
 * This is only a hint for visitors. The real limits are enforced on the server
 * (docs/quota-and-cost-control.md).
 */
export function useAnonymousLimit() {
  const usedCount = useSyncExternalStore(subscribe, readStoredCount, () => 0);
  // Flips to true only on the client, after hydration.
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const { ready: sessionReady, isSignedIn } = useSupabaseSession();
  // Until the session check settles, nobody is treated as anonymous: a
  // signed-in student must never be shown the free-message limit.
  const ready = hydrated && sessionReady;

  const recordMessageSent = useCallback(() => {
    if (!ready || isSignedIn) return;
    incrementStoredCount();
  }, [ready, isSignedIn]);

  const remaining = Math.max(0, FREE_MESSAGE_LIMIT - usedCount);
  const limitReached = ready && !isSignedIn && remaining === 0;

  return { ready, isSignedIn, remaining, limitReached, recordMessageSent };
}
