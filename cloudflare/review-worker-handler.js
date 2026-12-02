/**
 * Request handling for the private University review Workers, kept apart from
 * the entrypoint so it can be tested without a built `.open-next` bundle.
 * Identical copies live in Sylla and campus-navigation.
 */
import { enforceAccess, withReviewHeaders } from './access-guard.js';

/**
 * Optional same-origin proxy to the review Supabase project, used by the
 * Campus Navigation review web app (env SUPABASE_PROXY_ORIGIN set only there).
 *
 * Runs only AFTER the Cloudflare Access check, so every backend call made by
 * the review app also requires a valid Access session. Edge Function calls are
 * limited to the review functions and get the x-review-proxy-secret header
 * (REVIEW_PROXY_SECRET); the review copies of those functions refuse any
 * request without it, so they cannot be called directly on supabase.co.
 */
const SUPABASE_PROXY_PREFIXES = ['/functions/v1/', '/rest/v1/', '/auth/v1/'];
const PROXIED_FUNCTIONS = new Set(['maps-routes', 'maps-places', 'tfnsw-proxy']);
const STRIPPED_REQUEST_HEADERS = [
  'cookie',
  'cf-access-jwt-assertion',
  'cf-access-authenticated-user-email',
  'cf-connecting-ip',
  'x-forwarded-for',
  'x-real-ip',
  'x-review-proxy-secret',
  'host',
];

export function supabaseProxyOrigin(env) {
  const raw = String(env?.SUPABASE_PROXY_ORIGIN ?? '').trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' && /^[a-z0-9]{20}\.supabase\.co$/.test(url.hostname)
      ? url.origin
      : null;
  } catch {
    return null;
  }
}

function plain(status, text) {
  return withReviewHeaders(
    new Response(text, {
      status,
      headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
    }),
  );
}

async function proxyToSupabase(request, env, url, origin, fetchImpl) {
  const headers = new Headers(request.headers);
  for (const name of STRIPPED_REQUEST_HEADERS) headers.delete(name);

  if (url.pathname.startsWith('/functions/v1/')) {
    const name = url.pathname.slice('/functions/v1/'.length).split('/')[0];
    if (!PROXIED_FUNCTIONS.has(name)) return plain(404, 'Not found\n');
    const secret = String(env.REVIEW_PROXY_SECRET ?? '');
    if (secret.length < 32) return plain(503, 'Review backend not configured\n');
    headers.set('x-review-proxy-secret', secret);
  }

  const hasBody = !['GET', 'HEAD'].includes(request.method);
  const upstream = await fetchImpl(new URL(url.pathname + url.search, origin), {
    method: request.method,
    headers,
    // Buffered: small JSON payloads, and portable (no streaming `duplex`).
    body: hasBody ? await request.arrayBuffer() : undefined,
    redirect: 'manual',
  });
  return withReviewHeaders(upstream);
}

/**
 * @param {{ fetch: (request: Request, env: any, ctx: any) => Promise<Response> } | null} appWorker
 *   the application (OpenNext) handler, or null for an assets-only Worker
 * @param {object} [deps] test seams for the Access verifier
 */
export function createReviewHandler(appWorker, deps = {}) {
  return async function fetch(request, env, ctx) {
    // 1. Cloudflare Access, before anything else (assets included).
    const denied = await enforceAccess(request, env, deps);
    if (denied) return denied;

    // 1b. Same-origin Supabase proxy (Campus Navigation review only).
    const proxyOrigin = supabaseProxyOrigin(env);
    if (proxyOrigin) {
      const url = new URL(request.url);
      if (SUPABASE_PROXY_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) {
        return proxyToSupabase(request, env, url, proxyOrigin, deps.proxyFetch ?? globalThis.fetch);
      }
    }

    // 2. Static assets (run_worker_first means Workers no longer serves them
    //    before this code runs).
    if ((request.method === 'GET' || request.method === 'HEAD') && env.ASSETS) {
      const asset = await env.ASSETS.fetch(request);
      if (asset.status !== 404 || !appWorker) return withReviewHeaders(asset);
    }

    // 3. The application.
    if (!appWorker) return withReviewHeaders(new Response('Not found', { status: 404 }));
    return withReviewHeaders(await appWorker.fetch(request, env, ctx));
  };
}
