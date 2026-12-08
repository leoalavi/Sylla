/** The three locks on live AI, the consent endpoint and Workers AI streaming. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { aiProviderMode } from '@/lib/sylla/cost-controls';
import { AI_CONSENT_VERSION, resolveLiveAccess } from '@/lib/sylla/live-access';
import { friendlyWorkersAiError, parseWorkersAiStream, WorkersAiError, type WorkersAiChunk } from '@/lib/sylla/workers-ai';

const getUserMock = vi.fn();
let admin: unknown = null;
vi.mock('@/lib/supabase/server', () => ({
  createServerClient: async () => ({ auth: { getUser: getUserMock } }),
}));
vi.mock('@/lib/supabase/admin', () => ({ getSupabaseAdminClient: () => admin }));
const { POST, DELETE } = await import('@/app/api/sylla/consent/route');

type Row = { data: unknown; error?: unknown };
function fakeAdmin(tables: Record<string, Row>) {
  const writes: unknown[] = [];
  const client = {
    writes,
    from: (table: string) => {
      const row = { error: null, ...tables[table] };
      const chain = {
        select: () => chain,
        eq: (...args: unknown[]) => {
          writes.push(args);
          return chain;
        },
        maybeSingle: async () => row,
        upsert: async (value: unknown) => (writes.push(value), row),
        delete: () => ({ eq: async (...args: unknown[]) => (writes.push(args), row) }),
      };
      return chain;
    },
  };
  return client as never as Parameters<typeof resolveLiveAccess>[0] & { writes: unknown[] };
}
const ON = { data: { value: true } };
const AGREED = { data: { version: AI_CONSENT_VERSION } };
const USER = { id: 'student-a', is_anonymous: false };

describe('resolveLiveAccess', () => {
  const open = () => fakeAdmin({ app_config: ON, sylla_ai_consents: AGREED });

  it('is live only when every lock is open', async () => {
    expect(await resolveLiveAccess(open(), USER, 'workers-ai')).toBe('live');
    expect(await resolveLiveAccess(open(), USER, 'gemini')).toBe('live');
  });
  it('stays off when the deployment is in preview mode or has no database', async () => {
    expect(await resolveLiveAccess(open(), USER, 'mock')).toBe('off');
    expect(await resolveLiveAccess(null, USER, 'workers-ai')).toBe('off');
  });
  it.each([
    ['false', { data: { value: false } }],
    ['the string "true"', { data: { value: 'true' } }],
    ['missing', { data: null }],
    ['unreadable', { data: { value: true }, error: { message: 'x' } }],
  ])('stays off when the kill switch is %s', async (_name, app_config) => {
    const a = fakeAdmin({ app_config, sylla_ai_consents: AGREED });
    expect(await resolveLiveAccess(a, USER, 'workers-ai')).toBe('off');
  });
  it('never serves visitors or anonymous accounts', async () => {
    expect(await resolveLiveAccess(open(), null, 'workers-ai')).toBe('sign_in');
    expect(await resolveLiveAccess(open(), { ...USER, is_anonymous: true }, 'workers-ai')).toBe('sign_in');
  });
  it('asks when consent is missing or for an older notice, and is off if unreadable', async () => {
    const withConsent = (row: Row) => fakeAdmin({ app_config: ON, sylla_ai_consents: row });
    expect(await resolveLiveAccess(withConsent({ data: null }), USER, 'workers-ai')).toBe('consent');
    expect(await resolveLiveAccess(withConsent({ data: { version: 'old' } }), USER, 'workers-ai')).toBe('consent');
    expect(await resolveLiveAccess(withConsent({ ...AGREED, error: {} }), USER, 'workers-ai')).toBe('off');
  });
});

describe('aiProviderMode', () => {
  it('needs an explicit choice', () => {
    expect(aiProviderMode({ SYLLA_AI_PROVIDER: 'workers-ai' })).toBe('workers-ai');
    expect(aiProviderMode({ SYLLA_AI_PROVIDER: 'gemini' })).toBe('mock'); // no key
    expect(aiProviderMode({})).toBe('mock');
  });
});

describe('/api/sylla/consent', () => {
  const request = (body: unknown, origin: string | null = 'https://sylla.test', method = 'POST') =>
    new Request('https://sylla.test/api/sylla/consent', {
      method,
      headers: { host: 'sylla.test', 'content-type': 'application/json', ...(origin ? { origin } : {}) },
      body: method === 'POST' ? JSON.stringify(body) : undefined,
    });
  const good = { adult: true, version: AI_CONSENT_VERSION };

  beforeEach(() => {
    admin = fakeAdmin({ sylla_ai_consents: { data: null } });
    getUserMock.mockResolvedValue({ data: { user: USER } });
  });

  it("records consent for the session's own user, whatever the body claims", async () => {
    expect((await POST(request({ ...good, user_id: 'student-b' }))).status).toBe(200);
    expect((admin as { writes: unknown[] }).writes[0]).toMatchObject({ user_id: 'student-a' });
  });
  it('refuses other sites, missing confirmation, an old notice and signed-out visitors', async () => {
    expect((await POST(request(good, 'https://evil.test'))).status).toBe(403);
    expect((await POST(request(good, null))).status).toBe(403);
    expect((await POST(request({ ...good, adult: 'true' }))).status).toBe(400);
    expect((await POST(request({ ...good, version: 'old' }))).status).toBe(400);
    getUserMock.mockResolvedValue({ data: { user: null } });
    expect((await POST(request(good))).status).toBe(401);
    expect((await DELETE(request(null, 'https://sylla.test', 'DELETE'))).status).toBe(401);
    expect((admin as { writes: unknown[] }).writes).toHaveLength(0);
  });
  it('withdraws consent', async () => {
    expect((await DELETE(request(null, 'https://sylla.test', 'DELETE'))).status).toBe(200);
    expect((admin as { writes: unknown[] }).writes).toEqual([['user_id', 'student-a']]);
  });
});

describe('parseWorkersAiStream', () => {
  it('joins split events, drops reasoning, and reads the totals once', async () => {
    const sse =
      'data: {"choices":[{"delta":{"reasoning_content":"secret"}}],"usage":{"prompt_tokens":9}}\n\n' +
      'data: {"choices":[{"delta":{"content":"Plän "}}],"response":"Plän "}\n\n' +
      'data: {"response":"ahead"}\n\n' +
      'data: {"response":"","usage":{"prompt_tokens":31,"completion_tokens":20}}\n\ndata: [DONE]';
    const bytes = new TextEncoder().encode(sse);
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        for (let i = 0; i < bytes.length; i += 7) c.enqueue(bytes.slice(i, i + 7));
        c.close();
      },
    });
    const out: WorkersAiChunk[] = [];
    for await (const chunk of parseWorkersAiStream(stream)) out.push(chunk);
    expect(out).toEqual([
      { type: 'text', text: 'Plän ' },
      { type: 'text', text: 'ahead' },
      { type: 'usage', inputTokens: 31, outputTokens: 20 },
    ]);
  });

  const drain = async (stream: ReadableStream<Uint8Array>, deadline?: number) => {
    for await (const chunk of parseWorkersAiStream(stream, deadline)) void chunk;
  };
  it('gives up on a reply that stalls, and stops the provider', async () => {
    const cancel = vi.fn();
    const stalled = new ReadableStream<Uint8Array>({ cancel });
    await expect(drain(stalled, Date.now() + 20)).rejects.toMatchObject({ reason: 'provider_timeout' });
    expect(cancel).toHaveBeenCalled();
  });
  it('treats a reply with no text as a failure', async () => {
    await expect(drain(new Response('data: [DONE]\n').body!)).rejects.toMatchObject({ reason: 'provider_empty' });
  });
  it('never shows the provider’s own error text', () => {
    expect(friendlyWorkersAiError(new Error('prompt: my secret'))).not.toContain('secret');
    expect(friendlyWorkersAiError(new WorkersAiError('provider_allowance'))).toContain('limit for today');
  });
});
