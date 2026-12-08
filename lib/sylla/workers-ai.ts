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

/** Parses the server-sent events Workers AI returns. Reasoning is dropped. */
export async function* parseWorkersAiStream(
  stream: ReadableStream<Uint8Array>,
): AsyncGenerator<WorkersAiChunk> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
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
        if (text) yield { type: 'text', text };
        // Only the closing summary event (no `choices`) has the totals.
        if (!event.choices && event.usage) {
          yield {
            type: 'usage',
            inputTokens: event.usage.prompt_tokens ?? 0,
            outputTokens: event.usage.completion_tokens ?? 0,
          };
        }
      }
      if (done) return;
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
  const stream = await ai.run(workersAiModel(), {
    messages: [
      { role: 'system', content: input.system },
      ...input.messages.map((m) => ({ role: m.role, content: plainText(m.content) })),
    ],
    max_tokens: input.maxOutputTokens,
    stream: true,
    // Otherwise hidden reasoning uses up the reply's token allowance.
    chat_template_kwargs: { enable_thinking: false },
  });
  return parseWorkersAiStream(stream);
}
