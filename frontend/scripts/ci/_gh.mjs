// What the landing scripts share: git, GitHub's REST API, and the verdict of ci.yml on a commit.
import { execFileSync } from 'node:child_process';

export const REPO = process.env.GITHUB_REPOSITORY || 'wowlegend/Crafty';
export const sh = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'pipe'], ...opts }).trim();
export const git = (...args) => sh('git', args);
export const tryGit = (...args) => { try { return git(...args); } catch { return null; } };
/** api('path', '-X', 'POST', ...): the parsed answer, or null for an empty one. */
export const api = (path, ...more) => { const t = sh('gh', ['api', ...more, path]); return t ? JSON.parse(t) : null; };
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function setStatus(sha, state, context, description) {
  const url = process.env.GITHUB_RUN_ID ? ['-f', `target_url=https://github.com/${REPO}/actions/runs/${process.env.GITHUB_RUN_ID}`] : [];
  api(`repos/${REPO}/statuses/${sha}`, '-X', 'POST', '-f', `state=${state}`, '-f', `context=${context}`, '-f', `description=${description.slice(0, 138)}`, ...url);
}

export const ciRuns = (sha) => api(`repos/${REPO}/actions/workflows/ci.yml/runs?head_sha=${sha}&per_page=10`).workflow_runs;

/** 'success', 'failure', or null while no run on the sha has finished. A cancelled run is no verdict. */
export function ciVerdict(sha) {
  const run = ciRuns(sha).find((r) => r.conclusion !== 'cancelled');
  return run?.status === 'completed' ? (run.conclusion === 'success' ? 'success' : 'failure') : null;
}

export async function waitForCi(sha, minutes = 25) {
  for (const until = Date.now() + minutes * 60_000; Date.now() < until; await sleep(10_000)) {
    const v = ciVerdict(sha);
    if (v) return v;
  }
  return 'failure';
}

export function failedJobs(sha) {
  const run = ciRuns(sha)[0];
  if (!run) return 'ci.yml never ran';
  return api(`repos/${REPO}/actions/runs/${run.id}/jobs?per_page=50`).jobs.filter((j) => j.conclusion !== 'success' && j.name !== 'ci ok').map((j) => j.name).join(', ') || 'timed out';
}

export const dispatch = (workflow, ref) => api(`repos/${REPO}/actions/workflows/${workflow}/dispatches`, '-X', 'POST', '-f', `ref=${ref}`);
