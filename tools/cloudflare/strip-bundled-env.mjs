/**
 * Removes confidential values from OpenNext's bundled env file.
 *
 * `@opennextjs/cloudflare` copies every value in .env, .env.local,
 * .env.production(.local) into `.open-next/cloudflare/next-env.mjs`, which is
 * bundled into the Worker SCRIPT. Server secrets placed in those files would
 * then ship inside the uploaded code instead of the Worker's secret store.
 *
 * At runtime OpenNext copies the Worker's own bindings into process.env first
 * and only fills keys that are still missing from this file (`??=` in
 * .open-next/cloudflare/init.js), so server values must come from
 * `wrangler secret put` / wrangler vars. This step keeps only NEXT_PUBLIC_*
 * keys (public by definition; Next.js already inlines them into the browser
 * bundle) and drops everything else.
 *
 * Runs automatically at the end of `npm run cf:build` (tools/cloudflare/build.mjs).
 * Prints key NAMES only, never values. Identical copy in Sylla.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const PUBLIC_PREFIX = 'NEXT_PUBLIC_';

/**
 * Rewrites the file in place; returns the sorted list of removed key names.
 * OpenNext writes one `export const <mode> = {<JSON>};` line per mode. Any
 * other shape throws (fail closed) rather than being passed through.
 */
export async function stripBundledEnv(file) {
  if (!existsSync(file)) return [];
  const source = readFileSync(file, 'utf8');
  const removed = new Set();
  const lines = [];
  for (const raw of source.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('//')) continue;
    const m = line.match(/^export const ([A-Za-z_$][\w$]*) = (\{.*\});?$/);
    if (!m) throw new Error(`Unexpected line in ${file}; refusing to pass it through.`);
    const values = JSON.parse(m[2]);
    const kept = {};
    for (const [key, value] of Object.entries(values)) {
      if (key.startsWith(PUBLIC_PREFIX)) kept[key] = value;
      else removed.add(key);
    }
    lines.push(`export const ${m[1]} = ${JSON.stringify(kept)};`);
  }
  writeFileSync(
    file,
    `// Sanitised by tools/cloudflare/strip-bundled-env.mjs: NEXT_PUBLIC_* only.\n${lines.join('\n')}\n`,
  );
  return [...removed].sort();
}

/** Throws if any non-public key remains (used by deploy checks and tests). */
export function assertNoConfidentialKeys(file) {
  if (!existsSync(file)) return;
  const text = readFileSync(file, 'utf8');
  const keys = [...text.matchAll(/"([A-Z0-9_]+)":/g)].map((m) => m[1]);
  const bad = [...new Set(keys.filter((k) => !k.startsWith(PUBLIC_PREFIX)))];
  if (bad.length) throw new Error(`next-env.mjs still contains non-public keys: ${bad.join(', ')}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const file = process.argv[2] ?? '.open-next/cloudflare/next-env.mjs';
  const removed = await stripBundledEnv(file);
  console.log(
    removed.length
      ? `[cf:build] removed from the bundled env (use Worker secrets instead): ${removed.join(', ')}`
      : '[cf:build] bundled env holds NEXT_PUBLIC_* values only',
  );
  assertNoConfidentialKeys(file);
}
