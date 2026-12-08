import { getCloudflareContext } from '@opennextjs/cloudflare';
import type { ModelMessage } from 'ai';

/**
 * Cloudflare Workers AI through the Worker's `AI` binding: no API key exists
 * to leak, prompts stay inside the Cloudflare account that already hosts
 * Sylla, and Cloudflare doesn't train on them (docs/ai-compliance.md).
 */
const DEFAULT_MODEL = '@cf/google/gemma-4-26b-a4b-it';

export function workersAiModel(): string {
  return process.env.WORKERS_AI_MODEL ?? DEFAULT_MODEL;
}

interface AiBinding {
  run(model: string, input: Record<string, unknown>): Promise<ReadableStream<Uint8Array>>;
}

export type WorkersAiChunk =
  | { type: 'text'; text: string }
  | { type: 'usage'; inputTokens: number; outputTokens: number };

function plainText(content: ModelMessage['content']): string {
  if (typeof content === 'string') return content;
  return content.map((part) => (part.type === 'text' ? part.text : '')).join('');
}

/** A whole reply must finish within this; the database lock expires at 90 s. */
export const REPLY_TIMEOUT_MS = 60_000;

export type WorkersAiFailure = 'provider_refused' | 'provider_allowance' | 'provider_timeout' | 'provider_empty';

/** Never carries the provider's own message, which can quote the prompt. */
export class WorkersAiError extends Error {
  constructor(readonly reason: WorkersAiFailure) {
    super(reason);
    this.name = 'WorkersAiError';
  }
}

const FRIENDLY: Record<WorkersAiFailure, string> = {
  provider_refused: 'The AI service is busy or unavailable. Please try again in a few minutes.',
  provider_allowance: 'Sylla has reached its usage limit for today. Please try again tomorrow.',
  provider_timeout: 'That reply took too long. Please try again, perhaps with a shorter question.',
  provider_empty: 'Sylla couldn’t write a reply to that. Please try rewording it.',
};

export function friendlyWorkersAiError(error: unknown): string {
  return error instanceof WorkersAiError
    ? FRIENDLY[error.reason]
    : 'Sylla hit a problem generating a reply. Please try again.';
}

/** Rejects with a timeout error once `deadline` (ms since the epoch) passes. */
async function before<T>(deadline: number, work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new WorkersAiError('provider_timeout')),
      Math.max(0, deadline - Date.now()),
    );
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** Parses the server-sent events Workers AI returns. Reasoning is dropped. */
export async function* parseWorkersAiStream(
  stream: ReadableStream<Uint8Array>,
  deadline: number = Date.now() + REPLY_TIMEOUT_MS,
): AsyncGenerator<WorkersAiChunk> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let anyText = false;
  try {
    for (;;) {
      const { done, value } = await before(deadline, reader.read());
      buffer += done ? decoder.decode() + '\n' : decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        const payload = line.startsWith('data:') ? line.slice(5).trim() : '';
        if (!payload || payload === '[DONE]') continue;
        const event = JSON.parse(payload) as {
          response?: string;
          choices?: { delta?: { content?: string | null } }[];
          usage?: { prompt_tokens?: number; completion_tokens?: number };
        };
        // Some models send both shapes in one event: never count it twice.
        const text = event.choices ? event.choices[0]?.delta?.content : event.response;
        if (text) {
          anyText = true;
          yield { type: 'text', text };
        }
        // Only the closing summary event (no `choices`) has the totals.
        if (!event.choices && event.usage) {
          yield {
            type: 'usage',
            inputTokens: event.usage.prompt_tokens ?? 0,
            outputTokens: event.usage.completion_tokens ?? 0,
          };
        }
      }
      if (done) {
        if (!anyText) throw new WorkersAiError('provider_empty');
        return;
      }
    }
  } finally {
    // Also reached when the student stops the reply: stop paying for tokens.
    await reader.cancel().catch(() => {});
  }
}

export async function streamWorkersAi(input: {
  system: string;
  messages: ModelMessage[];
  maxOutputTokens: number;
}): Promise<AsyncGenerator<WorkersAiChunk>> {
  const { env } = await getCloudflareContext({ async: true });
  const ai = (env as { AI?: AiBinding }).AI;
  if (!ai) throw new Error('The AI binding is not configured.');
  const deadline = Date.now() + REPLY_TIMEOUT_MS;
  const run = ai.run(workersAiModel(), {
    messages: [
      { role: 'system', content: input.system },
      ...input.messages.map((m) => ({ role: m.role, content: plainText(m.content) })),
    ],
    max_tokens: input.maxOutputTokens,
    stream: true,
    // Otherwise hidden reasoning uses up the reply's token allowance.
    chat_template_kwargs: { enable_thinking: false },
  });
  try {
    return parseWorkersAiStream(await before(deadline, run), deadline);
  } catch (error) {
    if (error instanceof WorkersAiError) {
      // Timed out: if a reply turns up later, stop it.
      void run.then((late) => late.cancel()).catch(() => {});
      throw error;
    }
    const message = error instanceof Error ? error.message : '';
    // 4006: the account's free allowance for the day is used up.
    throw new WorkersAiError(
      /\b4006\b|daily free allocation/i.test(message) ? 'provider_allowance' : 'provider_refused',
    );
  }
}
