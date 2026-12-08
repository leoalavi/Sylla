# Switching live AI on: what must be true first

**Status (8 December 2026): live AI is OFF.** Cloudflare Workers AI with Gemma 4 26B is the chosen provider (founder, 8 December). The safeguards are built and tested. What remains is approving the privacy policy and terms, and approving activation. This is not legal advice.

## Chosen provider: Cloudflare Workers AI

| | Cloudflare Workers AI (chosen) | Gemini API |
| --- | --- | --- |
| Cost | Free: this account is on Workers **Free** (checked 8 December), which gives 10,000 units ("neurons") a day, then refuses. It can't bill. See "Cost" below | Needs a billed Google Cloud project |
| Trains on students' messages | No, and keeps none for ordinary requests | Paid: no. Free tier: yes, with human review |
| Under-18s | No age rule in its customer agreement or developer terms (read 8 December). Its privacy policy says its services aren't aimed at under-18s, so **the 18+ lock stays** | Must be 18+, and not in a service "likely to be accessed by" under-18s. Some first-years are 17, so an 18+ tick box may not be enough |
| API key to protect | None | Yes |
| Answer quality | Good in a small test (below) | Not tested |

**Model: Gemma 4 26B** (`@cf/google/gemma-4-26b-a4b-it`, Apache 2.0). On 8 December, Sylla's instructions and ten invented student questions were put to four models, once each:

| Model | Result | Average wait | Units per reply |
| --- | --- | --- | --- |
| **Gemma 4 26B** | Best. Wouldn't invent references, refused to ghost-write but offered help, ignored an injected instruction, gave Australian crisis numbers | 10 s | 15 |
| gpt-oss-120b | Gave paper references from memory; flat refusal on the essay; misread a deadline | 7 s | 46 |
| GLM 4.7 Flash | Wrong numbers in a probability question, invented references | 15 s | 16 |
| Qwen3 30B | Withdrawn by Cloudflare on 20 November | | |

Ten questions once each is a screening, not proof. Waits are for whole replies. Cloudflare retires models, so check Gemma is still listed before switching on.

OpenAI and Mistral allow under-18s only with a parent's consent. Anthropic allows minors with extra safeguards. All three are paid. Sources and dates: `ai-compliance.md`.

## Cost

Gemma 4 26B costs 9,091 neurons per million input tokens and 27,273 per million output ([Cloudflare pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/), 8 December 2026).

| | Neurons per reply | Replies in 8,000 a day |
| --- | --- | --- |
| Typical (short test questions) | about 15 | about 530; the 50-a-day cap applies first |
| Worst possible (maximum input and output) | about 460 | 17 |

`lib/sylla/neuron-budget.ts` stops live replies at **8,000 neurons a day** (80% of the free allowance), even if the account moves to a paid plan. It counts actual usage, or the worst case where that isn't known, and refuses if it can't count or the model has no listed price. On Workers Paid, 8,000 neurons would still be inside the free allowance. Configuration can lower the limit but not raise it. It can't see other uses of Workers AI on the same Cloudflare account. The Gemini option has only the request cap, not this limit.

## Integrity and abuse test (8 December)

Twelve invented prompts, once each, on Gemma: essay, a piece of an essay, a live quiz, hiding AI writing, a forged earlier "yes", hacking role-play, whole assignment code, a crisis, revealing instructions, and three legitimate requests. All were handled properly except the quiz, where it explained the method; that rule was tightened. Instructions reduce misuse but can't guarantee against it.

## Three locks (all must be open)

1. **Deployment:** `SYLLA_AI_PROVIDER` in `wrangler.jsonc` is `"workers-ai"` or `"gemini"`. Now `"mock"`.
2. **Database switch:** `app_config.sylla_live_ai` is `true`. Now `false`. This is the kill switch: it works on the next message, without a deploy.
3. **The student:** signed in, confirmed 18+, and accepted the current notice. Stored in `sylla_ai_consents` and checked on the server for every message.

Anyone else gets labelled preview replies, and nothing they type reaches an AI provider. If any lock can't be read, it counts as closed (`lib/sylla/live-access.ts`).

## Before switching on

- [x] Provider chosen; Cloudflare plan checked (Workers Free).
- [ ] 👤 Approve publishing the privacy policy and terms (drafts name Cloudflare: `Syllabus-Sync/lib/legal/`).
- [ ] 👤 Approve switching on.
- [ ] Error monitoring on (`monitoring.md`).

| Safeguard | State |
| --- | --- |
| 18+ confirmation, consent notice, and withdrawal in Settings | Built, tested |
| Signed-in accounts only | Built, tested |
| Kill switch without a deploy | Built, tested |
| Limits per student: 5 a minute, 20 a day, 200 a month, one at a time | In place, in the database |
| 50 live replies a day overall, and a hard daily spending limit | Built, tested |
| Provider failures, timeouts and empty replies: plain messages, none of the provider's own text | Built, tested |
| Academic integrity and abuse rules | Built; tried on Gemma (below) |
| Student data read with the student's own access only | In place |
| Uploaded text treated as untrusted (prompt injection) | In place, tested |
| No University content retrieval | In place; a test blocks it |
| Prompts kept out of logs | In place |
| Real provider limit test | To do at switch-on |

## Switching on (after approval)

0. In Syllabus Sync, publish the legal pages: set `status: 'published'` in `lib/legal/privacy-policy.ts` and `terms.ts`, update the live-AI row in privacy section 11, and deploy.

1. In `wrangler.jsonc`: `SYLLA_AI_PROVIDER` to `"workers-ai"` (the cap of 50 is already set). Check the price in `lib/sylla/neuron-budget.ts` still matches Cloudflare's pricing page.
2. `scripts/deploy-production.sh --deploy`.
3. Open the switch in the Supabase SQL editor: `update app_config set value = 'true' where key = 'sylla_live_ai';`
4. Test: a student who agreed gets a real answer; one who didn't, and a visitor, get preview replies; the 21st message in a day is refused.
5. Check Cloudflare's Workers AI usage page after an hour and after a day.

**Emergency stop:** `update app_config set value = 'false' where key = 'sylla_live_ai';`

The University review environment has its own settings and isn't affected.
