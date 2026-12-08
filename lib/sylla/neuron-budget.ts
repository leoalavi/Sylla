import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * The hard daily spending limit for Workers AI, in Cloudflare's unit, neurons.
 *
 * Cloudflare gives 10,000 free neurons per UTC day. The Workers Free plan then
 * refuses; Workers Paid would bill. This stops at 8,000 on either plan, so a
 * plan change can't start costing money by accident.
 *
 * It holds because a request's worst case is known before it's sent: input is
 * cut to MAX_INPUT_BYTES (a token is at least one byte, in any language) and
 * output to the tier's token limit.
 */
const DAILY_NEURON_BUDGET = 8_000;

/** Neurons per million tokens. A model without a price here can't be used. */
const PRICES: Record<string, { input: number; output: number }> = {
  // https://developers.cloudflare.com/workers-ai/platform/pricing/ (8 December 2026)
  '@cf/google/gemma-4-26b-a4b-it': { input: 9_091, output: 27_273 },
};

/** Everything sent to the model for one reply, including the instructions. */
export const MAX_INPUT_BYTES = 48_000;
/** Allows for the markers the model's chat template adds around each message. */
const TEMPLATE_TOKENS = 500;
const MAX_OUTPUT_TOKENS = 700;
const MAX_ROWS = 1_000; // Supabase returns at most this many

/** Refused before the model ran, so they cost nothing. */
export const UNCHARGED_ERRORS = ['budget_refused', 'provider_refused', 'provider_allowance'];

function neurons(model: string, inputTokens: number, outputTokens: number): number {
  const price = PRICES[model];
  return price ? (inputTokens * price.input + outputTokens * price.output) / 1e6 : Infinity;
}

export function worstCaseNeurons(model: string): number {
  return neurons(model, MAX_INPUT_BYTES + TEMPLATE_TOKENS, MAX_OUTPUT_TOKENS);
}

export interface UsageRow {
  model: string | null;
  input_tokens: number | null;
  output_tokens: number | null;
  error_code: string | null;
}

/** What a request cost, or the most it could have if that isn't known. */
function rowNeurons(row: UsageRow): number {
  if (row.error_code && UNCHARGED_ERRORS.includes(row.error_code)) return 0;
  const model = row.model ?? '';
  return row.input_tokens && row.output_tokens
    ? neurons(model, row.input_tokens, row.output_tokens)
    : worstCaseNeurons(model);
}

/** SYLLA_DAILY_NEURON_BUDGET can lower the limit, never raise it. */
export function dailyNeuronBudget(env: Readonly<Record<string, string | undefined>> = process.env): number {
  const raw = env.SYLLA_DAILY_NEURON_BUDGET?.trim();
  if (!raw) return DAILY_NEURON_BUDGET;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.min(n, DAILY_NEURON_BUDGET) : 0;
}

export type BudgetDecision =
  | { allowed: true }
  | { allowed: false; reason: 'limit'; resetAt: string }
  | { allowed: false; reason: 'unavailable' };

/**
 * Call AFTER reserving the request: its own row is then included at its worst
 * case, and simultaneous requests see each other, so together they can be
 * refused needlessly but can't overspend.
 */
export async function checkNeuronBudget(
  admin: SupabaseClient | null,
  model: string,
  now: Date = new Date(),
): Promise<BudgetDecision> {
  if (!admin || !PRICES[model]) return { allowed: false, reason: 'unavailable' };
  const midnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  try {
    const { data, error } = await admin
      .from('sylla_ai_requests')
      .select('model,input_tokens,output_tokens,error_code')
      .eq('kind', 'chat')
      .like('model', '@cf/%')
      .gte('created_at', new Date(midnight).toISOString())
      .limit(MAX_ROWS);
    // No rows means the reservation isn't visible: don't trust the total.
    if (error || !data || data.length === 0 || data.length >= MAX_ROWS) {
      return { allowed: false, reason: 'unavailable' };
    }
    const used = (data as UsageRow[]).reduce((sum, row) => sum + rowNeurons(row), 0);
    if (used <= dailyNeuronBudget()) return { allowed: true };
    return { allowed: false, reason: 'limit', resetAt: new Date(midnight + 86_400_000).toISOString() };
  } catch {
    return { allowed: false, reason: 'unavailable' };
  }
}
