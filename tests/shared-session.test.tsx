import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({ getSession: vi.fn(), onAuthStateChange: vi.fn() }));
vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => true,
  getSupabaseBrowserClient: () => ({ auth }),
}));

import { shareActivity } from '@/lib/sylla/shared-activity';
import { useAnonymousLimit } from '@/lib/sylla/usage-limit';

const signedIn = { data: { session: { user: { id: 'a', email: 'a@example.test' } } } };
const signedOut = { data: { session: null } };

beforeEach(() => {
  window.localStorage.clear();
  auth.onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe: () => {} } } });
});
afterEach(() => vi.clearAllMocks());

describe('free-message limit', () => {
  it('is never shown before the session check settles', async () => {
    let settle: (value: unknown) => void = () => {};
    auth.getSession.mockReturnValue(new Promise((resolve) => (settle = resolve)));
    const { result } = renderHook(() => useAnonymousLimit());
    expect(result.current.ready).toBe(false);
    await act(async () => settle(signedIn));
    expect(result.current).toMatchObject({ ready: true, isSignedIn: true, limitReached: false });
  });

  it('follows a sign-in and a sign-out made on Syllabus Sync', async () => {
    auth.getSession.mockResolvedValue(signedOut);
    const { result } = renderHook(() => useAnonymousLimit());
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.isSignedIn).toBe(false);

    auth.getSession.mockResolvedValue(signedIn);
    await act(async () => void window.dispatchEvent(new Event('focus')));
    expect(result.current.isSignedIn).toBe(true);

    auth.getSession.mockResolvedValue(signedOut);
    await act(async () => void window.dispatchEvent(new Event('focus')));
    expect(result.current.isSignedIn).toBe(false);
  });
});

it('shares activity with Syllabus Sync until stopped', () => {
  const stop = shareActivity();
  window.dispatchEvent(new Event('keydown'));
  expect(document.cookie).toMatch(/ss-last-active=\d+/);
  document.cookie = 'ss-last-active=; Max-Age=0; Path=/';
  stop();
  window.dispatchEvent(new Event('keydown'));
  expect(document.cookie).not.toContain('ss-last-active');
});
