#!/usr/bin/env node
/**
 * KNOWN FAULTS IN THE LIBRARIES. Asks npm's registry whether anything in package-lock.json has a security fault that was made public.
 * `npm run orient` says it at the start of every session. ci.yml asks only when a change touches the lockfile, and stops it for a
 * serious one: a fault found out later would otherwise hold up every landing for something none of them did.
 *
 *   node scripts/ci/known-faults.mjs     exit 1 when a high or critical one is known, 0 when none is or the registry gave no answer
 */
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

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

export function ask() {
  const { stdout } = spawnSync('npm', ['audit', '--json'], { cwd: APP, encoding: 'utf8', timeout: 20_000, maxBuffer: 1 << 26 });
  try { return said(JSON.parse(stdout)); } catch { return said(null); }
}

if (import.meta.main) {
  const { serious, text } = ask();
  console.log(`libraries: ${text}`);
  process.exit(serious.length ? 1 : 0);
}
