/**
 * Cloudflare Access guard for the private University review Workers.
 *
 * Uses real RS256 tokens signed with a throwaway key, so the signature,
 * issuer, audience and expiry checks are exercised exactly as on Workers.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
  createAccessVerifier,
  enforceAccess,
  normaliseTeamDomain,
} from '../cloudflare/access-guard.js';
import { createReviewHandler } from '../cloudflare/review-worker-handler.js';

const TEAM = 'https://reviewteam.cloudflareaccess.com';
const AUD = 'aud-tag-1234';

let privateKey: CryptoKey;
let otherPrivateKey: CryptoKey;
let jwks: { keys: JsonWebKey[] };

function b64url(input: Uint8Array | string): string {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  return Buffer.from(bytes).toString('base64url');
}

async function sign(
  payload: Record<string, unknown>,
  { key = privateKey, kid = 'k1', alg = 'RS256' } = {},
): Promise<string> {
  const head = b64url(JSON.stringify({ alg, kid, typ: 'JWT' }));
  const body = b64url(JSON.stringify(payload));
  const sig = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    key,
    new TextEncoder().encode(`${head}.${body}`),
  );
  return `${head}.${body}.${b64url(new Uint8Array(sig))}`;
}

function claims(overrides: Record<string, unknown> = {}) {
  const now = Math.floor(Date.now() / 1000);
  return {
    iss: TEAM,
    aud: [AUD],
    exp: now + 600,
    iat: now,
    email: 'reviewer@example.edu',
    ...overrides,
  };
}

const fetchCerts = vi.fn(async () => new Response(JSON.stringify(jwks), { status: 200 }));

beforeAll(async () => {
  const params = {
    name: 'RSASSA-PKCS1-v1_5',
    modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]),
    hash: 'SHA-256',
  };
  const pair = (await crypto.subtle.generateKey(params, true, ['sign', 'verify'])) as CryptoKeyPair;
  const other = (await crypto.subtle.generateKey(params, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  privateKey = pair.privateKey;
  otherPrivateKey = other.privateKey;
  const pub = await crypto.subtle.exportKey('jwk', pair.publicKey);
  jwks = { keys: [{ ...pub, kid: 'k1', alg: 'RS256' } as JsonWebKey] };
});

function verifier() {
  return createAccessVerifier({ teamDomain: TEAM, audiences: [AUD], fetchImpl: fetchCerts });
}

describe('createAccessVerifier', () => {
  it('accepts a valid Access token', async () => {
    const result = await verifier().verify(await sign(claims()));
    expect(result).toEqual({ ok: true, email: 'reviewer@example.edu' });
  });

  it.each([
    ['missing token', async () => null, 'missing_token'],
    ['garbage', async () => 'not-a-jwt', 'malformed_token'],
    ['wrong signer', async () => sign(claims(), { key: otherPrivateKey }), 'bad_signature'],
    ['unknown key id', async () => sign(claims(), { kid: 'k9' }), 'unknown_key'],
    ['HS256 header', async () => sign(claims(), { alg: 'HS256' }), 'unsupported_algorithm'],
    [
      'other team',
      async () => sign(claims({ iss: 'https://evil.cloudflareaccess.com' })),
      'wrong_issuer',
    ],
    ['other application', async () => sign(claims({ aud: ['someone-else'] })), 'wrong_audience'],
    ['expired', async () => sign(claims({ exp: Math.floor(Date.now() / 1000) - 3600 })), 'expired'],
    [
      'not yet valid',
      async () => sign(claims({ nbf: Math.floor(Date.now() / 1000) + 3600 })),
      'not_yet_valid',
    ],
  ])('refuses %s', async (_label, token, reason) => {
    const result = await verifier().verify(await token());
    expect(result).toEqual({ ok: false, reason });
  });

  it('accepts a single string aud', async () => {
    const result = await verifier().verify(await sign(claims({ aud: AUD })));
    expect(result.ok).toBe(true);
  });

  it('fails closed when the certificates cannot be fetched', async () => {
    const v = createAccessVerifier({
      teamDomain: TEAM,
      audiences: [AUD],
      fetchImpl: async () => new Response('down', { status: 502 }),
    });
    expect(await v.verify(await sign(claims()))).toEqual({
      ok: false,
      reason: 'certs_unavailable',
    });
  });

  it('only trusts *.cloudflareaccess.com team domains over https', () => {
    expect(normaliseTeamDomain('reviewteam.cloudflareaccess.com')).toBe(TEAM);
    expect(normaliseTeamDomain('https://reviewteam.cloudflareaccess.com/')).toBe(TEAM);
    expect(normaliseTeamDomain('http://reviewteam.cloudflareaccess.com')).toBeNull();
    expect(normaliseTeamDomain('evil.example.com')).toBeNull();
    expect(normaliseTeamDomain('')).toBeNull();
  });
});

describe('enforceAccess', () => {
  const env = { ACCESS_REQUIRED: 'true', ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD };

  it('does nothing when the guard is not required (production)', async () => {
    expect(await enforceAccess(new Request('https://x/'), {})).toBeNull();
    expect(await enforceAccess(new Request('https://x/'), { ACCESS_REQUIRED: 'false' })).toBeNull();
  });

  it('fails closed with 503 when required but not configured', async () => {
    for (const bad of [
      { ACCESS_REQUIRED: 'true' },
      {
        ACCESS_REQUIRED: 'true',
        ACCESS_TEAM_DOMAIN: 'REPLACE_ME.cloudflareaccess.com',
        ACCESS_AUD: 'REPLACE_ME',
      },
    ]) {
      const res = await enforceAccess(new Request('https://x/'), bad, { fetchImpl: fetchCerts });
      // REPLACE_ME.cloudflareaccess.com is syntactically valid; the placeholder
      // AUD can never match a real token, so it is refused either way.
      expect([403, 503]).toContain(res?.status);
    }
  });

  it('refuses a request without a token, and allows a valid one', async () => {
    const denied = await enforceAccess(new Request('https://review.example/api/units'), env, {
      fetchImpl: fetchCerts,
    });
    expect(denied?.status).toBe(403);
    expect(denied?.headers.get('x-robots-tag')).toContain('noindex');
    expect(denied?.headers.get('cache-control')).toBe('no-store');

    const ok = await enforceAccess(
      new Request('https://review.example/', {
        headers: { 'cf-access-jwt-assertion': await sign(claims()) },
      }),
      env,
      { fetchImpl: fetchCerts },
    );
    expect(ok).toBeNull();
  });
});

describe('review Worker handler', () => {
  const env = { ACCESS_REQUIRED: 'true', ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD };

  function setup() {
    const assets = vi.fn(async (req: Request) =>
      new URL(req.url).pathname.startsWith('/_next/static/')
        ? new Response('asset', { status: 200 })
        : new Response('nope', { status: 404 }),
    );
    const app = { fetch: vi.fn(async () => new Response('app', { status: 200 })) };
    const handler = createReviewHandler(app, { fetchImpl: fetchCerts });
    return { handler, app, envWithAssets: { ...env, ASSETS: { fetch: assets } }, assets };
  }

  it.each(['/', '/api/units', '/_next/static/chunk.js', '/maps/raster/mq-campus.png'])(
    'blocks %s without an Access token, before assets or the app',
    async (path) => {
      const { handler, app, envWithAssets, assets } = setup();
      const res = await handler(new Request(`https://review.example${path}`), envWithAssets, {});
      expect(res.status).toBe(403);
      expect(assets).not.toHaveBeenCalled();
      expect(app.fetch).not.toHaveBeenCalled();
    },
  );

  it('serves assets, then the app, with noindex, once authorised', async () => {
    const { handler, app, envWithAssets } = setup();
    const headers = { 'cf-access-jwt-assertion': await sign(claims()) };

    const asset = await handler(
      new Request('https://review.example/_next/static/chunk.js', { headers }),
      envWithAssets,
      {},
    );
    expect(await asset.text()).toBe('asset');
    expect(asset.headers.get('x-robots-tag')).toContain('noindex');
    expect(app.fetch).not.toHaveBeenCalled();

    const page = await handler(
      new Request('https://review.example/home', { headers }),
      envWithAssets,
      {},
    );
    expect(await page.text()).toBe('app');
    expect(page.headers.get('x-robots-tag')).toContain('noindex');
  });
});

describe('review Worker Supabase proxy (Campus Navigation)', () => {
  const SECRET = 's'.repeat(40);
  const env = {
    ACCESS_REQUIRED: 'true',
    ACCESS_TEAM_DOMAIN: TEAM,
    ACCESS_AUD: AUD,
    SUPABASE_PROXY_ORIGIN: 'https://hellzfoicjzyibugdfzb.supabase.co',
    REVIEW_PROXY_SECRET: SECRET,
  };

  function setup(overrides: Record<string, unknown> = {}) {
    const proxyFetch = vi.fn(async () => new Response('{"ok":true}', { status: 200 }));
    const assets = { fetch: vi.fn(async () => new Response('asset', { status: 200 })) };
    const handler = createReviewHandler(null, { fetchImpl: fetchCerts, proxyFetch });
    return { handler, proxyFetch, envX: { ...env, ASSETS: assets, ...overrides } };
  }

  it('refuses proxy paths without an Access token, before contacting Supabase', async () => {
    const { handler, proxyFetch, envX } = setup();
    const res = await handler(
      new Request('https://nav.example/functions/v1/maps-routes', { method: 'POST' }),
      envX,
      {},
    );
    expect(res.status).toBe(403);
    expect(proxyFetch).not.toHaveBeenCalled();
  });

  it('forwards a review function call with the secret and without browser credentials', async () => {
    const { handler, proxyFetch, envX } = setup();
    const res = await handler(
      new Request('https://nav.example/functions/v1/maps-routes?x=1', {
        method: 'POST',
        body: '{"a":1}',
        headers: {
          'cf-access-jwt-assertion': await sign(claims()),
          cookie: 'CF_Authorization=abc',
          'x-review-proxy-secret': 'client-supplied',
          origin: 'https://nav.example',
          apikey: 'sb_publishable_x',
        },
      }),
      envX,
      {},
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('x-robots-tag')).toContain('noindex');
    const [target, init] = proxyFetch.mock.calls[0] as unknown as [URL, RequestInit];
    expect(String(target)).toBe(
      'https://hellzfoicjzyibugdfzb.supabase.co/functions/v1/maps-routes?x=1',
    );
    const h = init.headers as Headers;
    expect(h.get('x-review-proxy-secret')).toBe(SECRET);
    expect(h.get('cookie')).toBeNull();
    expect(h.get('cf-access-jwt-assertion')).toBeNull();
    expect(h.get('apikey')).toBe('sb_publishable_x');
  });

  it('only proxies the three review functions', async () => {
    const { handler, proxyFetch, envX } = setup();
    const res = await handler(
      new Request('https://nav.example/functions/v1/notify', {
        headers: { 'cf-access-jwt-assertion': await sign(claims()) },
      }),
      envX,
      {},
    );
    expect(res.status).toBe(404);
    expect(proxyFetch).not.toHaveBeenCalled();
  });

  it('fails closed when the proxy secret is missing', async () => {
    const { handler, proxyFetch, envX } = setup({ REVIEW_PROXY_SECRET: '' });
    const res = await handler(
      new Request('https://nav.example/functions/v1/maps-places', {
        method: 'POST',
        headers: { 'cf-access-jwt-assertion': await sign(claims()) },
      }),
      envX,
      {},
    );
    expect(res.status).toBe(503);
    expect(proxyFetch).not.toHaveBeenCalled();
  });

  it('forwards REST/Auth calls without the function secret', async () => {
    const { handler, proxyFetch, envX } = setup();
    await handler(
      new Request('https://nav.example/rest/v1/app_config?select=value', {
        headers: { 'cf-access-jwt-assertion': await sign(claims()) },
      }),
      envX,
      {},
    );
    const [, init] = proxyFetch.mock.calls[0] as unknown as [URL, RequestInit];
    expect((init.headers as Headers).get('x-review-proxy-secret')).toBeNull();
  });

  it('ignores a proxy origin that is not a Supabase project URL', async () => {
    const { handler, proxyFetch, envX } = setup({
      SUPABASE_PROXY_ORIGIN: 'https://evil.example.com',
    });
    const res = await handler(
      new Request('https://nav.example/rest/v1/x', {
        headers: { 'cf-access-jwt-assertion': await sign(claims()) },
      }),
      envX,
      {},
    );
    expect(proxyFetch).not.toHaveBeenCalled();
    expect(await res.text()).toBe('asset');
  });
});

describe('guard copies across the three repositories', () => {
  it('are byte-identical where the sibling checkouts exist', () => {
    const hash = (p: string) => createHash('sha256').update(readFileSync(p)).digest('hex');
    const mine = hash('cloudflare/access-guard.js');
    for (const sibling of [
      '../Syllabus-Sync/cloudflare/access-guard.js',
      '../campus-navigation/cloudflare/access-guard.js',
    ]) {
      if (existsSync(sibling)) expect(hash(sibling), sibling).toBe(mine);
    }
  });
});
