/**
 * University content policy for Sylla.
 *
 * Sylla does NOT scrape, index, ingest, embed or retrieve Macquarie University
 * Unit Guides, Course Handbook content or any other University material. Its
 * only context is the signed-in student's own Syllabus Sync data (read under
 * their own session) and a file the student attaches to a single message,
 * which is not stored.
 *
 * Retrieval over University content stays disabled until the University gives
 * written permission (docs/rag-roadmap.md, Phase 2). This flag is a constant,
 * not an environment variable, so it cannot be switched on by configuration:
 * enabling it needs a reviewed code change, and
 * tests/university-content-policy.test.ts fails while any retrieval,
 * embedding, scraping or University-domain fetch exists alongside it.
 */
export const UNIVERSITY_CONTENT_RAG_ENABLED = false as const;

/** University hosts Sylla's server code must never fetch from. */
export const UNIVERSITY_CONTENT_HOSTS = [
  'mq.edu.au',
  'handbook.mq.edu.au',
  'unitguides.mq.edu.au',
  'coursehandbook.mq.edu.au',
  'ilearn.mq.edu.au',
] as const;

/** Plain-language statement used in the reviewer guide and in-app copy. */
export const UNIVERSITY_CONTENT_STATEMENT =
  'Sylla does not scrape, index or ingest University Unit Guides or Course Handbook content.';
