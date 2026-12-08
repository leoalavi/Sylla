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

**Server errors** still go only to Cloudflare's logs (`npx wrangler tail sylla-production`). The route logs error codes, never message text.

## Switching it on

Follow section 3 of `Syllabus-Sync/docs/HANDOVER.md`: one sitting covers both apps.
