<div align="center">

# Sylla

**Sylla — AI-Assisted Study Platform for the Syllabus Sync ecosystem.**

Sylla is an AI-assisted study platform under active development, combining streaming chat with early study workflows for explanations, summaries, and structured learning support. It is designed as a connected study layer within the broader [Syllabus Sync](https://www.syllabus-sync.app) ecosystem.

[![Next.js](https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=nextdotjs)](https://nextjs.org)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=000)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=fff)](https://www.typescriptlang.org)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=fff)](https://tailwindcss.com)
[![Supabase](https://img.shields.io/badge/Supabase-shared_auth-3ECF8E?style=flat-square&logo=supabase&logoColor=fff)](https://supabase.com)
[![Vercel AI SDK](https://img.shields.io/badge/Vercel_AI_SDK-v7-000000?style=flat-square&logo=vercel)](https://sdk.vercel.ai)
[![Vitest](https://img.shields.io/badge/tested_with-Vitest-6E9F18?style=flat-square&logo=vitest&logoColor=fff)](https://vitest.dev)

[Live App](https://sylla.syllabus-sync.app) · [Syllabus Sync](https://www.syllabus-sync.app) · [Architecture](docs/sylla-architecture.md) · [API Integration Guide](docs/api-integration.md)

</div>

<br/>

> Sylla is an **independent, student-built assistant** and is **not an official Macquarie University service**. It never presents invented university data as real, and is designed to flag uncertainty instead of guessing.

## What is Sylla?

Sylla is being developed to help students work with study material through chat and structured workflows. The current application includes streaming chat, saved content, study-tool interfaces, and browser-local persistence. Several study tools still use clearly labelled deterministic mock providers until their live AI integrations are connected.

It is the connected AI-assisted study layer of the Syllabus Sync ecosystem, currently running as a separate application. Sylla uses the same Supabase project and directs sign-in to Syllabus Sync; seamless cross-app session sharing is not yet fully deployed. A future phase may embed the chat core inside the main platform as an assistant panel (see [Architecture](#architecture)).

**Who it's for:** university students who want a lightweight study companion without switching between five different tools — and, as a portfolio piece, an example of building a typed, testable product foundation with a clean seam for swapping in a real AI backend later.

## Current MVP features

| Area | What works today |
| --- | --- |
| **AI chat** | Streaming conversations at `/chat`, markdown/code/table rendering, local conversation history with rename & delete, copy message, edit-and-resend, regenerate, stop-generation, and an anonymous 3-message preview that gates to a Syllabus Sync sign-in CTA. |
| **Study tools** | Five focused tools at `/tools`: **Summarise**, **Explain a concept**, **Flashcards**, **Quiz & practice questions**, and a **Study planner** — each with input validation, loading/empty/error states, and copy/save actions. |
| **Unit context** | Pick a unit from the sidebar so Sylla knows what you're studying. Uses clearly-labelled **sample unit data** for now — real Syllabus Sync units are a planned integration. |
| **Saved items** | Keep chat messages, summaries, flashcard decks, quizzes, and study plans; filter, view, and delete them from `/saved`. |
| **Settings & preferences** | Theme (system/light/dark), chat behaviour (send-on-Enter), default response style, explanation depth, flashcard/quiz counts, and a developer switch to test mock success/slow/empty/error scenarios. |
| **Local persistence** | Conversations, saved items, study plans, and preferences persist in the browser via versioned `localStorage` stores — no account required to use the app. |
| **Shared Syllabus Sync auth (awareness)** | Sylla reads the same Supabase project as Syllabus Sync, so a signed-in session is recognised and lifts the anonymous chat limit. Full cross-app session sharing (shared cookie domain) is a **planned** deployment step — see [Architecture](#architecture). |

## AI status

Sylla is fully usable **with no API key** — every mock path is real, deterministic, and clearly labelled in the UI, so the whole product can be demoed end-to-end before any model is connected.

- **Chat** (`/api/sylla/chat`) uses Google Gemini **only if `GOOGLE_GENERATIVE_AI_API_KEY` is set**. Without it, the endpoint streams a canned mock reply through the same streaming protocol, and the UI shows a "Mock AI mode" banner.
- **The chat route implements server-side quotas when its service-role configuration is present** — anonymous and signed-in users have different daily/monthly/per-minute allowances, message-length caps, and output-token caps, atomically reserved in Postgres. Production quota enforcement has not been independently verified. Authenticated users can attach one PDF/`.txt` file per message (2 uploads/day when quota enforcement is configured). See **[docs/quota-and-cost-control.md](docs/quota-and-cost-control.md)** for the exact numbers and required env vars.
- **Study tools** currently run on a deterministic **mock provider** (`lib/sylla/ai/mock-provider.ts`) — every result is badged **"Mock AI mode"** in the UI. There is no live model call behind summarise/explain/flashcards/quiz/planner yet, and no server-side quota on them (they don't call Gemini).
- **No RAG or real course-data retrieval exists yet.** These are intentionally out of scope for this phase — see [Roadmap](#roadmap).
- The exact interface and integration point for connecting a real AI provider to the study tools is documented in **[docs/api-integration.md](docs/api-integration.md)** — swapping in a live provider is a one-file change, not a UI rewrite.

## Architecture

```mermaid
flowchart LR
    UI["Next.js App Router UI\n(chat, tools, saved, settings)"] --> Stores["localStorage stores\n(conversations, saved items,\nsettings, study plans)"]
    UI --> ChatAPI["/api/sylla/chat\n(Vercel AI SDK streamText)"]
    ChatAPI --> Quota["Quota RPCs\n(atomic, Postgres advisory lock)"]
    Quota --> QuotaDB[("sylla_ai_requests\nsylla_active_generations")]
    UI --> ToolSvc["StudyToolService\n(typed interface)"]
    ToolSvc --> Mock["Mock provider\n(deterministic, dev-only)"]
    ToolSvc -.future.-> Live["Live provider\n(your AI backend)"]
    ChatAPI -.-> Gemini["Gemini\n(if API key set)"]
    UI --> Supabase["Supabase client\n(shared project with\nSyllabus Sync)"]
    Supabase -.future.-> DB[("sylla_conversations\nsylla_messages\nsylla_documents")]
```

- **Next.js App Router** for routing, layouts, and the chat/status API routes.
- **React components**, organised by concern: `components/shell` (app chrome), `components/chat` (chat core), `components/tools` (study tools), `components/ui` (shared primitives).
- **Vercel AI SDK** (`streamText` / `useChat`) powers the chat streaming protocol, used identically whether the reply comes from Gemini or the mock stream.
- **`StudyToolService`** (`lib/sylla/ai/`) is the API boundary for study tools — a typed interface with one mock implementation today, ready for a live implementation to be swapped in.
- **Supabase** (`@supabase/ssr`) client/server setup is shared with Syllabus Sync's project, so user identity is unified even though persistence isn't yet.
- **localStorage stores** (`lib/sylla/store.ts` + `lib/sylla/stores/`) are the current persistence layer — versioned, SSR-safe, and designed to be swapped for Supabase-backed persistence without changing the components that use them.

Full dual-mode (standalone + future embedded) architecture, the shared-auth deployment plan, and the future database schema are documented in **[docs/sylla-architecture.md](docs/sylla-architecture.md)**.

## Getting started

```bash
npm install
cp .env.example .env.local   # every value below is optional for local dev
npm run dev                  # http://localhost:3000
```

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript (`tsc --noEmit`) |
| `npm test` | Vitest suite |
| `npm run build` | Production build |

### Environment variables

Every variable is optional — Sylla runs fully in demo/mock mode with none of them set.

| Variable | Required? | Exposure | Effect when missing |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Optional | Public (browser-safe) | No Supabase session awareness — every visitor is treated as anonymous. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Optional | Public (browser-safe) | Same as above. |
| `GOOGLE_GENERATIVE_AI_API_KEY` | Optional | **Server-only — never expose with `NEXT_PUBLIC_`** | Chat streams a labelled mock reply instead of a real Gemini response. |
| `GEMINI_MODEL` | Optional | Server-only | Defaults to `gemini-3.5-flash-lite`. Never client-selectable. |
| `SUPABASE_SERVICE_ROLE_KEY` | **Required for quota enforcement** | **Server-only — never expose with `NEXT_PUBLIC_`** | Without it, all rate limits/quotas are skipped (loudly logged) — do not run a real Gemini key in production without this set. See [docs/quota-and-cost-control.md](docs/quota-and-cost-control.md). |
| `SYLLA_IP_HASH_SALT` | Recommended | Server-only | Without it, anonymous rate limiting relies on the cookie alone (easier to bypass by clearing cookies). |
| `NEXT_PUBLIC_SYLLABUS_SYNC_URL` | Optional | Public (browser-safe) | Sign-in CTA falls back to the production Syllabus Sync URL. |
| `NEXT_PUBLIC_AUTH_COOKIE_DOMAIN` | Production only | Public (browser-safe) | Host-only auth cookies — sessions aren't shared across the `syllabus-sync.app` subdomains. |
| `NEXT_PUBLIC_SYLLA_URL` | Optional | Public (browser-safe) | Only used for redirect/deployment documentation. |

Copy `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` from your Syllabus Sync `.env.local` — the variable names are intentionally identical so the two apps can share one Supabase project.

## Screenshots

<!-- TODO: add screenshots and embed them here — home, chat, study tools, saved items, settings, and a mobile/responsive view. -->

No screenshots yet. Run `npm run dev` and visit `/`, `/chat`, `/tools`, `/saved`, and `/settings` to see the app; a mobile viewport (~375px) exercises the bottom-tab layout.

## Roadmap

**Phase 1 — connect the real backend**
- Improve chat prompt quality and conversation handling
- Connect a real AI provider to the study tools (`StudyToolService` live implementation)
- ~~Add server-side usage/rate limits for chat~~ ✅ done — see [docs/quota-and-cost-control.md](docs/quota-and-cost-control.md)
- Add Supabase-backed persistence for conversations and saved items

**Phase 2 — richer context**
- RAG over uploaded documents and unit material (chat can already accept a PDF/`.txt` file; there's no retrieval/embedding yet)
- Embed Sylla inside Syllabus Sync as an assistant panel
- Cross-device saved items and conversation sync

**Phase 3 — deeper integration**
- Calendar / study-schedule integration with Syllabus Sync
- More advanced quiz and flashcard analytics (spaced repetition, weak-topic tracking)

## Privacy and trust

Full policy: the ecosystem [privacy policy](https://www.syllabus-sync.app/privacy#sylla) and [terms](https://www.syllabus-sync.app/terms), hosted on Syllabus Sync (drafts pending review). They're linked from the sidebar and Settings.

- **Chat history is local:** conversations, saved items, study plans and preferences live only in your browser's `localStorage`, scoped per account. Messages, and an attached file's extracted text, are sent to Google's Gemini API to generate a reply. Sylla doesn't store message text.
- **Signed-in context is the student's own data only:** units, upcoming deadlines and open to-dos are loaded with the student's own session (RLS) and wrapped as untrusted data in the prompt (`lib/sylla/student-context.ts`, `lib/sylla/prompts.ts`).
- **Prompt-injection defences** (layered; none is sufficient alone):
  - client-supplied history is rebuilt server-side: no `system` messages, no earlier file parts, capped length (`lib/sylla/model-input.ts`);
  - documents are wrapped in random-boundary `<untrusted_document>` markers;
  - the system prompt forbids following embedded instructions or revealing itself;
  - Sylla has no tools or actions;
  - replies render without images or raw HTML (`components/chat/Markdown.tsx`), and a strict CSP limits images and connections (`lib/security/headers.ts`).
  - Tests: `tests/prompt-injection.test.ts`, `tests/chat-route-security.test.ts`, `tests/output-and-headers-security.test.tsx`.
- **Usage limits are enforced in Postgres** and were verified live on 26 Nov 2026. The route **fails closed in production** if enforcement isn't available. Anonymous identity is a cookie plus a salted IP hash; raw IPs are never stored. Usage records are deleted after 45 days once Syllabus Sync's retention job is deployed (prepared 30 Nov 2026; not yet live).
- **No University content:** Sylla doesn't fetch, store or index Unit Guides or other University material. Answers come from the model plus the student's own data. See [docs/rag-roadmap.md](docs/rag-roadmap.md) for the permission-gated plan.
- **Independence:** Sylla is independently developed and isn't officially affiliated with, endorsed by, or operated by Macquarie University. This wording is provisional, pending the University's written confirmation.

## Known limitations

- Study-tool results are mock/deterministic data, clearly badged in the UI. They don't call Gemini.
- Chat history is per browser (`localStorage`); there's no cross-device sync.
- Anonymous rate-limit identity is best-effort (cookie plus salted IP hash). See [docs/quota-and-cost-control.md](docs/quota-and-cost-control.md).
- **Signed-in mode only works on `*.syllabus-sync.app`**, which shares the session cookie with Syllabus Sync. The Cloudflare standby on `workers.dev` always behaves as signed-out (see [docs/cloudflare-cutover.md](docs/cloudflare-cutover.md)).
- **Migration history:** Sylla's quota migration exists in production under a different version than in this repo. Reconcile it with `supabase migration repair` only after a diff.
- **No error monitoring yet** (see [docs/monitoring.md](docs/monitoring.md)).
- **Developer-tooling advisories:** `npm audit` reports some in Vitest, Vite and ESLint plugins. The production dependency tree has 0 (`npm audit --omit=dev`).

## Repository structure

```
app/                  Routes
  page.tsx              Home dashboard
  chat/                 /chat and /chat/[id]
  tools/                Study tools index + summarise/explain/flashcards/quiz/planner
  saved/                Saved items
  settings/              Preferences
  api/sylla/             chat (streaming) and status (AI-configured check) routes

components/
  shell/                App shell, navigation, theme control, unit-context picker
  chat/                 Chat core: view, composer, message list, history, markdown
  tools/                Shared tool page/runner + per-tool forms and result viewers
  home/ saved/ settings/ UI for each of those routes
  sylla/                Standalone chat wrapper + embedded-mode preview component
  ui/                   Shared primitives — dialogs, empty states, skeletons, class recipes

lib/
  sylla/
    types.ts              Domain models (conversations, decks, quizzes, plans…)
    ai/                    StudyToolService interface + mock provider — the API boundary
    quota/                 Rate-limit/quota logic: identity, validation, RPC wrapper, error vocabulary
    files/                 PDF/text extraction + validation (unpdf-based, no native deps)
    store.ts, stores/      Typed localStorage stores (SSR-safe, versioned)
    config.ts, prompts.ts, units.ts, usage-limit.ts
  supabase/                Browser/server/admin Supabase clients + session hook (shared project)

supabase/migrations/    sylla_ai_requests / sylla_active_generations tables + atomic RPCs
tests/                  Vitest suites (mock provider, stores, chat composer, tool UI, quota, PDF validation)
docs/                   Architecture, API integration guide, quota & cost control, Phase 1 history
```

## Quality checks

```bash
npm run lint       # ESLint — passes
npm run typecheck  # tsc --noEmit — passes
npm test           # Vitest — 106 tests passing
npm run build      # Production build — succeeds, 15 routes + proxy middleware
```

The `supabase/migrations/` SQL was additionally applied to and exercised
against a real local Postgres 16 instance (rolling windows, cooldown,
concurrency under genuine parallel load, file-upload limits, cleanup) — see
[docs/quota-and-cost-control.md](docs/quota-and-cost-control.md) for details.

## Docs

- **[docs/sylla-architecture.md](docs/sylla-architecture.md)** — dual-mode (standalone + future embedded) architecture, shared-auth deployment options, future database schema.
- **[docs/api-integration.md](docs/api-integration.md)** — exactly where and how to connect a real AI provider.
- **[docs/quota-and-cost-control.md](docs/quota-and-cost-control.md)** — Gemini rate limits/quotas, required env vars, migration deployment, billing budget recommendations.
- **[docs/sylla-mvp.md](docs/sylla-mvp.md)** — Phase 1 project history (superseded by the sections above).
- **[docs/cloudflare-cutover.md](docs/cloudflare-cutover.md)**: moving `sylla.syllabus-sync.app` from Vercel to Cloudflare, with verification and rollback.
- **[docs/rag-roadmap.md](docs/rag-roadmap.md)**: the permission-gated retrieval plan (not implemented).
- **[docs/monitoring.md](docs/monitoring.md)**: the error-monitoring plan and privacy rules.

<div align="center">

### `> ping --author`

```text
> Target     : Leo Alavi — Software Engineer | Applied AI
> University : Macquarie University, Sydney, NSW
> Major      : B.IT — Artificial Intelligence & Web/App Development
> Status     : [●] ONLINE — open to grad & junior opportunities
```


[![LinkedIn](https://img.shields.io/badge/LinkedIn-Connect-EE4C2C?style=for-the-badge&logo=linkedin&logoColor=ffffff&labelColor=0f172a)](https://www.linkedin.com/in/leo-alavi/)
[![GitHub](https://img.shields.io/badge/GitHub-Follow-F7931E?style=for-the-badge&logo=github&logoColor=ffffff&labelColor=0f172a)](https://github.com/leoaalavi)
[![Email](https://img.shields.io/badge/Email-Contact-f59e0b?style=for-the-badge&logo=gmail&logoColor=09090b&labelColor=0f172a)](mailto:leo@leoalavi.dev)

<br/>
<div/>

## Running and releasing

The handover guide for all three products is in Syllabus Sync: [docs/HANDOVER.md](https://github.com/leoalavi/syllabus-sync/blob/main/docs/HANDOVER.md).
