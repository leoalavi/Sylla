# RAG roadmap (planning only)

Retrieval-augmented generation is **not** part of the initial release. This is
a plan. Nothing here is implemented.

> **Permission gate.** Ingesting, indexing, scraping or training on Macquarie
> University Unit Guides or any other University content requires the
> University's written permission. Until then, only material the student
> uploads themselves may be retrieved, and only for that student.

## Where Sylla is today

| Capability | Today |
|---|---|
| Model | Gemini (`GEMINI_MODEL`, default `gemini-3.5-flash-lite`) through the AI SDK |
| Context | The student's own Syllabus Sync units, upcoming deadlines and open to-dos, loaded under their own session (RLS), max 12/15/10 items |
| Documents | One PDF or text file per message, text extracted in memory (20 pages, 20,000 characters), sent once, **not stored** |
| History | Browser only, per account |
| University content | None stored or retrieved; no web access |
| Cost control | Postgres-enforced quotas (`sylla_ai_requests`), output-token caps, history caps (`lib/sylla/model-input.ts`) |

## Phase 1: the student's own documents (after the pilot)

1. **Storage.** Add a private Supabase Storage bucket `sylla-documents/<user_id>/…`, with RLS by `auth.uid()`. Retention is user-controlled: delete per document and on account deletion.
2. **Ingestion.**
   - Extend the existing validated extraction (`lib/sylla/files/validate-pdf.ts`).
   - Store extracted text, not the original file, unless the student opts in.
   - Per-user caps: number of documents and total characters.
3. **Chunking.** Split on headings or paragraphs into about 800–1,200 tokens with roughly 15% overlap. Keep the page number and heading for citation.
4. **Embeddings.**
   - pgvector on the existing Supabase project, in a table `sylla_chunks(user_id, document_id, page, heading, content, embedding vector(768))`.
   - RLS `user_id = auth.uid()`; an HNSW index.
   - Embedding model: Gemini `text-embedding-*` (same provider; no new processor in the privacy policy).
5. **Retrieval.**
   - Embed the question, then take the top-k (6–8) with a similarity threshold, run **as the student** (RLS).
   - Optionally re-rank, then pass to the model inside the existing `<untrusted_document>` wrapper.
6. **Citations.**
   - The model is told to cite as `[doc name, p. N]`.
   - The UI turns citations into links to the stored page.
   - If an answer has no supporting chunk, Sylla says so.
7. **Isolation tests.** Extend `tests/chat-route-security.test.ts` and the local RLS suite: student A can never retrieve B's chunks, including when B's id is supplied.

## Phase 2: public University content (only with written permission)

- Use only sources and terms the University approves: for example Unit Guide links as citations, or an approved feed or API rather than scraping.
- Keep a separate index (`source = 'university'`) with source URL, version or date, and a refresh process that honours removal requests.
- Show "From the official Unit Guide (date)" with a link. Never present it as official advice.

## Evaluation

- Build a fixed question set per unit type, with expected source passages: about 50 questions for the pilot.
- **Retrieval metrics:** recall@k and precision of cited chunks.
- **Answer metrics:**
  - groundedness: every claim is supported by a cited chunk, judged by a rubric plus an LLM judge with human spot checks;
  - refusal when unsupported.
- **Safety cases:**
  - injected instructions inside documents;
  - cross-user retrieval attempts;
  - requests for other students' data.
- Run on each prompt, model or chunking change, and block regressions.

## Cost and latency monitoring

- Extend `sylla_ai_requests` with `retrieval_ms`, `chunks_used`, `embedding_tokens`. Content is still never stored.
- Track a daily cost estimate per tier against the Gemini budget. Alert at 50%, 80% and 100%.
- Latency targets: p50 under 2.5 s to the first token with retrieval, p95 under 6 s.
- Keep per-user ingestion quotas in Postgres, like chat quotas.

## Decisions needed before Phase 1

1. Whether to store original files or only extracted text.
2. Retention period for uploaded documents.
3. Pricing and quota per student (embedding and storage cost).
4. Privacy policy update: document storage, a new retention row.
