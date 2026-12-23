// fetch.mjs <out>: downloads order.json's `fetch` list, [{ url, to, sha256? }], and writes files.json with every file's hash. A hash
// given is held; one not given is printed, to be written into the order before a file is used. Files are data here: nothing runs.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';

const out = process.argv[2];
const { fetch: list } = JSON.parse(readFileSync(new URL('./order.json', import.meta.url), 'utf8'));
const got = []; const failed = [];
let next = 0;
const one = async ({ url, to, sha256 }) => {
  if (!url.startsWith('https://') || normalize(to).startsWith('..') || to.startsWith('/')) throw new Error(`bad entry ${url} -> ${to}`);
  const r = await fetch(url, { headers: { 'user-agent': 'asset-lab' } });
  if (!r.ok) throw new Error(`${r.status} ${url}`); // a site's no is an answer: it is reported, not worked round
  const b = Buffer.from(await r.arrayBuffer());
  const hash = createHash('sha256').update(b).digest('hex');
  if (sha256 && sha256 !== hash) throw new Error(`${url} is ${hash}, not ${sha256}`);
  mkdirSync(dirname(join(out, to)), { recursive: true });
  writeFileSync(join(out, to), b);
  got.push({ url, to, sha256: hash, bytes: b.length });
};
await Promise.all(Array.from({ length: 4 }, async () => {
  while (next < list.length) { const e = list[next++]; try { await one(e); } catch (x) { failed.push(String(x.message)); } }
}));
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'files.json'), JSON.stringify({ files: got.sort((a, b) => a.to.localeCompare(b.to)), failed }, null, 1));
console.log(`${got.length} files, ${(got.reduce((n, f) => n + f.bytes, 0) / 1e6).toFixed(1)} MB; ${failed.length} failed`, failed.slice(0, 10));
if (!got.length) process.exit(1);
