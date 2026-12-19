#!/usr/bin/env node
/**
 * slow-cpu-rerun.mjs — after a CI run fails, rerun its failed jobs once when every failed play-test shard ran on the
 * one runner CPU that cannot hold the e2e budgets (DECISIONS: the 9V45 rerun).
 *
 * WHY. GitHub's ubuntu-24.04 label hands out several CPUs. Over four runs of #149 with no game code between them,
 * shards on an AMD EPYC 9V45 failed or were lost 7 times in 8 and shards on every other CPU once in 36
 * (REVIEW:ci:shard-headroom); a whole landing waited on the draw. Each e2e shard prints its CPU (`[runner] N cores ·
 * MODEL · ...`, ci.yml), and this reads it.
 *
 * THE RULE (`verdict`): rerun only when
 *   - the run is the first attempt (a rerun is never rerun: a second failure stands),
 *   - its commit is still its branch's head (a run a newer push cancelled is never rerun),
 *   - at least one job failed, and every failed or cancelled job is either an e2e shard whose log names the slow CPU,
 *     or a job that only judges the shards (`ci ok`, the merged runtime reach), which GitHub reruns with them.
 * Any failure on another CPU, a failed unit or build job, or a shard with no runner line keeps the run red.
 * GitHub picks the rerun's machines; it may draw a 9V45 again, and that second result is final.
 * Every verdict prints each failed job, its CPU and its failed tests, so a regression that only shows on that CPU can
 * be read from the first attempt's log.
 *
 *   node scripts/ci/slow-cpu-rerun.mjs   env GH_TOKEN, REPO (owner/name), RUN_ID; --apply asks GitHub for the rerun.
 *   exit 0 = verdict printed (rerun asked or not) · 3 = COULD NOT CHECK (missing env or an API read failed).
 */
import { appendFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

/** The CPU model whose shards are rerun, as /proc/cpuinfo names it. */
export const SLOW_CPU = 'AMD EPYC 9V45';
/** Jobs that only judge the shards: they fail when a shard fails, and GitHub reruns them with the failed jobs. */
export const JUDGES = ['ci ok', 'runtime reach (merged)'];
const E2E = /^e2e \(playwright\) \d+\/\d+$/;

/** PURE. The CPU model a shard's log names on its runner line, or null. */
export function cpuOf(log) {
  const m = /\[runner\] \d+ cores · ([^·\n]+?) ·/.exec(String(log));
  return m ? m[1].trim() : null;
}

/** PURE. The titles of the tests a shard's log marks failed (Playwright's list reporter, one ✘ line per try). */
export function failedTests(log) {
  const seen = new Set();
  for (const line of String(log).split('\n')) {
    const m = /✘\s+\d+\s+(.+?)(?: \(retry #\d+\))?(?: \([\d.]+m?s?\))?\s*$/.exec(line);
    if (m) seen.add(m[1].slice(0, 160));
  }
  return [...seen];
}

/**
 * PURE. Whether to rerun. `jobs` is [{ name, conclusion, cpu }]; `cpu` is read only for failed e2e shards;
 * `superseded` is true when the run's commit is no longer its branch's head.
 * Returns { rerun, why, failed } where failed lists the jobs that did not pass.
 */
export function verdict({ attempt, jobs, superseded = false }) {
  const failed = (jobs || []).filter((j) => j.conclusion === 'failure' || j.conclusion === 'cancelled' || j.conclusion === 'timed_out');
  if (attempt !== 1) return { rerun: false, why: `attempt ${attempt}: a rerun's result is final`, failed };
  if (superseded) return { rerun: false, why: 'a newer commit is on the branch: this run is superseded', failed };
  if (failed.length === 0) return { rerun: false, why: 'no job failed', failed };
  const shards = failed.filter((j) => E2E.test(j.name));
  if (shards.length === 0) return { rerun: false, why: 'no play-test shard failed', failed };
  const other = failed.filter((j) => !E2E.test(j.name) && !JUDGES.includes(j.name));
  if (other.length) return { rerun: false, why: `a job other than the shards failed: ${other.map((j) => j.name).join(', ')}`, failed };
  const elsewhere = shards.filter((j) => !(j.cpu || '').includes(SLOW_CPU));
  if (elsewhere.length) {
    return { rerun: false, why: `a shard failed off the ${SLOW_CPU}: ${elsewhere.map((j) => `${j.name} on ${j.cpu || 'an unnamed CPU'}`).join(', ')}`, failed };
  }
  return { rerun: true, why: `every failed shard ran on the ${SLOW_CPU}: ${shards.map((j) => j.name).join(', ')}`, failed };
}

function gh(args) {
  const r = spawnSync('gh', ['api', ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`gh api ${args.join(' ')}: ${(r.stderr || '').trim().slice(0, 300)}`);
  return r.stdout;
}

/** A job's log. A shard's log holds Playwright's colour codes, which the runner's gh refuses to print without
 *  --allow-escape-sequences (it answered "COULD NOT CHECK" on #152's 13ad9c2b); a gh too old to know the flag reads
 *  the log without it. */
function jobLog(repo, id) {
  const path = `repos/${repo}/actions/jobs/${id}/logs`;
  try {
    return gh(['--allow-escape-sequences', path]);
  } catch (e) {
    if (!/unknown flag/i.test(e.message)) throw e;
    return gh([path]);
  }
}

function main(argv) {
  const { REPO, RUN_ID } = process.env;
  if (!REPO || !RUN_ID || !process.env.GH_TOKEN) {
    console.log('slow-cpu-rerun: COULD NOT CHECK — REPO, RUN_ID and GH_TOKEN are all needed');
    return 3;
  }
  let attempt, jobs, superseded;
  try {
    const run = JSON.parse(gh([`repos/${REPO}/actions/runs/${RUN_ID}`]));
    attempt = Number(run.run_attempt);
    const head = JSON.parse(gh([`repos/${REPO}/branches/${encodeURIComponent(run.head_branch)}`])).commit?.sha;
    superseded = head !== run.head_sha;
    const listed = [];
    for (let page = 1; page <= 3; page++) {
      const got = JSON.parse(gh([`repos/${REPO}/actions/runs/${RUN_ID}/jobs?per_page=100&page=${page}`])).jobs || [];
      listed.push(...got);
      if (got.length < 100) break;
    }
    jobs = listed.map((j) => ({ id: j.id, name: j.name, conclusion: j.conclusion }));
    for (const j of jobs) {
      if (!E2E.test(j.name) || (j.conclusion !== 'failure' && j.conclusion !== 'cancelled' && j.conclusion !== 'timed_out')) continue;
      const log = jobLog(REPO, j.id);
      j.cpu = cpuOf(log);
      j.tests = failedTests(log);
    }
  } catch (e) {
    console.log(`slow-cpu-rerun: COULD NOT CHECK — ${e.message}`);
    return 3;
  }
  const v = verdict({ attempt, jobs, superseded });
  const lines = [`slow-cpu-rerun: run ${RUN_ID} attempt ${attempt}, ${jobs.length} jobs read: ${v.rerun ? 'RERUN' : 'no rerun'} (${v.why})`];
  for (const j of v.failed) {
    lines.push(`  ${j.name}: ${j.conclusion}${j.cpu !== undefined ? ` on ${j.cpu || 'an unnamed CPU'}` : ''}`);
    for (const t of j.tests || []) lines.push(`    failed: ${t}`);
  }
  console.log(lines.join('\n'));
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\`\`\`\n${lines.join('\n')}\n\`\`\`\n`);
  if (v.rerun && argv.includes('--apply')) {
    try {
      gh(['-X', 'POST', `repos/${REPO}/actions/runs/${RUN_ID}/rerun-failed-jobs`]);
      console.log('slow-cpu-rerun: asked GitHub to rerun the failed jobs');
    } catch (e) {
      console.log(`slow-cpu-rerun: the rerun request failed — ${e.message}`);
      return 1;
    }
  }
  return 0;
}

if (import.meta.main) process.exit(main(process.argv.slice(2)));
