# Switching live AI on: what must be true first

**Status (8 December 2026): live AI is OFF.** Sylla sends preview replies, and nothing is sent to Google. Production has `SYLLA_AI_PROVIDER: "mock"`, and the code treats anything except an explicit `"gemini"` plus a key as off.

Every item in sections 1 to 4 must be done before section 5. The background is in `ai-compliance.md` (provider terms) and `quota-and-cost-control.md` (limits). This is not legal advice.

## 1. Provider (founder)

- [ ] **Paid Gemini project.** Confirm the key's Google Cloud project has billing on. On the unpaid tier Google may use prompts to improve its products and people may read them, so it must never see students' data.
- [ ] **New key**, restricted to the Generative Language API. Delete the old one; never reuse it.
- [ ] **Google-side limits:** a billing budget with alerts, and a daily request quota on the API. Alerts don't stop spending; the quota does.
- [ ] **Re-read the terms** on the day. `ai-compliance.md` records them as checked on 3 December 2026.

## 2. Age (founder decision, then code)

The Gemini API terms require users to be 18 or older and exclude services likely to be used by under-18s. Some first-year students are 17. Choose one:

| Option | What it takes |
| --- | --- |
| **A. 18+ confirmation** (recommended) | Signed-in students confirm they're 18 or older before live AI; everyone else keeps preview replies. Check that the terms accept a self-declaration. |
| **B. Another provider** | One whose terms allow 16 and 17-year-olds. Needs its own terms and privacy review. |
| **C. Stay in preview** | Nothing. |

- [ ] Option chosen.
- [ ] **Not built yet:** the 18+ confirmation, stored on the account and checked **on the server** in `app/api/sylla/chat/route.ts`.
- [ ] **Not built yet:** live AI for signed-in accounts only. Today an anonymous visitor may send three messages, and with live AI on those would reach Gemini from someone whose age is unknown.

## 3. Privacy (founder)

- [ ] Publish the privacy policy and terms (still drafts: `Syllabus-Sync/docs/legal/REVIEW_NOTES.md`). They must name Google, say what is sent (messages, units, deadlines, to-dos, text of attached files), and state the paid-tier handling.
- [ ] Confirm the 18+ wording matches the option chosen above.
- [ ] Tell students in the chat, before their first live message, that it goes to Google.
- [ ] **University content:** no Unit Guide or Handbook retrieval without written permission (`rag-roadmap.md`).

## 4. Security

| Control | State |
| --- | --- |
| Off unless explicitly switched on | In place |
| Limits per student and per visitor, enforced in Postgres | In place |
| 500 requests a day across everyone; refuses if it can't count | In place |
| Refuses to run if the database key is missing | In place |
| Student data read with the student's own access only | In place |
| Uploaded text treated as untrusted (prompt injection) | In place, tested |
| AI key only in the Worker's secret store | In place; builds are checked |
| Error monitoring | **To do:** create the Sentry project (`monitoring.md`) |
| Live limit test with the new key | **To do** at switch-on |

## 5. Switching on

1. Set the new key: `scripts/rotate-production-secrets.sh gemini` in Syllabus Sync.
2. Lower `SYLLA_GLOBAL_DAILY_REQUEST_CAP` to 50 for the first week.
3. Set `SYLLA_AI_PROVIDER` to `"gemini"` in `wrangler.jsonc` (production only), then run `scripts/deploy-production.sh --deploy`.
4. Test: a confirmed account gets a real answer; an unconfirmed account and a visitor get preview replies; the 21st message in a day is refused; another student's data never appears.
5. Check Google's usage page after an hour and after a day.

**To switch off:** set `SYLLA_AI_PROVIDER` back to `"mock"` and deploy. If it's urgent, delete the Worker's `GOOGLE_GENERATIVE_AI_API_KEY` secret, which stops live AI without a deploy.

The University review environment has its own settings and isn't affected.
