# Moving sylla.syllabus-sync.app from Vercel to Cloudflare

**Status:** done on 7 Dec 2026. Cloudflare Worker `sylla-production` serves
`sylla.syllabus-sync.app`; `workers.dev` and preview URLs are off. The Vercel
project was deleted on 9 Dec 2026, so there is no Vercel rollback: roll back to an
earlier Cloudflare version instead (`docs/HANDOVER.md` in Syllabus Sync, section
4). Everything below is the record of how the move was prepared; don't follow its
rollback steps.

## Cut-over result (7 Dec 2026)

- [x] Custom domain attached; DNS on Cloudflare, TLS valid, HTTP redirects to HTTPS.
- [x] `workers.dev` and preview URLs disabled in the account and returning 404.
- [x] `aiConfigured: false`; preview reply works; a second anonymous message within 15 s → 429 `anon_cooldown`. Cloudflare rejects a request that sends its own `cf-connecting-ip` (403).
- [x] One CSP on every response checked. Cloudflare serves static files before the Worker, so theirs comes from `public/_headers`.
- [x] Review hosts still redirect to Cloudflare Access; their Worker versions are unchanged.
- [ ] Signed-in check (your own units and deadlines, standalone and in the panel).

## Current state (30 Nov 2026)

|                               | Vercel (live)                 | Cloudflare (standby)                                                                                                          |
| ----------------------------- | ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Serves                        | `sylla.syllabus-sync.app`     | `sylla-production.pouyaalavi1378.workers.dev`                                                                                 |
| Account                       | Vercel team (`sylla` project) | Leo (`d630de52…9ea4`), Worker `sylla-production`                                                                              |
| Secrets                       | set                           | `GOOGLE_GENERATIVE_AI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SYLLA_IP_HASH_SALT` set 26 Nov                                  |
| Verified                      | —                             | real Gemini replies, anonymous cooldown (survives a cookie reset), shared Supabase, `/embed` framing limited to Syllabus Sync |
| Not verifiable before cutover | —                             | signed-in mode: the `.syllabus-sync.app` session cookie is never sent to `workers.dev`                                        |

DNS today: `sylla` CNAME → `d7d1c31a817c29cd.vercel-dns-017.com`. **Record this before changing anything.**

## Before the cutover

1. **Deploy the current code to the Worker** (with approval), from a clean `main`:
   ```bash
   npm ci && npm run cf:build && CLOUDFLARE_ACCOUNT_ID=d630de5216d2cdc67a6497b7fc709ea4 npx wrangler deploy
   ```
2. **Check the Worker on `workers.dev`:**
   - `/api/sylla/status` → `{"aiConfigured":false}` (live AI is opt-in and off; preview replies);
   - a second anonymous message within 15 s → 429 `anon_cooldown`;
   - `curl -sI …/chat` shows the CSP, `X-Frame-Options: DENY` and HSTS;
   - `/embed` sends `frame-ancestors 'self' https://www.syllabus-sync.app https://syllabus-sync.app`.
3. **Note the Worker's current version:**
   ```bash
   npx wrangler deployments list --name sylla-production
   ```

## Status, 3 Dec 2026: ready for cut-over (approval needed)

Done and verified on `https://sylla-production.pouyaalavi1378.workers.dev`, which isn't the live domain:

- [x] Isolated production build deployed as version `6fedb4fc-9c04-4482-83af-0ec990ca615f` (previous version `ff553235-18f7-4e2b-b254-2d88db4dc771`). No server credentials are in the bundle.
- [x] `SYLLA_AI_PROVIDER=mock` and `SYLLA_GLOBAL_DAILY_REQUEST_CAP=500`; `/api/sylla/status` → `aiConfigured:false`; chat returns the labelled preview reply.
- [x] HSTS and `X-Frame-Options: DENY` are set; `/embed` has `frame-ancestors 'self' https://www.syllabus-sync.app https://syllabus-sync.app`.
- [x] User isolation and student context are covered by `tests/chat-route-security.test.ts`. Shared sign-in was verified on the review deployment with the same code; it can't be checked on `workers.dev`, because the cookie is scoped to `.syllabus-sync.app`. Check it right after the cut-over (below).
- [x] Live Vercel (fallback) runs the same opt-in code (`52ae669`), so either side serves preview mode.
- [ ] Known gap (separate hardening): Sylla's CSP still allows `'unsafe-inline'` scripts.

Current DNS: `sylla` CNAME → `d7d1c31a817c29cd.vercel-dns-017.com` (needed for rollback).

## Cutover (founder, Cloudflare dashboard, Leo account)

1. Go to DNS → `syllabus-sync.app` → find `sylla` (CNAME to Vercel). Screenshot or note it, then **delete** it.
2. Go to Workers & Pages → `sylla-production` → Settings → Domains & Routes → **Add → Custom domain** → `sylla.syllabus-sync.app`. Cloudflare creates the DNS record and certificate.
3. Don't touch MX, SPF, TXT or any other record.

## Verify immediately (about 10 minutes)

- [ ] `https://sylla.syllabus-sync.app/` loads with no console errors, and `server: cloudflare` is in the response headers.
- [ ] Signed out: `/api/sylla/status` → `aiConfigured: false`; one message returns the labelled preview reply, and a second within 15 s → 429.
- [ ] Sign in at `www.syllabus-sync.app`, then open Sylla: the unit picker shows **your** units, and asking "what is due soon?" lists your own deadlines.
- [ ] Syllabus Sync → Sylla panel (bottom right) loads `/embed` and replies.
- [ ] Settings → Privacy policy and Terms open the Syllabus Sync pages.

## Rollback (if any check fails)

1. Workers & Pages → `sylla-production` → Domains & Routes → **remove** the `sylla.syllabus-sync.app` custom domain.
2. DNS → add back the CNAME `sylla` → `d7d1c31a817c29cd.vercel-dns-017.com` (DNS only / grey cloud, as it was).
3. Vercel serves again within minutes. Nothing on Vercel was changed.

## After a week on Cloudflare

Disconnect the Vercel project's Git integration, but keep the project, so a `main` push doesn't deploy twice. Delete it only with founder approval.
