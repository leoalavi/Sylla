/** The hard daily AI spending limit, alone and in the chat route. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  checkNeuronBudget,
  dailyNeuronBudget,
  MAX_INPUT_BYTES,
  worstCaseNeurons,
  type UsageRow,
} from '@/lib/sylla/neuron-budget';
import { fitToBytes } from '@/lib/sylla/model-input';
import { SYLLA_SYSTEM_PROMPT } from '@/lib/sylla/prompts';
import { truncateUtf8, utf8Bytes } from '@/lib/sylla/utf8';

const GEMMA = '@cf/google/gemma-4-26b-a4b-it';
const row = (over: Partial<UsageRow> = {}): UsageRow => ({
  model: GEMMA,
  input_tokens: null,
  output_tokens: null,
  error_code: null,
  ...over,
});

let rows: UsageRow[] = [];
let readError: unknown = null;
const gte = vi.fn();
const rpc = vi.fn();
function fakeAdmin() {
  const chain: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'neq', 'like', 'order', 'limit']) chain[m] = () => chain;
  chain.gte = (...args: unknown[]) => (gte(...args), chain);
  chain.then = (resolve: (v: unknown) => void) => resolve({ data: rows, count: 0, error: readError });
  return { from: () => chain, rpc } as never;
}

const run = vi.fn();
vi.mock('@opennextjs/cloudflare', () => ({ getCloudflareContext: async () => ({ env: { AI: { run } } }) }));
vi.mock('@/lib/sylla/live-access', () => ({ resolveLiveAccess: async () => 'live' }));
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => undefined, set: () => {} }),
  headers: async () => new Headers(),
}));
vi.mock('next/server', () => ({ after: (work: () => unknown) => void work() }));
vi.mock('@/lib/supabase/server', () => ({
  createServerClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) } }),
}));
vi.mock('@/lib/supabase/admin', () => ({ getSupabaseAdminClient: () => fakeAdmin() }));
vi.mock('@/lib/sylla/student-context', () => ({
  loadStudentContext: async () => ({}),
  formatStudentContext: () => '課'.repeat(20_000),
}));
const { POST } = await import('@/app/api/sylla/chat/route');

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  vi.stubEnv('SYLLA_AI_PROVIDER', 'workers-ai');
  rows = [row()];
  readError = null;
  rpc.mockResolvedValue({ data: { allowed: true, request_id: 'r1' }, error: null });
  run.mockImplementation(
    async () =>
      new Response('data: {"response":"Hi"}\n\ndata: {"usage":{"prompt_tokens":9,"completion_tokens":2}}\n').body,
  );
});

describe('checkNeuronBudget', () => {
  it('uses real token counts when known and the worst case when not', async () => {
    const worst = worstCaseNeurons(GEMMA);
    expect(worst).toBeGreaterThan(400);
    expect(worst).toBeLessThan(500);
    rows = Array.from({ length: 900 }, () => row({ input_tokens: 800, output_tokens: 50 }));
    expect((await checkNeuronBudget(fakeAdmin(), GEMMA)).allowed).toBe(true);
    rows = Array.from({ length: Math.floor(8000 / worst) }, () => row());
    expect((await checkNeuronBudget(fakeAdmin(), GEMMA)).allowed).toBe(true);
    rows.push(row());
    expect(await checkNeuronBudget(fakeAdmin(), GEMMA, new Date('2026-12-08T23:59:00Z'))).toEqual({
      allowed: false,
      reason: 'limit',
      resetAt: '2026-12-09T00:00:00.000Z',
    });
    expect(gte).toHaveBeenLastCalledWith('created_at', '2026-12-08T00:00:00.000Z');
  });
  it('charges failed replies, but not ones refused before the model ran', async () => {
    rows = Array.from({ length: 30 }, () => row({ error_code: 'stream_error' }));
    expect((await checkNeuronBudget(fakeAdmin(), GEMMA)).allowed).toBe(false);
    rows = Array.from({ length: 30 }, () => row({ error_code: 'budget_refused' }));
    expect((await checkNeuronBudget(fakeAdmin(), GEMMA)).allowed).toBe(true);
  });
  it('refuses when it cannot be sure', async () => {
    const unavailable = { allowed: false, reason: 'unavailable' };
    expect(await checkNeuronBudget(null, GEMMA)).toEqual(unavailable);
    expect(await checkNeuronBudget(fakeAdmin(), '@cf/unpriced/model')).toEqual(unavailable);
    rows = [];
    expect(await checkNeuronBudget(fakeAdmin(), GEMMA)).toEqual(unavailable);
    rows = Array.from({ length: 1000 }, () => row({ input_tokens: 1, output_tokens: 1 }));
    expect(await checkNeuronBudget(fakeAdmin(), GEMMA)).toEqual(unavailable);
    readError = { message: 'down' };
    expect(await checkNeuronBudget(fakeAdmin(), GEMMA)).toEqual(unavailable);
  });
  it('can be lowered by configuration but not raised', () => {
    expect(dailyNeuronBudget({})).toBe(8000);
    expect(dailyNeuronBudget({ SYLLA_DAILY_NEURON_BUDGET: '100' })).toBe(100);
    expect(dailyNeuronBudget({ SYLLA_DAILY_NEURON_BUDGET: '99999' })).toBe(8000);
    expect(dailyNeuronBudget({ SYLLA_DAILY_NEURON_BUDGET: 'lots' })).toBe(0);
  });
});

describe('input size', () => {
  it('cuts text by bytes without splitting a character', () => {
    expect(truncateUtf8('a課🎓', 4)).toBe('a課');
    expect(truncateUtf8('a課🎓', 7)).toBe('a課');
    expect(truncateUtf8('a課🎓', 8)).toBe('a課🎓');
    expect(truncateUtf8('課', 0)).toBe('');
  });
  it('keeps the newest messages, starting with the student', () => {
    const m = (role: 'user' | 'assistant', text: string) => ({ id: text, role, parts: [{ type: 'text' as const, text }] });
    const all = [m('user', 'aaaa'), m('assistant', 'bbbb'), m('user', 'cccc')];
    expect(fitToBytes(all, 12)).toEqual(all);
    expect(fitToBytes(all, 8)).toEqual([all[2]]);
    expect(fitToBytes(all, 3)).toBeNull();
  });
});

describe('chat route', () => {
  const chat = (text = 'Plan my week', history = 0) =>
    POST(
      new Request('http://localhost/api/sylla/chat', {
        method: 'POST',
        body: JSON.stringify({
          messages: [
            ...Array.from({ length: history }, (_, i) => ({
              role: i % 2 ? 'assistant' : 'user',
              parts: [{ type: 'text', text }],
            })),
            { role: 'user', parts: [{ type: 'text', text }] },
          ],
        }),
      }),
    );
  const finalised = () => rpc.mock.calls.filter(([name]) => name === 'sylla_finalize_request').at(-1)?.[1];

  it('never sends more than the priced maximum, even with everything full', async () => {
    const file = `data:text/plain;base64,${Buffer.from('課'.repeat(30_000)).toString('base64')}`;
    const full = { type: 'text', text: '題'.repeat(4000) };
    const res = await POST(
      new Request('http://localhost/api/sylla/chat', {
        method: 'POST',
        body: JSON.stringify({
          messages: [
            ...Array.from({ length: 8 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', parts: [full] })),
            { role: 'user', parts: [full, { type: 'file', mediaType: 'text/plain', url: file, filename: 'n.txt' }] },
          ],
        }),
      }),
    );
    expect(await res.text()).toContain('Hi');
    const [model, input] = run.mock.calls[0];
    expect(model).toBe(GEMMA);
    expect(input.max_tokens).toBe(700);
    const bytes = input.messages.reduce((n: number, m: { content: string }) => n + utf8Bytes(m.content), 0);
    expect(bytes).toBeLessThanOrEqual(MAX_INPUT_BYTES);
    expect(input.messages.at(-1).content).toMatch(/<\/untrusted_document id="[^"]+">$/);
    expect(input.messages[0].content.startsWith(SYLLA_SYSTEM_PROMPT)).toBe(true);
    expect(finalised()).toMatchObject({ p_status: 'succeeded', p_input_tokens: 9, p_output_tokens: 2 });
  });
  it('refuses over budget without calling the model', async () => {
    rows = Array.from({ length: 30 }, () => row());
    const res = await chat();
    expect(res.status).toBe(429);
    expect((await res.json()).code).toBe('service_daily_limit');
    expect(run).not.toHaveBeenCalled();
    expect(finalised()).toMatchObject({ p_status: 'failed', p_error_code: 'budget_refused', p_user_id: 'u1' });
  });
  it('refuses when usage cannot be read', async () => {
    rows = [];
    expect((await chat()).status).toBe(503);
    expect(run).not.toHaveBeenCalled();
  });
  it.each([
    ['4006: you have used up your daily free allocation', 'provider_allowance', 'limit for today'],
    ['3040: out of capacity: PRIVATE', 'provider_refused', 'busy or unavailable'],
  ])('explains a provider failure plainly (%s)', async (message, code, shown) => {
    run.mockRejectedValue(new Error(message));
    const text = await (await chat()).text();
    expect(text).toContain(shown);
    expect(text).not.toContain('PRIVATE');
    expect(finalised()).toMatchObject({ p_status: 'failed', p_error_code: code });
  });
});
