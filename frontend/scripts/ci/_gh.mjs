// What the landing scripts share: git, GitHub's REST API, and the verdict of ci.yml on a commit.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const REPO = process.env.GITHUB_REPOSITORY || 'wowlegend/Crafty';
export const sh = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'pipe'], ...opts }).trim();
export const git = (...args) => sh('git', args);
export const tryGit = (...args) => { try { return git(...args); } catch { return null; } };
/** A cloud machine clones the last fifty commits, and past them a branch and main look like two games that never met. When this
 *  clone is one of those, give it the whole of `refs`' history: without the old files, 11 MB and not 470. git brings such a file when it is asked for. */
export function wholeHistory(...refs) {
  if (git('rev-parse', '--is-shallow-repository') !== 'true') return;
  git('fetch', '--quiet', '--unshallow', '--filter=blob:none', 'origin', ...refs);
  tryGit('config', '--unset', 'remote.origin.partialclonefilter'); // what comes from now on comes whole
}
/** api('path', '-X', 'POST', ...): the parsed answer, or null for an empty one. A read is tried four times. */
export function api(path, ...more) {
  for (let left = more.includes('-X') ? 0 : 3; ; left--) {
    try {
      const t = sh('gh', ['api', ...more, path]);
      return t ? JSON.parse(t) : null;
    } catch (e) {
      if (left <= 0 || /HTTP 40[0-4]/.test(String(e.stderr))) throw e;
      execFileSync('sleep', [String(5 * (4 - left))]);
    }
  }
}
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Do what may be done twice, up to three times, while GitHub answers 5xx. */
function again(call) {
  for (let left = 2; ; left--) {
    try { return call(); } catch (e) {
      if (!left || !/HTTP 5\d\d/.test(String(e.stderr))) throw e;
      execFileSync('sleep', ['3']);
    }
  }
}

export function setStatus(sha, state, context, description) {
  const url = process.env.GITHUB_RUN_ID ? ['-f', `target_url=https://github.com/${REPO}/actions/runs/${process.env.GITHUB_RUN_ID}`] : [];
  again(() => api(`repos/${REPO}/statuses/${sha}`, '-X', 'POST', '-f', `state=${state}`, '-f', `context=${context}`, '-f', `description=${description.slice(0, 138)}`, ...url));
}

/** Whether a commit of main passed its checks. One that was pushed past the train has not, until the train has asked (train.mjs check). */
export const cleared = (sha) => api(`repos/${REPO}/commits/${sha}/status`).statuses.find((s) => s.context === 'ci ok')?.state === 'success';

// The runs that play: a PR's own push starts one that does not.
export const ciRuns = (sha) => api(`repos/${REPO}/actions/workflows/ci.yml/runs?head_sha=${sha}&event=workflow_dispatch&per_page=10`).workflow_runs;

/** The newest run's word on the sha: 'success', 'failure', or null while none has finished. A job that hits its time
 *  limit leaves the whole run `cancelled`, so that is a failure too. */
export function ciVerdict(sha) {
  const run = ciRuns(sha)[0];
  return run?.status === 'completed' ? (run.conclusion === 'success' ? 'success' : 'failure') : null;
}

// GitHub calls a job `cancelled` that reaches its `timeout-minutes` (its docs: "the maximum number of minutes to let a job run before GitHub automatically
// cancels it"), and with it the whole run, also beside a job that failed: runs 51478593130 and 50421133871 here. By 24 Dec 2026 no run of
// ours had ended `timed_out`. A run that a newer one replaced in the queue is `cancelled` as well, and that one has nothing to say.
/** PURE. Whether a run that ended was replaced before a time limit could have stopped it: the shortest of what runs on main is twelve minutes. */
export const replaced = (run) => run.conclusion === 'cancelled' && Date.parse(run.updated_at) - Date.parse(run.run_started_at) < 10 * 60_000;
export const jobs = (run) => api(`repos/${REPO}/actions/runs/${run.id}/jobs?per_page=50`).jobs;
/** What GitHub notes on a job that stopped: [{ title, message }]. */
export const notes = (job) => api(`repos/${REPO}/check-runs/${job.id}/annotations`).filter((a) => a.annotation_level === 'failure');
/** Whether its time limit stopped a job. A person or a newer run that did it is noted in other words. */
export const cut = (job, said) => job.conclusion === 'cancelled' && (said ?? notes(job)).some((a) => /exceeded the maximum execution time/.test(a.message));
/** Whether a time limit cut a run off. */
export const cutOff = (run) => run.conclusion === 'cancelled' && !replaced(run) && jobs(run).some((j) => cut(j));

const failedAt = (job) => job.steps?.find((s) => s.conclusion === 'failure')?.name || '';
/** PURE. Whether a job failed by what it checks. One stopped at its time limit drew a slow machine, and one that did not get past
 *  fetching the code, the packages or a browser a bad moment of the network: no verdict on the change. */
export const failedItself = (job) => job.conclusion === 'failure'
  && !/^(Set up job|Run (actions\/|npm (ci|install)|npx playwright install))/.test(failedAt(job));
/** PURE. Whether a job failed where a browser opens the game, by ci.yml's names: the job `play`, or the step that says the shipped build `boots`. A
 *  machine with no time does that to a good change, so it is worth a second try. Lint, types, the build and the logic are the commit's own. */
export const played = (job) => job.name.startsWith('play') || /boots/.test(failedAt(job));

/** Whether a job of the sha's newest run failed by itself; `surely`: and none but this commit can have done it. */
export function ownRed(sha, surely = false) {
  const run = ciRuns(sha)[0];
  if (run?.status !== 'completed' || run.conclusion === 'success') return false;
  return jobs(run).some((j) => failedItself(j) && j.name !== 'ci ok' && !(surely && played(j)));
}

/** 'success' or 'failure', or null when nothing finished in the time: a busy queue is not a red. `restart` starts a run. One that
 *  a slow machine can have made red runs its failed jobs once more, as the train's cars do. */
export async function waitForCi(sha, { minutes = 45, restart = null } = {}) {
  const from = Date.now();
  let again = false;
  for (let asked = from; Date.now() - from < minutes * 60_000; await sleep(15_000)) {
    const run = ciRuns(sha)[0];
    if (run?.status === 'completed' && !(again && run.run_attempt === 1)) { // GitHub can list the first try a moment longer
      if (run.conclusion === 'success') return 'success';
      if (again || ownRed(sha, true)) return 'failure';
      api(`repos/${REPO}/actions/runs/${run.id}/rerun-failed-jobs`, '-X', 'POST');
      again = true;
    }
    if (restart && !run && Date.now() - asked > 3 * 60_000) {
      restart();
      asked = Date.now();
    }
  }
  return null;
}

export function failedJobs(sha) {
  const run = ciRuns(sha)[0];
  if (!run) return 'ci.yml never ran';
  return jobs(run).filter((j) => j.conclusion !== 'success' && j.name !== 'ci ok').map((j) => j.name).join(', ') || 'timed out';
}

export const dispatch = (workflow, ref) => again(() => api(`repos/${REPO}/actions/workflows/${workflow}/dispatches`, '-X', 'POST', '-f', `ref=${ref}`));

/** The Playwright reports a full suite's machines left (full.yml's results-* artifacts). */
export function fullReports(runId) {
  const reports = [];
  for (const a of api(`repos/${REPO}/actions/runs/${runId}/artifacts?per_page=50`).artifacts) {
    if (!a.name.startsWith('results-') || a.expired) continue;
    const dir = mkdtempSync(join(tmpdir(), 'full-'));
    writeFileSync(join(dir, 'a.zip'), execFileSync('gh', ['api', `repos/${REPO}/actions/artifacts/${a.id}/zip`], { maxBuffer: 1 << 28 }));
    execFileSync('unzip', ['-q', join(dir, 'a.zip'), '-d', dir]);
    for (const f of readdirSync(dir, { recursive: true })) if (f.endsWith('results.json')) reports.push(JSON.parse(readFileSync(join(dir, f), 'utf8')));
  }
  return reports;
}
