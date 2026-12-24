#!/usr/bin/env node
/**
 * KNOWN FAULTS IN THE LIBRARIES. Asks npm's registry whether anything in package-lock.json has a security fault that was made public.
 * `npm run orient` says it at the start of every session. ci.yml asks only when a change touches the lockfile, and stops it for a
 * serious one that main does not have: any other would hold up landings for something none of them did, the one that mends half of it too.
 *
 *   node scripts/ci/known-faults.mjs [ref]     exit 1 when a high or critical one is known (that the lockfile of `ref` does not have),
 *                                              0 when none is or the registry gave no answer
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const APP = resolve(import.meta.dirname, '../..');
const SERIOUS = ['critical', 'high'];

/** PURE. npm audit's answer in words: the serious ones by name, the rest as a number. */
export function said(audit) {
  const n = audit?.metadata?.vulnerabilities;
  if (!n) return { serious: [], text: `not asked: ${audit?.message ?? audit?.error?.summary ?? 'npm gave no answer'}` };
  const serious = Object.values(audit.vulnerabilities ?? {}).filter((v) => SERIOUS.includes(v.severity))
    .map((v) => `${v.name} (${v.severity})${v.fixAvailable ? '' : ', no fix yet'}`);
  const text = serious.length ? `SERIOUS FAULTS KNOWN: ${serious.join('; ')}. npm audit fix, then land it first` : `no serious fault known${n.total ? `, ${n.total} small` : ''}`;
  return { serious, text };
}

/** PURE. The serious ones of `now` that `was` lacks, by the library's name. None when nobody said what `was` has. */
export const brought = (now, was) => (was.text.startsWith('not asked') ? [] : now.serious.filter((s) => !was.serious.some((w) => w.split(' ')[0] === s.split(' ')[0])));

export function ask(cwd = APP) {
  const { stdout } = spawnSync('npm', ['audit', '--json'], { cwd, encoding: 'utf8', timeout: 20_000, maxBuffer: 1 << 26 });
  try { return said(JSON.parse(stdout)); } catch { return said(null); }
}

if (import.meta.main) {
  const now = ask(), ref = process.argv[2];
  console.log(`libraries: ${now.text}`);
  if (!ref || !now.serious.length) process.exit(now.serious.length ? 1 : 0);
  const dir = mkdtempSync(join(tmpdir(), 'faults-'));
  try {
    for (const f of ['package.json', 'package-lock.json']) writeFileSync(join(dir, f), execFileSync('git', ['show', `${ref}:./${f}`], { cwd: APP, maxBuffer: 1 << 26 }));
    const was = ask(dir), here = brought(now, was);
    console.log(here.length ? `this change brings in ${here.join('; ')}` : `none of it is this change's: ${ref} says ${was.text}`);
    process.exitCode = here.length ? 1 : 0;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
