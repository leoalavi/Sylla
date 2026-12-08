# Switching live AI on: what must be true first

**Status (8 December 2026): live AI is OFF.** The safeguards are built and tested. What remains is a provider decision, the published privacy policy, and approval. This is not legal advice.

## Recommended provider: Cloudflare Workers AI

| | Cloudflare Workers AI (recommended) | Gemini API |
| --- | --- | --- |
| Cost | Free allowance: 10,000 units ("neurons") a day, enough for at least 100 of the longest Sylla replies. On the Workers **Free** plan it then stops; on Workers **Paid** it bills US$0.011 per 1,000 | Needs a billed Google Cloud project |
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

## Three locks (all must be open)

1. **Deployment:** `SYLLA_AI_PROVIDER` in `wrangler.jsonc` is `"workers-ai"` or `"gemini"`. Now `"mock"`.
2. **Database switch:** `app_config.sylla_live_ai` is `true`. Now `false`. This is the kill switch: it works on the next message, without a deploy.
3. **The student:** signed in, confirmed 18+, and accepted the current notice. Stored in `sylla_ai_consents` and checked on the server for every message.

Anyone else gets labelled preview replies, and nothing they type reaches an AI provider. If any lock can't be read, it counts as closed (`lib/sylla/live-access.ts`).

## Before switching on

- [ ] 👤 Choose the provider. If Cloudflare: check the account's plan. Workers **Free** stops at the allowance and can't bill; on **Paid**, the daily cap is the only cost limit.
- [ ] 👤 Publish the privacy policy and terms naming that provider. They currently name Google (`Syllabus-Sync/docs/legal/REVIEW_NOTES.md`).
- [ ] 👤 Approve switching on.
- [ ] Error monitoring on (`monitoring.md`).

| Safeguard | State |
| --- | --- |
| 18+ confirmation, consent notice, and withdrawal in Settings | Built, tested |
| Signed-in accounts only | Built, tested |
| Kill switch without a deploy | Built, tested |
| Limits per student (5 a minute, 20 a day) and 500 a day overall, enforced in the database | In place |
| Student data read with the student's own access only | In place |
| Uploaded text treated as untrusted (prompt injection) | In place, tested |
| No University content retrieval | In place; a test blocks it |
| Prompts kept out of logs | In place |
| Real provider limit test | To do at switch-on |

## Switching on (after approval)

1. In `wrangler.jsonc`: `SYLLA_AI_PROVIDER` to `"workers-ai"` and `SYLLA_GLOBAL_DAILY_REQUEST_CAP` to `"50"`.
2. `scripts/deploy-production.sh --deploy`.
3. Open the switch in the Supabase SQL editor: `update app_config set value = 'true' where key = 'sylla_live_ai';`
4. Test: a student who agreed gets a real answer; one who didn't, and a visitor, get preview replies; the 21st message in a day is refused.
5. Check Cloudflare's Workers AI usage page after an hour and after a day.

**Emergency stop:** `update app_config set value = 'false' where key = 'sylla_live_ai';`

The University review environment has its own settings and isn't affected.
