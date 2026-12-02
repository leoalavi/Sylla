/**
 * Worker entrypoint for the private University review deployment
 * (`wrangler --env review`, Worker `sylla-review`). Production keeps using
 * .open-next/worker.js directly and is unaffected.
 *
 * Every request (pages, API and static assets, via run_worker_first) is
 * checked by the Cloudflare Access guard before anything else, and every
 * response carries X-Robots-Tag: noindex. See cloudflare/access-guard.js.
 */
import openNextWorker from '../.open-next/worker.js';
import { createReviewHandler } from './review-worker-handler.js';

export { DOQueueHandler, DOShardedTagCache, BucketCachePurge } from '../.open-next/worker.js';

const reviewWorker = {
  fetch: createReviewHandler(openNextWorker),
};

export default reviewWorker;
