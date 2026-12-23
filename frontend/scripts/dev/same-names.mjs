#!/usr/bin/env node
/**
 * Two files whose names differ only by capitals or by extension are one file on a Mac: `./Ring.tsx` once it is moved, asked
 * for as `./Ring.jsx`, is answered there by `ring.ts`. On 23 Dec 2026 that left eight landings untested,
 * because only the full suite builds on a Mac. Part of `npm run lint`.
 */
import { execFileSync } from 'node:child_process';

/** PURE. The pairs among these paths that one name could mean: [[a, b]]. */
export function sameNames(files) {
  const seen = new Map();
  const pairs = [];
  for (const f of files) {
    const key = f.toLowerCase().replace(/\.(m?[jt]s|[jt]sx)$/, '');
    if (seen.has(key)) pairs.push([seen.get(key), f]); else seen.set(key, f);
  }
  return pairs;
}

if (import.meta.main) {
  // What git would commit: a file just moved is in its new place, and one that is gone is not listed.
  const list = (...args) => execFileSync('git', ['ls-files', '-z', ...args], { encoding: 'utf8', maxBuffer: 1 << 26 }).split('\0').filter(Boolean);
  const gone = new Set(list('--deleted'));
  const pairs = sameNames([...new Set(list('--cached', '--others', '--exclude-standard'))].filter((f) => !gone.has(f)));
  for (const [a, b] of pairs) console.error(`${a} and ${b} are one name on a Mac: rename one (the file that draws x.ts is XView.tsx), or delete the one nobody needs`);
  if (pairs.length) process.exit(1);
}
