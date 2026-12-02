/**
 * Cloudflare Access verification for the private University review Workers.
 *
 * Cloudflare Access already blocks unauthenticated traffic at the edge for the
 * review hostnames. This module is the second, independent check: every
 * request the Worker handles (pages, API routes and static assets alike, via
 * `run_worker_first`) must carry a valid Access JWT in the
 * `Cf-Access-Jwt-Assertion` header, signed by the team's keys, issued by the
 * team domain, for this application's AUD tag, and not expired. Anything else
 * is refused. It fails closed: if the guard is required but not configured,
 * every request is refused.
 *
 * Identical copies live in Syllabus-Sync, Sylla and campus-navigation
 * (`cloudflare/access-guard.js`). Keep them byte-identical; the tests compare
 * a hash.
 *
 * Plain JavaScript + WebCrypto only: no dependencies, runs on Workers and Node.
 */

const CLOCK_SKEW_SECONDS = 60;
const JWKS_TTL_MS = 10 * 60 * 1000;

function base64UrlToBytes(value) {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function decodeJsonSegment(segment) {
  return JSON.parse(new TextDecoder().decode(base64UrlToBytes(segment)));
}

/** Normalises "team.cloudflareaccess.com" or "https://team.cloudflareaccess.com/". */
export function normaliseTeamDomain(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== 'https:' || !url.hostname.endsWith('.cloudflareaccess.com')) return null;
    return `https://${url.hostname}`;
  } catch {
    return null;
  }
}

/** Splits a comma-separated list of AUD tags. */
export function parseAudiences(value) {
  return String(value ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * @param {{ teamDomain: string, audiences: string[], fetchImpl?: typeof fetch, now?: () => number }} options
 */
export function createAccessVerifier({ teamDomain, audiences, fetchImpl = fetch, now = Date.now }) {
  const issuer = normaliseTeamDomain(teamDomain);
  const auds = (audiences ?? []).filter(Boolean);
  let cachedKeys = null; // Map<kid, CryptoKey>
  let cachedAt = 0;

  async function loadKeys(force) {
    if (!force && cachedKeys && now() - cachedAt < JWKS_TTL_MS) return cachedKeys;
    const response = await fetchImpl(`${issuer}/cdn-cgi/access/certs`, {
      headers: { accept: 'application/json' },
    });
    if (!response.ok) throw new Error(`certs fetch failed: ${response.status}`);
    const body = await response.json();
    const keys = new Map();
    for (const jwk of body.keys ?? []) {
      if (jwk.kty !== 'RSA' || !jwk.kid) continue;
      const key = await crypto.subtle.importKey(
        'jwk',
        { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
        { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
        false,
        ['verify'],
      );
      keys.set(jwk.kid, key);
    }
    cachedKeys = keys;
    cachedAt = now();
    return keys;
  }

  /**
   * @param {string | null | undefined} token
   * @returns {Promise<{ ok: true, email: string | null } | { ok: false, reason: string }>}
   */
  async function verify(token) {
    if (!issuer || auds.length === 0) return { ok: false, reason: 'guard_not_configured' };
    if (!token) return { ok: false, reason: 'missing_token' };

    const parts = token.split('.');
    if (parts.length !== 3) return { ok: false, reason: 'malformed_token' };

    let header;
    let payload;
    try {
      header = decodeJsonSegment(parts[0]);
      payload = decodeJsonSegment(parts[1]);
    } catch {
      return { ok: false, reason: 'malformed_token' };
    }
    if (header.alg !== 'RS256' || typeof header.kid !== 'string') {
      return { ok: false, reason: 'unsupported_algorithm' };
    }

    let keys;
    try {
      keys = await loadKeys(false);
      // Access rotates keys; refetch once for an unknown key id.
      if (!keys.has(header.kid)) keys = await loadKeys(true);
    } catch {
      return { ok: false, reason: 'certs_unavailable' };
    }
    const key = keys.get(header.kid);
    if (!key) return { ok: false, reason: 'unknown_key' };

    let valid = false;
    try {
      valid = await crypto.subtle.verify(
        'RSASSA-PKCS1-v1_5',
        key,
        base64UrlToBytes(parts[2]),
        new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
      );
    } catch {
      valid = false;
    }
    if (!valid) return { ok: false, reason: 'bad_signature' };

    if (payload.iss !== issuer) return { ok: false, reason: 'wrong_issuer' };
    const tokenAuds = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (!tokenAuds.some((aud) => auds.includes(aud)))
      return { ok: false, reason: 'wrong_audience' };

    const nowSeconds = Math.floor(now() / 1000);
    if (typeof payload.exp !== 'number' || payload.exp + CLOCK_SKEW_SECONDS < nowSeconds) {
      return { ok: false, reason: 'expired' };
    }
    if (typeof payload.nbf === 'number' && payload.nbf - CLOCK_SKEW_SECONDS > nowSeconds) {
      return { ok: false, reason: 'not_yet_valid' };
    }

    return { ok: true, email: typeof payload.email === 'string' ? payload.email : null };
  }

  return { verify };
}

/** Headers added to every response from a review Worker. */
export const REVIEW_RESPONSE_HEADERS = {
  'x-robots-tag': 'noindex, nofollow, noarchive',
};

export function withReviewHeaders(response) {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(REVIEW_RESPONSE_HEADERS)) headers.set(name, value);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export function accessDeniedResponse(status = 403) {
  return new Response(
    'This is a private review environment. Access is limited to invited reviewers.\n',
    {
      status,
      headers: {
        'content-type': 'text/plain; charset=utf-8',
        'cache-control': 'no-store',
        ...REVIEW_RESPONSE_HEADERS,
      },
    },
  );
}

const verifierCache = new Map();

/**
 * Checks a request against the Worker's configuration:
 *   ACCESS_REQUIRED  "true" turns the guard on (review environments only)
 *   ACCESS_TEAM_DOMAIN e.g. "syllabus-sync.cloudflareaccess.com"
 *   ACCESS_AUD       the Access application's AUD tag (comma-separate several)
 *
 * Returns null when the request may proceed, or a Response to send instead.
 */
export async function enforceAccess(request, env, deps = {}) {
  if (String(env?.ACCESS_REQUIRED ?? '').toLowerCase() !== 'true') return null;

  const teamDomain = normaliseTeamDomain(env.ACCESS_TEAM_DOMAIN);
  const audiences = parseAudiences(env.ACCESS_AUD);
  if (!teamDomain || audiences.length === 0) {
    console.error('[access-guard] ACCESS_REQUIRED is set but the team domain or AUD is missing.');
    return accessDeniedResponse(503);
  }

  const cacheKey = `${teamDomain}|${audiences.join(',')}`;
  let verifier = deps.verifier ?? verifierCache.get(cacheKey);
  if (!verifier) {
    verifier = createAccessVerifier({
      teamDomain,
      audiences,
      fetchImpl: deps.fetchImpl,
      now: deps.now,
    });
    verifierCache.set(cacheKey, verifier);
  }

  const result = await verifier.verify(request.headers.get('cf-access-jwt-assertion'));
  if (result.ok) return null;
  console.warn(`[access-guard] refused ${new URL(request.url).pathname}: ${result.reason}`);
  return accessDeniedResponse(403);
}
