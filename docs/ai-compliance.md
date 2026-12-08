# Sylla: AI provider compliance (Gemini)

Checked 3 December 2026 against Google's current **Gemini API Additional Terms of Service**, effective 23 March 2026. Source: https://ai.google.dev/gemini-api/terms, which now redirects to https://aistudio.google.com/docs/terms. Pricing: https://ai.google.dev/gemini-api/docs/pricing. This note summarises the terms; it is not legal advice.

## What the terms say

| Topic                                             | Gemini API terms                                                                                                                                                                                     |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Age**                                           | Users of the APIs must be **18 or older**. The API must not be used in a service "directed towards or is likely to be accessed by individuals under the age of 18".                                  |
| Intended use                                      | For developers building for professional or business purposes                                                                                                                                        |
| **Unpaid tier**                                   | Prompts and responses may be used to improve Google's products, and **human reviewers may read them** (after they're disconnected from the account). Google says not to submit personal information. |
| **Paid tier** (Cloud project with active billing) | Prompts and responses are **not** used to improve products. They're logged for a limited period only for abuse detection, under the Data Processing Addendum.                                        |
| EEA, Switzerland, UK users                        | Paid Services only                                                                                                                                                                                   |
| Other                                             | No clinical or medical advice; Grounding with Google Search stores prompts and outputs for 30 days                                                                                                   |

## What this means for Sylla

1. **Never run the unpaid tier with students' data.** Sylla sends units, deadlines, to-dos and file text, which is personal information. Live AI needs a **billing-enabled** Cloud project.
2. **Age is a blocker for general student access.** University students include 17-year-old first-years, so a student-wide service is "likely to be accessed" by under-18s. Before switching live AI on for real students, choose one:
   - **(a) Age gate:** live AI only for accounts that confirm they're 18 or older (and the terms must say so); everyone else gets preview mode;
   - **(b) Another route:** Vertex AI (Google Cloud terms) or another provider whose terms allow 16–17-year-olds. **Check those terms before choosing**; this note doesn't assess them;
   - **(c) Stay in preview** (mock) until this is settled.
3. **Privacy policy:** name Google as an AI subprocessor, state what is sent, state that files aren't stored, and give the paid-tier retention statement.
4. **University content:** unchanged. No scraping, indexing, ingestion or RAG over Unit Guides or Handbook content (`lib/sylla/university-content-policy.ts`, enforced by a test).

## Cost bounds (current published pricing)

- **Flash models:** roughly US$0.30–1.50 per million input tokens and US$2.50–7.50 per million output tokens, depending on the model. Gemini 3.8 Flash's introductory rate ends 31 Dec 2026.
- **One Sylla chat** is at most about 8k input and 1k output tokens, so under US$0.02 even at standard 3.8 Flash rates.
- **The production cap** of 500 requests a day (`SYLLA_GLOBAL_DAILY_REQUEST_CAP`) limits the worst case to about **US$10 a day**. Tier 1 billing also has Google's own spend limit of $10 per 10 minutes.
- **Per-user quotas** (5 a minute, 20 a day, 200 a month) still apply.

## Production configuration (`wrangler.jsonc`, 3 Dec 2026)

- `SYLLA_AI_PROVIDER: "mock"`: explicit and fail-safe. Switch to `"gemini"` only after items 1–3 above are settled.
- `SYLLA_GLOBAL_DAILY_REQUEST_CAP: "500"`: fails closed.
- **The live domain is on Cloudflare** since 7 December 2026, so this configuration is what students get.
- **Full switch-on checklist:** `docs/live-ai-requirements.md`.

## Other providers (checked 8 December 2026)

| Provider | Finding | Source |
| --- | --- | --- |
| Gemini API | Unchanged: 18+, and not "likely to be accessed by" under-18s | https://aistudio.google.com/docs/terms (effective 23 Mar 2026) |
| Cloudflare Workers AI | Doesn't train on customer content; zero retention for ordinary inference; 10,000 neurons a day free, then errors on the Free plan and charges on Paid | https://developers.cloudflare.com/workers-ai/platform/data-usage/ and https://developers.cloudflare.com/workers-ai/platform/pricing/ |
| Cloudflare's agreements | No age rule for customers or their users; no training on customer content; third-party model licences apply | https://www.cloudflare.com/terms/ and https://www.cloudflare.com/service-specific-terms-developer-platform/ |
| Gemma 4 licence | Apache 2.0, no age rule | https://gemma.ai/resources/apache-2/ |
| Anthropic | Minors allowed with age verification, moderation, monitoring and AI disclosure | https://support.claude.com/en/articles/9307344 |
| OpenAI | Minors only with a parent's or guardian's consent | https://openai.com/policies/services-agreement/ (effective 1 Jan 2026) |
| Mistral | Same as OpenAI | https://legal.mistral.ai/terms/commercial-terms-of-service (effective 25 Sep 2026) |

Not read: OpenAI's service-specific terms, and the licences of open models other than Gemma 4. Cloudflare doesn't say which country processes a request.
