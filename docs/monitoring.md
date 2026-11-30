# Error monitoring and analytics (code ready, switched off)

Both are **off by default** and activate only when a founder supplies the public value at build time. With neither set, Sylla loads nothing extra.

| Service | Variable | Code |
|---|---|---|
| Sentry (free Developer plan), browser errors | `NEXT_PUBLIC_SENTRY_DSN` | `components/monitoring/Monitoring.tsx`, `lib/monitoring/scrub.ts` |
| Cloudflare Web Analytics (free) | `NEXT_PUBLIC_CF_WEB_ANALYTICS_TOKEN` | same component |

The Sentry SDK (`@sentry/browser`, pinned to the version Syllabus Sync uses) is a separate chunk, downloaded only when a DSN is set. Malformed values are ignored. The CSP gains the Sentry ingest host or the Cloudflare analytics hosts only when the matching value is valid (`lib/security/headers.ts`).

## Privacy rules (enforced in `lib/monitoring/scrub.ts`, tested in `tests/monitoring-privacy.test.ts`)

**AI content is never sent.** Sylla-specific rules:

- **Request bodies** (chat messages, uploaded documents), cookies, headers and query strings are removed.
- **`extra`** is removed. That's where student context or prompts would end up.
- **`user`** is reduced to an opaque id: no email or IP. `sendDefaultPii: false` is also set.
- **Breadcrumbs:**
  - console and typed-input breadcrumbs are dropped;
  - fetch and XHR breadcrumbs keep only method, status and the URL without its query;
  - click breadcrumbs keep only the element selector.
- **No performance tracing** (`tracesSampleRate: 0`) and **no Session Replay** (the integration is never added).

**Server errors** still go only to platform logs (Vercel runtime logs, or `wrangler tail sylla-production`). The route logs error codes, never message text.

## Founder actions

1. **Create the Sentry project.** In the same free Sentry organisation as Syllabus Sync, create a second project, `sylla` (platform: Browser JavaScript). Then:
   - Security & Privacy → turn on **Prevent Storing of IP Addresses**;
   - keep the default data scrubbers on;
   - add no pay-as-you-go budget.
2. **Create the analytics site.** Cloudflare dashboard (Leo account) → Analytics & Logs → Web Analytics → Add a site → `sylla.syllabus-sync.app` → **manual JS snippet**. Copy only the token.
3. **Store both values securely.** From the Syllabus Sync repo:

   ```bash
   scripts/configure-monitoring.sh ../Sylla/.env.production.local
   ```

   The input is hidden and validated, and the file is gitignored with mode 600.
4. **Build-time variables on each platform:**
   - **Vercel** (current production): add the same two variables under Project → Settings → Environment Variables (Production) in the dashboard.
   - **Cloudflare:** the Worker build reads `.env.production.local`.
5. **Rebuild and deploy with approval.** Then trigger a test error in a preview and confirm the Sentry event has no request body, no query string and no IP.
