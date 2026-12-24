#!/usr/bin/env node
/**
 * A MAC IS ASKED FOR IN A LANE. The account has five Macs at a time for everything. What only one branch wants to know waits in a lane, one
 * Mac each: `mac-measure` and `mac-split` (they time something: a workflow with many jobs uses both), `mac-pictures`, `mac-other`. So the
 * fifth is always there for the full suite and the guard, which undoes a broken game. On 24 Dec 2026 two branches' own workflows had no lane: they took two thirds of all Mac minutes, and the guard
 * stood behind their eight jobs.
 *
 *   node scripts/dev/lanes.mjs [files]   says which job has none, and ends 1; without files it reads every workflow (npm run lint)
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** They look after the main game, or need two Macs at once. */
const FREE = ['full.yml', 'guard.yml', 'coop.yml'];

/** PURE. The jobs of a workflow that ask for a Mac and stand in no lane. */
export function laneless(name, text) {
  if (FREE.includes(name)) return [];
  const [, jobs = ''] = text.split(/^jobs:.*$/m);
  return jobs.split(/^(?= {2}[\w-]+:\s*(?:#.*)?$)/m)
    .filter((job) => /^\s+(runs-on:|.*matrix).*macos/m.test(job) && !/^\s+(concurrency|group):.*\bmac-/m.test(job))
    .map((job) => job.trim().split(':')[0]);
}

if (import.meta.main) {
  const dir = join(import.meta.dirname, '../../../.github/workflows');
  const files = process.argv.slice(2).length ? process.argv.slice(2) : readdirSync(dir).filter((f) => /\.ya?ml$/.test(f)).map((f) => join(dir, f));
  for (const file of files) {
    const name = file.split('/').pop();
    for (const job of laneless(name, readFileSync(file, 'utf8'))) {
      console.error(`${name}: the job \`${job}\` asks for a Mac outside the lanes, so the checks on main can stand behind it. Give it\n    concurrency: { group: mac-other, queue: max } # or mac-measure or mac-split when it times something, mac-pictures when it takes pictures`);
      process.exitCode = 1;
    }
  }
}
