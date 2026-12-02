/**
 * Keeps University-content retrieval (RAG) blocked.
 *
 * Fails if Sylla gains any way to scrape, index, embed or retrieve University
 * material: an enabled flag, an embedding/vector API, a scraping library, a
 * fetch to a University host, or a vector table in its migrations.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  UNIVERSITY_CONTENT_HOSTS,
  UNIVERSITY_CONTENT_RAG_ENABLED,
} from '@/lib/sylla/university-content-policy';
import { SYLLA_SYSTEM_PROMPT } from '@/lib/sylla/prompts';

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'node_modules' ? [] : sourceFiles(path);
    return /\.(ts|tsx|js|mjs)$/.test(name) ? [path] : [];
  });
}

const code = ['app', 'lib', 'components', 'tools'].flatMap(sourceFiles).map((path) => ({
  path,
  text: readFileSync(path, 'utf8'),
}));

describe('University content policy', () => {
  it('keeps University-content RAG disabled', () => {
    expect(UNIVERSITY_CONTENT_RAG_ENABLED).toBe(false);
  });

  it('has no embedding, vector or retrieval APIs in the code', () => {
    const forbidden = [
      /\bembedMany\s*\(/,
      /\bembed\s*\(\s*\{/,
      /textEmbedding(Model)?\s*\(/,
      /\.rpc\(\s*['"]match_/,
      /\bpgvector\b/,
      /vector\s*\(\s*\d+\s*\)/,
    ];
    for (const { path, text } of code) {
      for (const pattern of forbidden) expect(pattern.test(text), `${path}: ${pattern}`).toBe(false);
    }
  });

  it('never fetches from a University host', () => {
    for (const { path, text } of code) {
      for (const host of UNIVERSITY_CONTENT_HOSTS) {
        const fetchesHost = new RegExp(`fetch\\([^)]*${host.replace(/\./g, '\\.')}`).test(text);
        expect(fetchesHost, `${path} fetches ${host}`).toBe(false);
        expect(text.includes(`https://${host}`) || text.includes(`.${host}/`), `${path} references ${host}`).toBe(
          false,
        );
      }
    }
  });

  it('ships no scraping or crawling libraries', () => {
    // Runtime dependencies only: jsdom is the test environment (devDependency)
    // and never reaches the deployed Worker.
    const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
    const deps = Object.keys({ ...pkg.dependencies });
    for (const lib of ['cheerio', 'puppeteer', 'puppeteer-core', 'jsdom', 'crawlee', 'node-html-parser', 'firecrawl', '@mendable/firecrawl-js', 'playwright-core', 'langchain', '@langchain/core', 'llamaindex']) {
      expect(deps, lib).not.toContain(lib);
    }
  });

  it('stores no vectors in the database', () => {
    for (const file of readdirSync('supabase/migrations')) {
      const sql = readFileSync(join('supabase/migrations', file), 'utf8').toLowerCase();
      expect(sql.includes('create extension if not exists vector') || /\bvector\(\d+\)/.test(sql), file).toBe(false);
    }
  });

  it('tells the model it has no access to unit guides', () => {
    expect(SYLLA_SYSTEM_PROMPT).toMatch(/no access to official university systems/i);
    expect(SYLLA_SYSTEM_PROMPT).toMatch(/unit guides/i);
  });
});
