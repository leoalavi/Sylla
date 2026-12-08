'use client';

import { useCallback, useSyncExternalStore, useEffect } from 'react';
import type { LiveAccess } from '@/lib/sylla/live-access';
import { useSupabaseSession } from '@/lib/supabase/use-session';

export interface AiStatus {
  /** True only when THIS visitor's messages get live AI. */
  aiConfigured: boolean;
  access: LiveAccess;
  provider: string | null;
  consentVersion: string | null;
}

const OFF: AiStatus = { aiConfigured: false, access: 'off', provider: null, consentVersion: null };

// Shared by every component on the page, and fetched again when the visitor
// signs in or out, because the answer depends on who they are.
let status: AiStatus | null = null;
let loadedFor: string | null = null;
let generation = 0;
const listeners = new Set<() => void>();

async function load(): Promise<void> {
  const mine = ++generation;
  let next = OFF;
  try {
    const res = await fetch('/api/sylla/status');
    if (res.ok) next = { ...OFF, ...((await res.json()) as Partial<AiStatus>) };
  } catch {
    // Treated as off.
  }
  if (mine !== generation) return; // a newer request has replaced this one
  status = next;
  listeners.forEach((notify) => notify());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** null while loading. */
export function useAIStatus(): { status: AiStatus | null; refresh: () => Promise<void> } {
  const session = useSupabaseSession();
  const key = session.ready ? (session.email ?? String(session.isSignedIn)) : null;
  const value = useSyncExternalStore(
    subscribe,
    () => status,
    () => null,
  );

  useEffect(() => {
    if (key === null || key === loadedFor) return;
    loadedFor = key;
    void load();
  }, [key]);

  return { status: value, refresh: useCallback(() => load(), []) };
}

/** null while loading; then true when this visitor gets live AI. */
export function useAIConfigured(): boolean | null {
  return useAIStatus().status?.aiConfigured ?? null;
}
