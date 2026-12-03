/**
 * The private University review Worker (wrangler.jsonc env.review) must stay
 * isolated, locked behind Access, mock-by-default and capped, and must not
 * change production.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

function parseJsonc(text: string) {
  let out = '';
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      out += ch;
      if (ch === '\\') out += text[++i] ?? '';
      else if (ch === '"') inString = false;
    } else if (ch === '"') {
      inString = true;
      out += ch;
    } else if (ch === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') i++;
      out += '\n';
    } else {
      out += ch;
    }
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, '$1'));
}

const config = parseJsonc(readFileSync('wrangler.jsonc', 'utf8'));
const review = config.env.review;

describe('wrangler env.review', () => {
  it('is a separate Worker reachable only through its custom domain', () => {
    expect(review.name).toBe('sylla-review');
    expect(review.workers_dev).toBe(false);
    expect(review.preview_urls).toBe(false);
    expect(review.routes).toEqual([{ pattern: 'sylla-review.syllabus-sync.app', custom_domain: true }]);
    expect(review.services[0].service).toBe('sylla-review');
  });

  it('checks Cloudflare Access on every request, static assets included', () => {
    expect(review.main).toBe('cloudflare/review-worker.js');
    expect(review.assets.run_worker_first).toBe(true);
    expect(review.assets.html_handling).toBe('none');
    expect(review.assets.not_found_handling).toBe('none');
    expect(review.vars.ACCESS_REQUIRED).toBe('true');
  });

  it('starts in mock mode with a global daily cap', () => {
    expect(review.vars.SYLLA_AI_PROVIDER).toBe('mock');
    expect(Number(review.vars.SYLLA_GLOBAL_DAILY_REQUEST_CAP)).toBeGreaterThan(0);
    expect(Number(review.vars.SYLLA_GLOBAL_DAILY_REQUEST_CAP)).toBeLessThanOrEqual(200);
  });

  it('can only be framed by, and links to, the review hosts', () => {
    expect(review.vars.SYLLA_FRAME_ANCESTORS).toBe('https://review.syllabus-sync.app');
    for (const key of ['NEXT_PUBLIC_SYLLABUS_SYNC_URL', 'NEXT_PUBLIC_SYLLA_URL', 'NEXT_PUBLIC_CAMPUS_NAV_WEB_URL']) {
      expect(new URL(review.vars[key]).hostname, key).toMatch(/^(review|sylla-review|navigation-review)\.syllabus-sync\.app$/);
    }
    expect(review.vars.NEXT_PUBLIC_REVIEW_ENVIRONMENT).toBe('true');
  });

  it('holds no keys or secrets in the committed config', () => {
    for (const key of ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'GOOGLE_GENERATIVE_AI_API_KEY', 'SYLLA_IP_HASH_SALT']) {
      expect(Object.keys(review.vars)).not.toContain(key);
    }
  });
});

describe('production Worker config', () => {
  it('is unchanged by the review environment', () => {
    expect(config.name).toBe('sylla-production');
    expect(config.main).toBe('.open-next/worker.js');
    expect(config.vars.NEXT_PUBLIC_SYLLA_URL).toBe('https://sylla.syllabus-sync.app');
    for (const key of ['ACCESS_REQUIRED', 'NEXT_PUBLIC_REVIEW_ENVIRONMENT']) {
      expect(config.vars[key], key).toBeUndefined();
    }
  });

  it('sets the AI provider and a global daily cap explicitly (fail-safe)', () => {
    // Unset, Gemini would run whenever a key exists, with no global ceiling.
    expect(['mock', 'gemini']).toContain(config.vars.SYLLA_AI_PROVIDER);
    const cap = Number(config.vars.SYLLA_GLOBAL_DAILY_REQUEST_CAP);
    expect(Number.isInteger(cap) && cap > 0).toBe(true);
  });
});
