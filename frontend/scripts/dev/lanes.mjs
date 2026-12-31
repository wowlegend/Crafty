#!/usr/bin/env node
/**
 * A MAC IS ASKED FOR IN A LANE. The account has five Macs at a time for everything. What only one branch wants to know waits in a lane, one
 * Mac each: `mac-measure` and `mac-split` (they time something: a workflow with many jobs uses both), `mac-pictures`, `mac-other`. So the
 * fifth is always there for the full suite and the guard, which undoes a broken game. On 24 Dec 2026 two branches' own workflows had no lane: they took two thirds of all Mac minutes, and the guard
 * stood behind their eight jobs. The fifth times main's landings too (`mac-main`, speed.yml).
 *
 * In the two lanes that time something the newest ask of a branch takes the place of its older ones, and nobody holds the Mac for long: on 31 Dec
 * 2026 seven runs of one branch, six of them outdated, stood before everybody for three hours.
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

/** Minutes a job may hold a Mac that everybody's timings wait for. */
const LONGEST = 35;
/** PURE. What is wrong with a workflow that times something: its older runs stay in the line, or a job holds the Mac for too long. */
export function hoards(text) {
  const [top, jobs = ''] = text.split(/^jobs:.*$/m);
  const timing = jobs.split(/^(?= {2}[\w-]+:\s*(?:#.*)?$)/m).filter((job) => /^\s+(concurrency|group):.*\bmac-(measure|split)\b/m.test(job));
  if (!timing.length) return [];
  const gives = /^concurrency:[^]*?github\.(head_)?ref[^]*?^ {2}cancel-in-progress: (?!false)/m.test(top);
  return [
    ...(gives ? [] : ['the older runs of a branch stay in the line for the Mac when a newer one asks. Give the workflow, above `jobs:`,\n    concurrency: { group: "<its name>-${{ github.ref }}-${{ <this commit asks> && \'asked\' || github.run_id }}", cancel-in-progress: true } # as perf.yml, on lines of their own']),
    ...timing.filter((job) => !(Number(/^ {4}timeout-minutes: (\d+)/m.exec(job)?.[1] ?? 360) <= LONGEST))
      .map((job) => `the job \`${job.trim().split(':')[0]}\` may hold the Mac that everybody's timings wait for longer than ${LONGEST} minutes. Give it \`timeout-minutes\`, and split it by a matrix`),
  ];
}

if (import.meta.main) {
  const dir = join(import.meta.dirname, '../../../.github/workflows');
  const files = process.argv.slice(2).length ? process.argv.slice(2) : readdirSync(dir).filter((f) => /\.ya?ml$/.test(f)).map((f) => join(dir, f));
  for (const file of files) {
    const name = file.split('/').pop();
    for (const wrong of hoards(readFileSync(file, 'utf8'))) {
      console.error(`${name}: ${wrong}`);
      process.exitCode = 1;
    }
    for (const job of laneless(name, readFileSync(file, 'utf8'))) {
      console.error(`${name}: the job \`${job}\` asks for a Mac outside the lanes, so the checks on main can stand behind it. Give it\n    concurrency: { group: mac-other, queue: max } # or mac-measure or mac-split when it times something, mac-pictures when it takes pictures`);
      process.exitCode = 1;
    }
  }
}
