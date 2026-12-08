/**
 * Deployment-level cost controls: the mock kill switch and the global daily
 * request ceiling (lib/sylla/cost-controls.ts), and how the chat route uses
 * them. The ceiling must fail closed.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  aiProviderMode,
  checkGlobalDailyCap,
  globalDailyRequestCap,
} from '@/lib/sylla/cost-controls';

const streamTextMock = vi.fn();
let adminClient: unknown = null;

vi.mock('ai', async (importOriginal) => {
  const actual = await importOriginal<typeof import('ai')>();
  return {
    ...actual,
    streamText: (args: unknown) => {
      streamTextMock(args);
      return { stream: new ReadableStream({ start: (c) => c.close() }) };
    },
    toUIMessageStream: () => new ReadableStream({ start: (c) => c.close() }),
  };
});
// Who may use live AI is tested in live-access.test.ts; here everyone signed in may.
vi.mock('@/lib/sylla/live-access', () => ({
  resolveLiveAccess: async (_admin: unknown, user: unknown, mode: string) =>
    mode === 'mock' ? 'off' : user ? 'live' : 'sign_in',
}));
vi.mock('@ai-sdk/google', () => ({ google: (model: string) => ({ model }) }));
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => undefined, set: () => {} }),
  headers: async () => new Headers(),
}));
vi.mock('next/server', () => ({ after: () => {} }));
vi.mock('@/lib/supabase/server', () => ({
  createServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: '11111111-1111-1111-1111-111111111111' } } }) },
  }),
}));
vi.mock('@/lib/supabase/admin', () => ({ getSupabaseAdminClient: () => adminClient }));
vi.mock('@/lib/sylla/student-context', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/sylla/student-context')>();
  return { ...actual, loadStudentContext: async () => ({ units: [], deadlines: [], todos: [] }) };
});

/** A fake admin client whose usage count is `count` (or an error). */
function fakeAdmin({ count, error = null, reserve = true }: { count: number | null; error?: unknown; reserve?: boolean }) {
  const chain: Record<string, unknown> = {};
  const result = { count, error, data: { created_at: '2026-12-01T00:00:00.000Z' } };
  for (const m of ['select', 'eq', 'neq', 'like', 'gte', 'order', 'limit']) chain[m] = () => chain;
  chain.maybeSingle = async () => result;
  chain.then = (resolve: (v: unknown) => void) => resolve(result);
  return {
    from: () => chain,
    rpc: vi.fn(async () => ({
      data: reserve ? { allowed: true, request_id: 'r1' } : { allowed: false },
      error: null,
    })),
  };
}

const { POST } = await import('@/app/api/sylla/chat/route');
const chat = () =>
  new Request('http://localhost/api/sylla/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ messages: [{ role: 'user', parts: [{ type: 'text', text: 'Plan my week' }] }] }),
  });

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  vi.stubEnv('NODE_ENV', 'test');
  vi.stubEnv('GOOGLE_GENERATIVE_AI_API_KEY', 'test-key');
  vi.stubEnv('SYLLA_AI_PROVIDER', 'gemini'); // live AI is opt-in
  adminClient = null;
});

describe('aiProviderMode', () => {
  it('uses Gemini only on an explicit opt-in with a key (fail-safe default)', () => {
    // A configured key alone must NOT enable live AI (3 Dec 2026 containment).
    expect(aiProviderMode({ GOOGLE_GENERATIVE_AI_API_KEY: 'k' })).toBe('mock');
    expect(aiProviderMode({ GOOGLE_GENERATIVE_AI_API_KEY: 'k', SYLLA_AI_PROVIDER: 'gemini' })).toBe('gemini');
    expect(aiProviderMode({ GOOGLE_GENERATIVE_AI_API_KEY: 'k', SYLLA_AI_PROVIDER: ' Gemini ' })).toBe('gemini');
    expect(aiProviderMode({ SYLLA_AI_PROVIDER: 'gemini' })).toBe('mock');
    expect(aiProviderMode({ GOOGLE_GENERATIVE_AI_API_KEY: 'k', SYLLA_AI_PROVIDER: 'live' })).toBe('mock');
    expect(aiProviderMode({})).toBe('mock');
    expect(aiProviderMode({ GOOGLE_GENERATIVE_AI_API_KEY: 'k', SYLLA_AI_PROVIDER: 'mock' })).toBe('mock');
    expect(aiProviderMode({ GOOGLE_GENERATIVE_AI_API_KEY: 'k', SYLLA_AI_PROVIDER: ' MOCK ' })).toBe('mock');
  });
});

describe('globalDailyRequestCap', () => {
  it('parses a non-negative integer and otherwise uses the default', () => {
    expect(globalDailyRequestCap({})).toBe(50);
    expect(globalDailyRequestCap({ SYLLA_GLOBAL_DAILY_REQUEST_CAP: '150' })).toBe(150);
    expect(globalDailyRequestCap({ SYLLA_GLOBAL_DAILY_REQUEST_CAP: '0' })).toBe(0);
    expect(globalDailyRequestCap({ SYLLA_GLOBAL_DAILY_REQUEST_CAP: '-1' })).toBe(50);
    expect(globalDailyRequestCap({ SYLLA_GLOBAL_DAILY_REQUEST_CAP: 'lots' })).toBe(50);
  });
});

describe('checkGlobalDailyCap', () => {
  it('allows below the cap and refuses at it, with a reset time', async () => {
    expect(await checkGlobalDailyCap(fakeAdmin({ count: 9 }) as never, 10)).toEqual({ allowed: true });
    const refused = await checkGlobalDailyCap(fakeAdmin({ count: 10 }) as never, 10);
    expect(refused).toMatchObject({ allowed: false, reason: 'limit', limit: 10 });
    expect(refused.allowed === false && refused.reason === 'limit' && refused.resetAt).toBe('2026-12-02T00:00:00.000Z');
  });

  it('fails closed without a client or when counting fails', async () => {
    expect(await checkGlobalDailyCap(null, 10)).toEqual({ allowed: false, reason: 'unavailable' });
    expect(await checkGlobalDailyCap(fakeAdmin({ count: null, error: { message: 'x' } }) as never, 10)).toEqual({
      allowed: false,
      reason: 'unavailable',
    });
  });
});

describe('chat route with cost controls', () => {
  it('refuses with 429 service_daily_limit once the global cap is reached', async () => {
    vi.stubEnv('SYLLA_GLOBAL_DAILY_REQUEST_CAP', '5');
    adminClient = fakeAdmin({ count: 5 });
    const res = await POST(chat());
    expect(res.status).toBe(429);
    expect((await res.json()).code).toBe('service_daily_limit');
    expect(streamTextMock).not.toHaveBeenCalled();
  });

  it('refuses with 503 when the cap is set but usage cannot be counted', async () => {
    vi.stubEnv('SYLLA_GLOBAL_DAILY_REQUEST_CAP', '5');
    adminClient = fakeAdmin({ count: null, error: { message: 'db down' } });
    const res = await POST(chat());
    expect(res.status).toBe(503);
    expect(streamTextMock).not.toHaveBeenCalled();
  });

  it('never calls Gemini when SYLLA_AI_PROVIDER=mock, even with a key', async () => {
    vi.stubEnv('SYLLA_AI_PROVIDER', 'mock');
    vi.stubEnv('SYLLA_GLOBAL_DAILY_REQUEST_CAP', '5');
    adminClient = fakeAdmin({ count: 5 }); // cap reached, but mock costs nothing
    const res = await POST(chat());
    expect(res.status).toBe(200);
    expect(streamTextMock).not.toHaveBeenCalled();
  });
});
