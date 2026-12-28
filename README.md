<div align="center">

<!-- Typing animation -->

[![Animated summary of Sylla](https://readme-typing-svg.demolab.com?font=JetBrains+Mono&weight=700&size=20&duration=2800&pause=700&color=A6192E&center=true&vCenter=true&width=860&lines=AI-Assisted+Study+Platform;Streaming+Chat+%C2%B7+Summaries+%C2%B7+Flashcards+%C2%B7+Quizzes;Next.js+16+%C2%B7+React+19+%C2%B7+TypeScript+%C2%B7+Vercel+AI+SDK;Part+of+the+Syllabus+Sync+Ecosystem)](https://readme-typing-svg.demolab.com)

<!-- Badges -->

![License: MIT](https://img.shields.io/badge/License-MIT-f59e0b?style=for-the-badge)
![Next.js 16](https://img.shields.io/badge/Next.js_16-000?style=for-the-badge&logo=nextdotjs&logoColor=white)
![React 19](https://img.shields.io/badge/React_19-61DAFB?style=for-the-badge&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Tailwind CSS 4](https://img.shields.io/badge/Tailwind_CSS_4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white)
![Vercel AI SDK 7](https://img.shields.io/badge/Vercel_AI_SDK_7-000000?style=for-the-badge&logo=vercel&logoColor=white)
![Tests](https://img.shields.io/badge/Tests-Vitest-6E9F18?style=for-the-badge)

</div>

<img alt="" src="https://capsule-render.vercel.app/api?type=rect&color=0:0f172a,30:a6192e,60:6366f1,100:0f172a&height=2" width="100%"/>

<br/>

# Sylla — AI-Assisted Study Platform

> **Sylla is an AI-assisted study platform for the Syllabus Sync ecosystem.**

It combines streaming chat with early study workflows for explanations, summaries, flashcards, quizzes and study plans. It runs as a separate application and as a chat panel inside [Syllabus Sync](https://www.syllabus-sync.app).

**Status, December 2026: Preview — Live AI Temporarily Disabled.** The public site returns clearly labelled preview replies, and the study tools use a deterministic mock provider.

Sylla is an **independent, student-built assistant** and is **not an official Macquarie University service**. It never presents invented university data as real, and is designed to flag uncertainty instead of guessing.

**[Live App](https://sylla.syllabus-sync.app)** · **[Syllabus Sync](https://www.syllabus-sync.app)** · **[Architecture](docs/sylla-architecture.md)** · **[API Integration Guide](docs/api-integration.md)** · **[Live AI Requirements](docs/live-ai-requirements.md)**

<br/>

<img alt="" src="https://capsule-render.vercel.app/api?type=rect&color=0:0f172a,30:a6192e,60:6366f1,100:0f172a&height=2" width="100%"/>

<br/>

## Implemented Today

| Area | What works today |
| --- | --- |
| **AI chat** | Streaming conversations at `/chat`, markdown/code/table rendering, local conversation history with rename & delete, copy message, edit-and-resend, regenerate, stop-generation, and an anonymous 3-message preview that gates to a Syllabus Sync sign-in CTA. |
| **Study tools** | Five focused tools at `/tools`: **Summarise**, **Explain a concept**, **Flashcards**, **Quiz & practice questions**, and a **Study planner** — each with input validation, loading/empty/error states, and copy/save actions. |
| **Unit context** | Pick a unit from the sidebar so Sylla knows what you're studying. Signed-in students see their own Syllabus Sync units; signed-out visitors see clearly labelled **sample units**. |
| **Saved items** | Keep chat messages, summaries, flashcard decks, quizzes, and study plans; filter, view, and delete them from `/saved`. |
| **Settings & preferences** | Theme (system/light/dark), chat behaviour (send-on-Enter), default response style, explanation depth, flashcard/quiz counts, and a developer switch to test mock success/slow/empty/error scenarios. |
| **Local persistence** | Conversations, saved items, study plans, and preferences persist in the browser via versioned `localStorage` stores — no account required to use the app. |
| **Shared Syllabus Sync sign-in** | Sylla uses the same Supabase project and session cookie as Syllabus Sync, so a signed-in student is recognised and the anonymous chat limit is lifted. |
| **Inside Syllabus Sync** | The same chat opens as a panel in Syllabus Sync. Only Syllabus Sync may embed it. |

<br/>

<img alt="" src="https://capsule-render.vercel.app/api?type=rect&color=0:0f172a,30:a6192e,60:6366f1,100:0f172a&height=2" width="100%"/>

<br/>

## 🤖 AI Status

Live AI is **off**. Sylla is fully usable without it: every preview path is deterministic and clearly labelled in the interface.

- **Chat** (`/api/sylla/chat`) streams a labelled preview reply through the same protocol a live model would use.
- **Three locks** must all be open before a live reply is possible: the deployment setting, a database switch, and the signed-in student's own consent and 18+ confirmation. If any lock can't be read, it counts as closed.
- **Chosen provider:** Cloudflare Workers AI with Gemma 4 26B. Gemini support also exists. Neither is in use. See [docs/live-ai-requirements.md](docs/live-ai-requirements.md).
- **Study tools** run on a deterministic mock provider (`lib/sylla/ai/mock-provider.ts`), and every result is badged **"Mock AI mode"**.
- **Limits** on requests, message length, output and uploads are enforced in Postgres. See [docs/quota-and-cost-control.md](docs/quota-and-cost-control.md).
- **No RAG or course-data retrieval exists.** See the [roadmap](#roadmap).

<br/>

<img alt="" src="https://capsule-render.vercel.app/api?type=rect&color=0:0f172a,30:a6192e,60:6366f1,100:0f172a&height=2" width="100%"/>

<br/>

## 🏗️ Technical Architecture

### Runtime Stack

| Layer | Technology |
| --- | --- |
| **Framework** | Next.js 16 (App Router), TypeScript |
| **UI** | React 19, Tailwind CSS 4 |
| **AI** | Vercel AI SDK 7, currently serving preview replies only |
| **Database & Auth** | Supabase, shared with Syllabus Sync |
| **Persistence** | Versioned `localStorage` stores |
| **Infrastructure** | Cloudflare Workers with the OpenNext adapter |
| **Testing** | Vitest and Testing Library |

### System Diagram

```mermaid
flowchart LR
    UI["Next.js App Router UI\n(chat, tools, saved, settings)"] --> Stores["localStorage stores\n(conversations, saved items,\nsettings, study plans)"]
    UI --> ChatAPI["/api/sylla/chat\n(Vercel AI SDK streamText)"]
    ChatAPI --> Quota["Quota RPCs\n(atomic, Postgres advisory lock)"]
    Quota --> QuotaDB[("sylla_ai_requests\nsylla_active_generations")]
    UI --> ToolSvc["StudyToolService\n(typed interface)"]
    ToolSvc --> Mock["Mock provider\n(deterministic, dev-only)"]
    ToolSvc -.future.-> Live["Live provider\n(not connected)"]
    ChatAPI --> Preview["Preview replies\n(current)"]
    ChatAPI -.off.-> LiveAI["Live AI\n(Workers AI or Gemini)"]
    UI --> Supabase["Supabase client\n(shared project with\nSyllabus Sync)"]
    Supabase -.future.-> DB[("sylla_conversations\nsylla_messages\nsylla_documents")]
```

### Key Architectural Decisions

- **Next.js App Router** for routing, layouts, and the chat/status API routes.
- **React components**, organised by concern: `components/shell` (app chrome), `components/chat` (chat core), `components/tools` (study tools), `components/ui` (shared primitives).
- **Vercel AI SDK** (`streamText` / `useChat`) powers the chat streaming protocol, used identically whether the reply comes from a live model or the preview stream.
- **`StudyToolService`** (`lib/sylla/ai/`) is the API boundary for study tools — a typed interface with one mock implementation today, ready for a live implementation to be swapped in.
- **Supabase** (`@supabase/ssr`) client/server setup is shared with Syllabus Sync's project, so user identity is unified. Chat history and saved items are not stored there.
- **localStorage stores** (`lib/sylla/store.ts` + `lib/sylla/stores/`) are the current persistence layer — versioned, SSR-safe, and designed to be swapped for Supabase-backed persistence without changing the components that use them.

The standalone and embedded modes, shared sign-in and the future database schema are described in **[docs/sylla-architecture.md](docs/sylla-architecture.md)**.

<br/>

<img alt="" src="https://capsule-render.vercel.app/api?type=rect&color=0:0f172a,30:a6192e,60:6366f1,100:0f172a&height=2" width="100%"/>

<br/>

## 🔒 Privacy and Security

Full policy: the ecosystem [privacy policy](https://www.syllabus-sync.app/privacy#sylla) and [terms](https://www.syllabus-sync.app/terms), hosted on Syllabus Sync (drafts pending review). They're linked from the sidebar and Settings.

- **Chat history is local:** conversations, saved items, study plans and preferences live only in your browser's `localStorage`, scoped per account. While live AI is off, nothing a student types is sent to an AI provider. Sylla doesn't store message text.
- **Signed-in context is the student's own data only:** for live replies, units, upcoming deadlines and open to-dos are loaded with the student's own session (RLS) and wrapped as untrusted data in the prompt (`lib/sylla/student-context.ts`, `lib/sylla/prompts.ts`).
- **Prompt-injection defences** (layered; none is sufficient alone):
  - client-supplied history is rebuilt server-side: no `system` messages, no earlier file parts, capped length (`lib/sylla/model-input.ts`);
  - documents are wrapped in random-boundary `<untrusted_document>` markers;
  - the system prompt forbids following embedded instructions or revealing itself;
  - Sylla has no tools or actions;
  - replies render without images or raw HTML (`components/chat/Markdown.tsx`), and a strict CSP limits images and connections (`lib/security/headers.ts`).
  - Tests: `tests/prompt-injection.test.ts`, `tests/chat-route-security.test.ts`, `tests/output-and-headers-security.test.tsx`.
- **Usage limits are enforced in Postgres** and were verified live on 26 Nov 2026. The route **fails closed in production** if enforcement isn't available. Anonymous identity is a cookie plus a salted IP hash; raw IPs are never stored. Usage records are deleted after 45 days by a retention job in Syllabus Sync.
- **No University content:** Sylla doesn't fetch, store or index Unit Guides or other University material. Answers come from the model plus the student's own data. See [docs/rag-roadmap.md](docs/rag-roadmap.md) for the permission-gated plan.
- **Independence:** Sylla is independently developed and isn't officially affiliated with, endorsed by, or operated by Macquarie University. This wording is provisional, pending the University's written confirmation.

<br/>

<img alt="" src="https://capsule-render.vercel.app/api?type=rect&color=0:0f172a,30:a6192e,60:6366f1,100:0f172a&height=2" width="100%"/>

<br/>

## Quick Start

```bash
git clone https://github.com/leoalavi/Sylla.git
cd Sylla
npm ci
cp .env.example .env.local   # every value below is optional for local dev
npm run dev                  # http://localhost:3000
```

### Quality Assurance

```bash
npm run lint       # ESLint
npm run typecheck  # tsc --noEmit
npm test           # Vitest, 266 tests
npm run build      # production build
```

GitHub Actions runs these checks on every push. The `supabase/migrations/` SQL was additionally applied to and exercised against a real local Postgres 16 instance (rolling windows, cooldown, concurrency under genuine parallel load, file-upload limits, cleanup) — see [docs/quota-and-cost-control.md](docs/quota-and-cost-control.md) for details.

<br/>

<img alt="" src="https://capsule-render.vercel.app/api?type=rect&color=0:0f172a,30:a6192e,60:6366f1,100:0f172a&height=2" width="100%"/>

<br/>

## Environment Variables

Every variable is optional — Sylla runs fully in demo/mock mode with none of them set.

| Variable | Required? | Exposure | Effect when missing |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Optional | Public (browser-safe) | No Supabase session awareness — every visitor is treated as anonymous. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Optional | Public (browser-safe) | Same as above. |
| `SYLLA_AI_PROVIDER` | Optional | Server-only | `mock`, `workers-ai` or `gemini`. Production uses `mock`. |
| `GOOGLE_GENERATIVE_AI_API_KEY` | Optional | **Server-only — never expose with `NEXT_PUBLIC_`** | Gemini cannot be used; chat streams a labelled preview reply. A key alone does not enable live AI. |
| `GEMINI_MODEL` | Optional | Server-only | Defaults to `gemini-3.5-flash-lite`. Never client-selectable. |
| `SUPABASE_SERVICE_ROLE_KEY` | **Required for quota enforcement** | **Server-only — never expose with `NEXT_PUBLIC_`** | Without it, all rate limits/quotas are skipped (loudly logged) — do not run a live model in production without this set. See [docs/quota-and-cost-control.md](docs/quota-and-cost-control.md). |
| `SYLLA_IP_HASH_SALT` | Recommended | Server-only | Without it, anonymous rate limiting relies on the cookie alone (easier to bypass by clearing cookies). |
| `NEXT_PUBLIC_SYLLABUS_SYNC_URL` | Optional | Public (browser-safe) | Sign-in CTA falls back to the production Syllabus Sync URL. |
| `NEXT_PUBLIC_AUTH_COOKIE_DOMAIN` | Production only | Public (browser-safe) | Host-only auth cookies — sessions aren't shared across the `syllabus-sync.app` subdomains. |
| `NEXT_PUBLIC_SYLLA_URL` | Optional | Public (browser-safe) | Only used for redirect/deployment documentation. |

Copy `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` from your Syllabus Sync `.env.local` — the variable names are intentionally identical so the two apps can share one Supabase project.

<br/>

<img alt="" src="https://capsule-render.vercel.app/api?type=rect&color=0:0f172a,30:a6192e,60:6366f1,100:0f172a&height=2" width="100%"/>

<br/>

## Repository Layout

```text
app/                  Routes
  page.tsx              Home dashboard
  chat/                 /chat and /chat/[id]
  tools/                Study tools index + summarise/explain/flashcards/quiz/planner
  saved/                Saved items
  settings/              Preferences
  embed/                 Chat panel shown inside Syllabus Sync
  api/sylla/             chat (streaming), consent and status routes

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

<br/>

<img alt="" src="https://capsule-render.vercel.app/api?type=rect&color=0:0f172a,30:a6192e,60:6366f1,100:0f172a&height=2" width="100%"/>

<br/>

## Roadmap

These are plans, not commitments.

**Phase 1 — connect the real backend**

- Improve chat prompt quality and conversation handling
- Connect a real AI provider to the study tools (`StudyToolService` live implementation)
- Add Supabase-backed persistence for conversations and saved items

**Phase 2 — richer context**

- RAG over uploaded documents and unit material (chat can already accept a PDF/`.txt` file; there's no retrieval/embedding yet)
- Cross-device saved items and conversation sync

**Phase 3 — deeper integration**

- Calendar / study-schedule integration with Syllabus Sync
- More advanced quiz and flashcard analytics (spaced repetition, weak-topic tracking)

<br/>

<img alt="" src="https://capsule-render.vercel.app/api?type=rect&color=0:0f172a,30:a6192e,60:6366f1,100:0f172a&height=2" width="100%"/>

<br/>

## Known Limitations

- Study-tool results are mock/deterministic data, clearly badged in the UI. They don't call an AI model.
- Chat history is per browser (`localStorage`); there's no cross-device sync.
- Anonymous rate-limit identity is best-effort (cookie plus salted IP hash). See [docs/quota-and-cost-control.md](docs/quota-and-cost-control.md).
- **Signed-in mode only works on `*.syllabus-sync.app`**, which shares the session cookie with Syllabus Sync.
- **Migration history:** Sylla's quota migration exists in production under a different version than in this repo. Reconcile it with `supabase migration repair` only after a diff.
- **Browser error monitoring is built but switched off** (see [docs/monitoring.md](docs/monitoring.md)).
- **Developer-tooling advisories:** `npm audit` reports some in Vitest, Vite and ESLint plugins. The production dependency tree has 0 (`npm audit --omit=dev`).

<br/>

<img alt="" src="https://capsule-render.vercel.app/api?type=rect&color=0:0f172a,30:a6192e,60:6366f1,100:0f172a&height=2" width="100%"/>

<br/>

## Documentation Map

| Document | Path |
| --- | --- |
| Architecture: standalone and embedded modes, shared sign-in, future schema | [docs/sylla-architecture.md](docs/sylla-architecture.md) |
| Connecting an AI provider to the study tools | [docs/api-integration.md](docs/api-integration.md) |
| What must be true before live AI is switched on | [docs/live-ai-requirements.md](docs/live-ai-requirements.md) |
| AI provider terms | [docs/ai-compliance.md](docs/ai-compliance.md) |
| Quotas and cost control | [docs/quota-and-cost-control.md](docs/quota-and-cost-control.md) |
| Monitoring plan and privacy rules | [docs/monitoring.md](docs/monitoring.md) |
| Permission-gated retrieval plan (not implemented) | [docs/rag-roadmap.md](docs/rag-roadmap.md) |
| Record of the move to Cloudflare, 7 December 2026 | [docs/cloudflare-cutover.md](docs/cloudflare-cutover.md) |
| Phase 1 project history | [docs/sylla-mvp.md](docs/sylla-mvp.md) |
| Handover guide for all three products | [docs/HANDOVER.md in Syllabus Sync](https://github.com/leoalavi/syllabus-sync/blob/main/docs/HANDOVER.md) |

<br/>

<img alt="" src="https://capsule-render.vercel.app/api?type=rect&color=0:0f172a,30:a6192e,60:6366f1,100:0f172a&height=2" width="100%"/>

<br/>

## 🎯 Project Governance

### License

Released under the **MIT License**; see [LICENSE](LICENSE).

### Maintainer

| Name | Role |
| --- | --- |
| Leo Alavi | Maintainer |

<br/>

<div align="center">

[![LinkedIn](https://img.shields.io/badge/LinkedIn-Connect-a6192e?style=for-the-badge&logo=linkedin&logoColor=ffffff&labelColor=0f172a)](https://www.linkedin.com/in/leo-alavi/)
[![GitHub](https://img.shields.io/badge/GitHub-Follow-6366f1?style=for-the-badge&logo=github&logoColor=ffffff&labelColor=0f172a)](https://github.com/leoalavi)
[![Email](https://img.shields.io/badge/Email-Contact-f59e0b?style=for-the-badge&logo=gmail&logoColor=09090b&labelColor=0f172a)](mailto:leo@leoalavi.dev)

<br/>

_Sylla is independently developed and is not affiliated with, endorsed by, or operated by Macquarie University._

</div>
