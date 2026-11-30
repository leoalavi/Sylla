# Moving sylla.syllabus-sync.app from Vercel to Cloudflare

**Status:** prepared, not done. DNS changes need founder action and approval.
Vercel stays available as the fallback until the cutover has been verified for
at least a week.

## Current state (30 Nov 2026)

| | Vercel (live) | Cloudflare (standby) |
|---|---|---|
| Serves | `sylla.syllabus-sync.app` | `sylla-production.pouyaalavi1378.workers.dev` |
| Account | Vercel team (`sylla` project) | Leo (`d630de52…9ea4`), Worker `sylla-production` |
| Secrets | set | `GOOGLE_GENERATIVE_AI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SYLLA_IP_HASH_SALT` set 26 Nov |
| Verified | — | real Gemini replies, anonymous cooldown (survives a cookie reset), shared Supabase, `/embed` framing limited to Syllabus Sync |
| Not verifiable before cutover | — | signed-in mode: the `.syllabus-sync.app` session cookie is never sent to `workers.dev` |

DNS today: `sylla` CNAME → `d7d1c31a817c29cd.vercel-dns-017.com`. **Record this before changing anything.**

## Before the cutover

1. **Deploy the current code to the Worker** (with approval), from a clean `main`:
   ```bash
   npm ci && npm run cf:build && CLOUDFLARE_ACCOUNT_ID=d630de5216d2cdc67a6497b7fc709ea4 npx wrangler deploy
   ```
2. **Check the Worker on `workers.dev`:**
   - `/api/sylla/status` → `{"aiConfigured":true}`;
   - a second anonymous message within 15 s → 429 `anon_cooldown`;
   - `curl -sI …/chat` shows the CSP, `X-Frame-Options: DENY` and HSTS;
   - `/embed` sends `frame-ancestors 'self' https://www.syllabus-sync.app https://syllabus-sync.app`.
3. **Note the Worker's current version:**
   ```bash
   npx wrangler deployments list --name sylla-production
   ```

## Cutover (founder, Cloudflare dashboard, Leo account)

1. Go to DNS → `syllabus-sync.app` → find `sylla` (CNAME to Vercel). Screenshot or note it, then **delete** it.
2. Go to Workers & Pages → `sylla-production` → Settings → Domains & Routes → **Add → Custom domain** → `sylla.syllabus-sync.app`. Cloudflare creates the DNS record and certificate.
3. Don't touch MX, SPF, TXT or any other record.

## Verify immediately (about 10 minutes)

- [ ] `https://sylla.syllabus-sync.app/` loads with no console errors, and `server: cloudflare` is in the response headers.
- [ ] Signed out: `/api/sylla/status` → `aiConfigured: true`; one message works, and a second within 15 s → 429.
- [ ] Sign in at `www.syllabus-sync.app`, then open Sylla: the unit picker shows **your** units, and asking "what is due soon?" lists your own deadlines.
- [ ] Syllabus Sync → Sylla panel (bottom right) loads `/embed` and replies.
- [ ] Settings → Privacy policy and Terms open the Syllabus Sync pages.

## Rollback (if any check fails)

1. Workers & Pages → `sylla-production` → Domains & Routes → **remove** the `sylla.syllabus-sync.app` custom domain.
2. DNS → add back the CNAME `sylla` → `d7d1c31a817c29cd.vercel-dns-017.com` (DNS only / grey cloud, as it was).
3. Vercel serves again within minutes. Nothing on Vercel was changed.

## After a week on Cloudflare

Disconnect the Vercel project's Git integration, but keep the project, so a `main` push doesn't deploy twice. Delete it only with founder approval.
