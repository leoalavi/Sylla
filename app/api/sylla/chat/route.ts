import { google } from '@ai-sdk/google';
import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  streamText,
  toUIMessageStream,
  type UIMessage,
} from 'ai';
import { cookies, headers } from 'next/headers';
import { after } from 'next/server';
import { extractPdfText, extractPlainText } from '@/lib/sylla/files/validate-pdf';
import { parseDataUrl } from '@/lib/sylla/files/data-url';
import { buildQuotaErrorBody } from '@/lib/sylla/quota/errors';
import { resolveIdentity } from '@/lib/sylla/quota/identity';
import { ANON_LIMITS, AUTH_LIMITS } from '@/lib/sylla/quota/limits';
import { finalizeRequest, reserveChatQuota, reserveUploadQuota } from '@/lib/sylla/quota/service';
import { validateFileUploadPolicy, validateMessageLength, type FilePartLike } from '@/lib/sylla/quota/validate';
import { buildSyllaSystemPrompt } from '@/lib/sylla/prompts';
import {
  buildModelInputMessages,
  fitToBytes,
  formatUntrustedDocument,
  MAX_CONTEXT_BYTES,
  MAX_DOCUMENT_BYTES,
} from '@/lib/sylla/model-input';
import { checkNeuronBudget, MAX_INPUT_BYTES } from '@/lib/sylla/neuron-budget';
import { truncateUtf8, utf8Bytes } from '@/lib/sylla/utf8';
import { formatStudentContext, loadStudentContext } from '@/lib/sylla/student-context';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { readLimitedJson } from '@/lib/sylla/read-limited-json';
import { createServerClient } from '@/lib/supabase/server';
import { resolveLiveAccess } from '@/lib/sylla/live-access';
import { friendlyWorkersAiError, streamWorkersAi, WorkersAiError, workersAiModel } from '@/lib/sylla/workers-ai';
import { aiProviderMode, checkGlobalDailyCap, globalDailyRequestCap } from '@/lib/sylla/cost-controls';

export const maxDuration = 60;

// Payload sanity limit before any tier-specific truncation below.
const MAX_MESSAGES = 40;

// Allow overriding the Gemini model via env without a code change/redeploy.
// Verified against the live ListModels endpoint for the configured project
// before use — see docs/quota-and-cost-control.md. Never let a client
// choose the model; this is the only place it is read.
const GEMINI_MODEL = process.env.GEMINI_MODEL ?? 'gemini-3.5-flash-lite';

// ============================================================================
// Cost-control / abuse-prevention pipeline for Sylla's Gemini chat:
//   1. Parse + basic shape validation (400, no quota consumed).
//   2. Resolve identity: authenticated (Supabase user) or anonymous
//      (durable cookie + salted IP hash) — see lib/sylla/quota/identity.ts.
//   3. Validate message length + file policy (400/403, no quota consumed).
//   4. If a file is attached: extract text (rejecting encrypted/malformed/
//      oversized PDFs before any quota or Gemini call), then reserve upload
//      quota (429 on limit).
//   5. Reserve chat quota — the SOLE atomic gate against concurrent bypass,
//      enforced in Postgres (supabase/migrations/…_sylla_ai_usage_and_quota.sql).
//      429 with a structured {code, limit, resetAt} body on rejection.
//   6. Truncate context, call Gemini with maxOutputTokens capped per tier.
//   7. Finalize (mark succeeded/failed + record token usage) via after(),
//      so a request that began processing is logged even if the stream
//      later fails, errors, or the client disconnects.
//
// Quota enforcement REQUIRES SUPABASE_SERVICE_ROLE_KEY to be configured. In
// its absence (e.g. local dev without a linked Supabase project), all
// enforcement is skipped and a warning is logged — Sylla remains usable, but
// is NOT protected from abuse. Never run a real GOOGLE_GENERATIVE_AI_API_KEY
// in production without it configured.
// ============================================================================

/**
 * The client IP for the anonymous quota. On Cloudflare Workers the
 * authoritative value is CF-Connecting-IP, which Cloudflare always overwrites.
 * It is trusted only there: on any other host a client could send that header
 * itself to dodge the anonymous limit.
 */
function clientIpHeader(requestHeaders: Headers): string | null {
  if (process.env.DEPLOYMENT_PLATFORM === 'cloudflare') {
    const cfIp = requestHeaders.get('cf-connecting-ip');
    if (cfIp) return cfIp;
  }
  return requestHeaders.get('x-forwarded-for');
}

function jsonError(message: string, status: number) {
  return Response.json({ error: 'validation_error', message }, { status });
}

function unavailable() {
  return Response.json(
    { error: 'service_unavailable', message: 'Sylla is temporarily unavailable. Please try again later.' },
    { status: 503 },
  );
}

function findLastUserMessage(messages: UIMessage[]): UIMessage | undefined {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === 'user') return messages[i];
  }
  return undefined;
}

function textOf(message: UIMessage): string {
  return message.parts
    .filter((p): p is Extract<typeof p, { type: 'text' }> => p.type === 'text')
    .map((p) => p.text)
    .join('');
}

function fileParts(message: UIMessage) {
  return message.parts.filter(
    (p): p is Extract<typeof p, { type: 'file' }> => p.type === 'file',
  );
}

// A 5 MB upload is ~6.7 MB as base64 inside JSON, plus the chat history.
// Anything larger is refused before the body is read.
const MAX_REQUEST_BYTES = 8 * 1024 * 1024;

export async function POST(req: Request) {
  // ---- 0+1. Size guard and parse ----
  // The limit is enforced while the body streams in, so a chunked body without
  // Content-Length can't bypass it (lib/sylla/read-limited-json.ts).
  const read = await readLimitedJson(req, MAX_REQUEST_BYTES);
  if (!read.ok) {
    return read.reason === 'too_large'
      ? jsonError('Request is too large.', 413)
      : jsonError('Invalid JSON body', 400);
  }
  const body = read.value as { messages?: unknown } | null;
  if (!body || typeof body !== 'object' || !Array.isArray(body.messages) || body.messages.length === 0) {
    return jsonError('messages array is required', 400);
  }
  // Shape check: anything that isn't { role, parts: [] } is dropped here
  // rather than crashing later code (which would surface as a 500).
  const messages: UIMessage[] = (body.messages as unknown[])
    .filter(
      (m): m is UIMessage =>
        typeof m === 'object' &&
        m !== null &&
        typeof (m as UIMessage).role === 'string' &&
        Array.isArray((m as UIMessage).parts),
    )
    .slice(-MAX_MESSAGES);

  const lastUserMessage = findLastUserMessage(messages);
  if (!lastUserMessage) {
    return jsonError('No user message found', 400);
  }
  const userText = textOf(lastUserMessage);
  const attachedFiles = fileParts(lastUserMessage);

  // ---- 2. Identity ----
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const isAuthenticated = Boolean(user);

  const cookieStore = await cookies();
  const requestHeaders = await headers();
  const identity = resolveIdentity(
    user?.id ?? null,
    cookieStore,
    clientIpHeader(requestHeaders),
    process.env.SYLLA_IP_HASH_SALT,
  );

  // ---- 3. Validation (no quota consumed on failure) ----
  const lengthCheck = validateMessageLength(userText, isAuthenticated);
  if (!lengthCheck.ok) return jsonError(lengthCheck.message, 400);

  const parsedFiles = attachedFiles
    .map((part) => ({ part, parsed: parseDataUrl(part.url) }))
    .filter((f): f is { part: (typeof attachedFiles)[number]; parsed: NonNullable<ReturnType<typeof parseDataUrl>> } =>
      f.parsed !== null,
    );
  if (attachedFiles.length > 0 && parsedFiles.length !== attachedFiles.length) {
    return jsonError('Attached file could not be read.', 400);
  }
  const filePolicyInput: FilePartLike[] = parsedFiles.map(({ part, parsed }) => ({
    mediaType: part.mediaType || parsed.mediaType,
    byteLength: parsed.buffer.length,
  }));
  const filePolicy = validateFileUploadPolicy(filePolicyInput, isAuthenticated);
  if (!filePolicy.ok) return jsonError(filePolicy.message, filePolicy.message.includes('Sign in') ? 403 : 400);

  const admin = getSupabaseAdminClient();
  const mode = aiProviderMode();
  if (!admin && process.env.NODE_ENV === 'production' && mode !== 'mock') {
    // Fail closed: without the service-role key no usage limit can be enforced,
    // and a real Gemini key would then serve unlimited requests at our cost.
    console.error('[sylla/chat] Refusing: live AI configured but quota enforcement unavailable.');
    return unavailable();
  }
  if (!admin) {
    console.warn(
      '[sylla/chat] Quota enforcement is DISABLED — SUPABASE_SERVICE_ROLE_KEY is not configured. ' +
        'Do not run a real GOOGLE_GENERATIVE_AI_API_KEY in this state in production.',
    );
  }

  // ---- 4. File extraction + upload quota ----
  let fileTextBlock: string | null = null;
  if (parsedFiles.length > 0) {
    const { part, parsed } = parsedFiles[0];
    const extraction =
      parsed.mediaType === 'application/pdf'
        ? await extractPdfText(new Uint8Array(parsed.buffer))
        : extractPlainText(new Uint8Array(parsed.buffer));

    if (!extraction.ok) return jsonError(extraction.message, 422);

    if (admin) {
      // user is guaranteed non-null: validateFileUploadPolicy requires auth for files.
      const uploadDecision = await reserveUploadQuota(admin, user!.id);
      if (!uploadDecision.allowed) {
        const body = buildQuotaErrorBody(uploadDecision.code, uploadDecision.limit, uploadDecision.resetAt);
        return Response.json(body, { status: 429 });
      }
      after(() =>
        finalizeRequest(admin, uploadDecision.requestId, { status: 'succeeded', userId: user!.id }),
      );
    }

    // Cut before wrapping, so the closing marker always survives.
    const documentText = truncateUtf8(extraction.text, MAX_DOCUMENT_BYTES);
    fileTextBlock = formatUntrustedDocument(
      part.filename,
      documentText,
      extraction.truncated || documentText !== extraction.text,
    );
  }

  // ---- 4a. May this person's message go to a live model at all? ----
  // Signed in, 18+ confirmed, notice accepted, kill switch on. Otherwise they
  // get the preview reply (lib/sylla/live-access.ts).
  const live = (await resolveLiveAccess(admin, user, mode)) === 'live';

  // ---- 4b. Deployment-wide daily ceiling (lib/sylla/cost-controls.ts) ----
  // Fails closed: if usage can't be counted, refuse rather than spend.
  if (live) {
    const decision = await checkGlobalDailyCap(admin, globalDailyRequestCap());
    if (!decision.allowed) {
      if (decision.reason === 'unavailable') {
        console.error('[sylla/chat] Refusing: live AI usage could not be counted.');
        return unavailable();
      }
      return Response.json(buildQuotaErrorBody('service_daily_limit', decision.limit, decision.resetAt), {
        status: 429,
      });
    }
  }

  // ---- 5. Chat quota reservation (the atomic gate) ----
  let chatRequestId: string | null = null;
  if (admin) {
    const decision = await reserveChatQuota(admin, identity, {
      model: !live ? 'preview' : mode === 'workers-ai' ? workersAiModel() : GEMINI_MODEL,
      inputChars: userText.length,
    });
    if (!decision.allowed) {
      const body = buildQuotaErrorBody(decision.code, decision.limit, decision.resetAt);
      return Response.json(body, { status: 429 });
    }
    chatRequestId = decision.requestId;
  }

  function finalize(status: 'succeeded' | 'failed', errorCode?: string, inputTokens?: number, outputTokens?: number) {
    if (!admin || !chatRequestId) return;
    const requestId = chatRequestId;
    after(() =>
      finalizeRequest(admin, requestId, {
        status,
        errorCode,
        inputTokens,
        outputTokens,
        userId: user?.id ?? null,
      }),
    );
  }

  // ---- 5b. Hard spending limit (lib/sylla/neuron-budget.ts) ----
  if (live && mode === 'workers-ai') {
    const budget = await checkNeuronBudget(admin, workersAiModel());
    if (!budget.allowed) {
      finalize('failed', 'budget_refused');
      if (budget.reason === 'limit') {
        return Response.json(buildQuotaErrorBody('service_daily_limit', 0, budget.resetAt), { status: 429 });
      }
      console.error('[sylla/chat] Refusing: the AI budget could not be checked.');
      return unavailable();
    }
  }

  // ---- 6. Build model messages: inject extracted file text, strip the raw
  //      file blob (never send it to Gemini), and trim context. ----
  const modelInputMessages = buildModelInputMessages(
    messages,
    lastUserMessage,
    isAuthenticated
      ? { maxContextMessages: AUTH_LIMITS.maxContextMessages, maxMessageChars: AUTH_LIMITS.maxMessageChars }
      : { maxContextMessages: ANON_LIMITS.maxContextMessages, maxMessageChars: ANON_LIMITS.maxMessageChars },
    fileTextBlock,
  );

  const maxOutputTokens = isAuthenticated ? AUTH_LIMITS.maxOutputTokens : ANON_LIMITS.maxOutputTokens;

  // ---- 7. Generate ----
  if (!live) {
    return createMockStreamResponse(() => finalize('succeeded'));
  }

  // Signed-in students get answers grounded in their own Syllabus Sync data
  // (read through RLS with their session; see lib/sylla/student-context.ts).
  const studentContext = user
    ? truncateUtf8(formatStudentContext(await loadStudentContext(supabase, user.id)), MAX_CONTEXT_BYTES)
    : '';

  const system = buildSyllaSystemPrompt({ studentContext });
  const fitted = fitToBytes(modelInputMessages, MAX_INPUT_BYTES - utf8Bytes(system));
  if (!fitted) {
    finalize('failed', 'budget_refused');
    return jsonError('That message is too long. Please shorten it.', 400);
  }
  const modelMessages = await convertToModelMessages(fitted);

  if (mode === 'workers-ai') {
    return createWorkersAiResponse({ system, messages: modelMessages, maxOutputTokens }, finalize);
  }

  const result = streamText({
    model: google(GEMINI_MODEL),
    system,
    messages: modelMessages,
    maxOutputTokens,
    onError: ({ error }) => {
      console.error('[sylla/chat] streamText error:', error instanceof Error ? error.name : 'unknown');
      finalize('failed', 'stream_error');
    },
    onAbort: () => {
      finalize('failed', 'client_abort');
    },
    onFinish: ({ usage }) => {
      finalize('succeeded', undefined, usage.inputTokens ?? undefined, usage.outputTokens ?? undefined);
    },
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: result.stream,
      onError: (error) => {
        console.error('[sylla/chat] stream conversion error:', error instanceof Error ? error.name : 'unknown');
        return 'Sylla hit a problem generating a reply. Please try again.';
      },
    }),
  });
}

/** Streams a Cloudflare Workers AI reply in the chat's own stream format. */
function createWorkersAiResponse(
  input: Parameters<typeof streamWorkersAi>[0],
  finalize: (status: 'succeeded' | 'failed', errorCode?: string, inTokens?: number, outTokens?: number) => void,
) {
  const stream = createUIMessageStream({
    async execute({ writer }) {
      const id = 'reply';
      let inputTokens: number | undefined;
      let outputTokens: number | undefined;
      try {
        const chunks = await streamWorkersAi(input);
        writer.write({ type: 'text-start', id });
        for await (const chunk of chunks) {
          if (chunk.type === 'text') writer.write({ type: 'text-delta', id, delta: chunk.text });
          else ({ inputTokens, outputTokens } = chunk);
        }
        writer.write({ type: 'text-end', id });
        finalize('succeeded', undefined, inputTokens, outputTokens);
      } catch (error) {
        // The error name only: a provider error can quote the prompt.
        console.error('[sylla/chat] Workers AI error:', error instanceof WorkersAiError ? error.reason : error instanceof Error ? error.name : 'unknown');
        finalize('failed', error instanceof WorkersAiError ? error.reason : 'stream_error');
        throw error;
      }
    },
    onError: friendlyWorkersAiError,
  });
  return createUIMessageStreamResponse({ stream });
}

const MOCK_REPLY =
  "Hi! I'm Sylla, your study planning assistant. I'm running in preview mode right now, so this is a sample reply rather than a real AI answer. When the AI is switched on, I can help you plan study sessions, break assignments into smaller tasks, and build weekly checklists.";

/** Streams a canned reply word-by-word so the UI behaves like a real model. */
function createMockStreamResponse(onDone: () => void) {
  const stream = createUIMessageStream({
    async execute({ writer }) {
      const id = 'mock-reply';
      writer.write({ type: 'text-start', id });
      for (const chunk of MOCK_REPLY.split(/(?<= )/)) {
        writer.write({ type: 'text-delta', id, delta: chunk });
        await new Promise((resolve) => setTimeout(resolve, 15));
      }
      writer.write({ type: 'text-end', id });
      onDone();
    },
  });

  return createUIMessageStreamResponse({ stream });
}
