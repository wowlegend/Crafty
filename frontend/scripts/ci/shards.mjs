#!/usr/bin/env node
/**
 * The spec files one machine of the full suite plays: `node scripts/ci/shards.mjs <i> <n>` prints them. They are dealt by
 * how long each took in the last full suite, longest first onto the least loaded machine, so the machines end together.
 * Playwright's own --shard deals by count, and one machine played for sixteen minutes beside one that took nine.
 */
import { readdirSync } from 'node:fs';
import { REPO, api, fullReports } from './_gh.mjs';

/** PURE. Deal files over n machines. `took` maps a file to its seconds; an unknown one counts as an average one. */
export function deal(files, took, n) {
  const known = files.map((f) => took.get(f)).filter(Boolean);
  const mean = known.length ? known.reduce((a, b) => a + b, 0) / known.length : 1;
  const hands = Array.from({ length: n }, () => ({ sum: 0, files: [] }));
  for (const f of [...files].sort((a, b) => (took.get(b) || mean) - (took.get(a) || mean) || a.localeCompare(b))) {
    const least = hands.reduce((a, b) => (b.sum < a.sum ? b : a));
    least.sum += took.get(f) || mean;
    least.files.push(f);
  }
  return hands.map((h) => h.files);
}

/** PURE. The seconds each spec file took, its retries with them: one that is broken on main costs the same again next time. */
export function seconds(reports) {
  const took = new Map();
  const walk = (suite, file) => {
    for (const s of suite.suites || []) walk(s, s.file || file);
    for (const spec of suite.specs || []) for (const t of spec.tests || []) took.set(spec.file || file, (took.get(spec.file || file) || 0) + (t.results || []).reduce((ms, r) => ms + (r.duration || 0), 0) / 1000);
  };
  for (const r of reports) for (const s of r.suites || []) walk(s, s.file);
  return took;
}

if (import.meta.main) {
  const [i, n] = process.argv.slice(2).map(Number);
  const files = readdirSync('tests/e2e').filter((f) => f.endsWith('.spec.js'));
  let took = new Map();
  for (let left = 3; left; ) try {
    // Every machine must read the same run, the newest that ended before this one began: one that cannot is no machine,
    // since a different deal would leave a spec unplayed.
    const last = api(`repos/${REPO}/actions/workflows/full.yml/runs?branch=main&status=completed&per_page=20`).workflow_runs.find((r) => ['success', 'failure'].includes(r.conclusion) && r.id < Number(process.env.GITHUB_RUN_ID || Infinity));
    if (last) took = seconds(fullReports(last.id));
    break;
  } catch (e) {
    if (!--left) throw e;
  }
  const mine = deal(files, took, n)[i - 1];
  console.error(`machine ${i} of ${n}: ${mine.length} files, about ${Math.round(mine.reduce((a, f) => a + (took.get(f) || 0), 0) / 60)} min of play`);
  console.log(mine.map((f) => `tests/e2e/${f}`).join(' '));
}
