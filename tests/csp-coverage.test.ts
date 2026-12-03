import { describe, expect, it } from 'vitest';
import { STATIC_PATHS } from '../next.config';
import { config as proxyConfig } from '../proxy';

// Both sources are path-to-regexp patterns of the form "/(<regex>)".
const toRegExp = (source: string) => new RegExp(`^${source}$`);
const staticRule = toRegExp(STATIC_PATHS);
const proxyRule = toRegExp(proxyConfig.matcher[0]);
const apiRule = /^\/api\/.*$/;

const paths = [
  '/', '/chat', '/chat/abc', '/embed', '/settings', '/tools/explain',
  '/logo.svg', '/icons/app.png', '/manifest.json', '/robots.txt', '/favicon.ico',
  '/_next/static/chunks/main.js', '/_next/image', '/api/sylla/status', '/api/sylla/chat',
];

describe('every response gets exactly one CSP source', () => {
  it.each(paths)('%s', (path) => {
    const sources = [proxyRule.test(path), staticRule.test(path), apiRule.test(path)].filter(Boolean);
    expect(sources).toHaveLength(1);
  });

  it('static files are covered by the static rule, pages by the proxy', () => {
    expect(staticRule.test('/logo.svg')).toBe(true);
    expect(proxyRule.test('/logo.svg')).toBe(false);
    expect(proxyRule.test('/chat')).toBe(true);
    expect(staticRule.test('/chat')).toBe(false);
  });

  it('the proxy and static rules are exact complements (randomised paths)', () => {
    const pieces = ['_next', '_next/', 'api', 'api/', 'favicon.ico', 'faviconXico', 'favicon.ico/x',
      'a', 'b.c', '.svg', '.json', '.ico', '.txt', '.png', '.js', 'x.svgz', '/', '//', '..', '-', 'embed'];
    let seed = 20261203;
    const rand = (n: number) => { seed = (seed * 1103515245 + 12345) % 2 ** 31; return seed % n; };
    for (let i = 0; i < 5000; i++) {
      let path = '/';
      const parts = 1 + rand(4);
      for (let j = 0; j < parts; j++) path += pieces[rand(pieces.length)];
      const sources = [proxyRule.test(path), staticRule.test(path), apiRule.test(path)].filter(Boolean);
      expect(sources, path).toHaveLength(1);
    }
  });

  it('closes the favicon prefix gap', () => {
    for (const path of ['/faviconXico', '/faviconXico/page', '/favicon.ico/page', '/favicon.icon']) {
      expect(proxyRule.test(path), path).toBe(true);
      expect(staticRule.test(path), path).toBe(false);
    }
  });
});
