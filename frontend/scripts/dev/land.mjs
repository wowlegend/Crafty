#!/usr/bin/env node
/**
 * LAND. Say a PR is ready and the train takes it: .github/workflows/land.yml merges every ready PR onto main together,
 * checks the result once (ci.yml, about five minutes) and moves main, which deploys. No lock, no queue to poll.
 *
 *   node scripts/dev/land.mjs go [--wait]   this branch's PR is ready. --wait polls up to 9 minutes in the one call:
 *                                           exit 0 landed, 1 stopped (it prints why), 3 still riding: call it again
 *   node scripts/dev/land.mjs status        what is waiting, what was stopped and why, and whether main is healthy
 *
 * A stopped PR did not land: it conflicts, or it is red. Merge origin/main into the branch, fix it, push, `go` again.
 * Merge main yourself only for that: the train does it for every rider.
 *
 * A PR that edits .github/workflows is landed from here, because GitHub lets no workflow push such a commit: `go --wait`
 * merges main, pushes, reads its `ci ok` and fast-forwards main.
 */
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { api, ciRuns, ciVerdict, failedJobs, git, ownRed, sh, sleep, tryGit } from '../ci/_gh.mjs';
import { mergeRegistry, REGISTRY } from '../ci/registry-merge.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const REPO = 'wowlegend/Crafty';
const LAND = 'land';
const STOPPED = 'land:stopped';
const BY_HAND = 'land:by-hand';

const open = () => api(`repos/${REPO}/pulls?state=open&base=main&per_page=100`);
const has = (pr, name) => pr.labels.some((l) => l.name === name);
const statusOf = (sha, context) => api(`repos/${REPO}/commits/${sha}/status`).statuses.find((s) => s.context === context) || null;
const unlabel = (n, name) => { try { sh('gh', ['api', '-X', 'DELETE', `repos/${REPO}/issues/${n}/labels/${encodeURIComponent(name)}`]); } catch { /* not on it */ } };

/** main's health as the full suite last said it, with what it is running now. */
export function health() {
  const runs = api(`repos/${REPO}/actions/workflows/full.yml/runs?branch=main&per_page=20`).workflow_runs;
  const now = runs.find((r) => r.status === 'in_progress');
  const going = now ? ` (running on ${now.head_sha.slice(0, 10)})` : '';
  for (const r of runs) {
    const s = r.status === 'completed' && r.conclusion !== 'cancelled' && statusOf(r.head_sha, 'full suite');
    if (s) return `full suite  ${s.state === 'success' ? 'good' : 'BROKEN'} at ${r.head_sha.slice(0, 10)}: ${s.description}${going}`;
  }
  return `full suite  no verdict yet${going}`;
}

/** The landing lines `orient` prints. */
export function landingLines() {
  const prs = open();
  const riding = prs.filter((p) => has(p, LAND));
  return [
    `landing     ${riding.length ? `on the train: ${riding.map((p) => `#${p.number}`).join(' ')}` : 'nothing waiting'}`,
    ...prs.filter((p) => has(p, STOPPED)).map((p) => `            #${p.number} stopped: ${statusOf(p.head.sha, 'landing')?.description || 'no reason recorded'}`),
    health(),
  ];
}

function mine() {
  const branch = git('rev-parse', '--abbrev-ref', 'HEAD');
  const pr = open().find((p) => p.head.ref === branch);
  if (!pr) throw new Error(`no open PR has head ${branch}: open one first`);
  git('fetch', '--quiet', 'origin', 'main', branch);
  // The branch as git has it: the API can lag a push by some seconds.
  if (git('rev-parse', 'HEAD') !== git('rev-parse', `origin/${branch}`)) throw new Error('HEAD is not what the PR has on GitHub: push first');
  return { ...pr, head: { ...pr.head, sha: git('rev-parse', 'HEAD') } };
}

/** Merge main into this branch, the registry row by row. Throws on a real conflict. */
function mergeMain() {
  if (tryGit('merge-base', '--is-ancestor', 'origin/main', 'HEAD') !== null) return;
  const ours = git('rev-parse', 'HEAD');
  const base = git('merge-base', ours, 'origin/main');
  if (tryGit('merge', '--no-ff', '--no-commit', 'origin/main') === null) throw new Error(`main conflicts: ${git('diff', '--name-only', '--diff-filter=U').split('\n').join(', ')}. Resolve, commit, push, go again`);
  const at = (ref) => tryGit('show', `${ref}:${REGISTRY}`) || '';
  writeFileSync(join(ROOT, REGISTRY), mergeRegistry(at(base), at(ours), at('origin/main')));
  execFileSync('git', ['add', REGISTRY], { cwd: ROOT });
  git('commit', '--quiet', '-m', "Merge remote-tracking branch 'origin/main'");
}

/** The landing of a PR that edits a workflow. Same exit codes as `go --wait`. */
async function byHand(pr, until) {
  // No car leaves while the label is on; it comes off when this one lands or is red.
  api(`repos/${REPO}/issues/${pr.number}/labels`, '-X', 'POST', '-f', `labels[]=${BY_HAND}`);
  while (Date.now() < until && git('ls-remote', 'origin', 'refs/heads/land/car-*')) await sleep(10_000); // those that left before it
  git('fetch', '--quiet', 'origin', 'main');
  mergeMain();
  let sha = git('rev-parse', 'HEAD');
  if (sha !== pr.head.sha) git('push', '--quiet', 'origin', 'HEAD');
  let again = false;
  for (; Date.now() < until; await sleep(15_000)) {
    // Main moved, by another like this one: its check starts only on a commit that holds main.
    git('fetch', '--quiet', 'origin', 'main');
    if (tryGit('merge-base', '--is-ancestor', 'origin/main', sha) === null) {
      mergeMain();
      sha = git('rev-parse', 'HEAD');
      git('push', '--quiet', 'origin', 'HEAD');
      again = false;
      continue;
    }
    const v = ciVerdict(sha);
    if (v === 'failure' && !again && !ownRed(sha)) {
      console.log(`timed out on a slow machine (${failedJobs(sha)}): running that once more`);
      api(`repos/${REPO}/actions/runs/${ciRuns(sha)[0].id}/rerun-failed-jobs`, '-X', 'POST');
      again = true;
      await sleep(20_000);
      continue;
    }
    if (v === 'failure') return unlabel(pr.number, BY_HAND), console.log(`red: ${failedJobs(sha)}`), 1;
    if (v !== 'success') continue;
    git('push', '--quiet', 'origin', `${sha}:main`);
    unlabel(pr.number, BY_HAND);
    return console.log(`landed #${pr.number}: main is ${sha.slice(0, 10)}`), 0;
  }
  return console.log(`#${pr.number} at ${sha.slice(0, 10)}: ${ciRuns(sha)[0]?.status || 'no run yet'}. Call go --wait again`), 3;
}

async function go(wait) {
  const until = Date.now() + 9 * 60_000;
  const pr = mine();
  if (git('diff', '--name-only', `origin/main...HEAD`, '--', ':/.github/workflows')) {
    if (!wait) return console.log('this PR edits a workflow, so it lands from here: run go --wait'), 1;
    return byHand(pr, until);
  }
  if (tryGit('merge-tree', '--write-tree', 'HEAD', 'origin/main') === null) throw new Error('main conflicts with this branch, so no run would start: merge origin/main, resolve, push, go again');
  if (!has(pr, LAND)) {
    unlabel(pr.number, STOPPED);
    api(`repos/${REPO}/issues/${pr.number}/labels`, '-X', 'POST', '-f', `labels[]=${LAND}`);
    console.log(`#${pr.number} is on the train`);
  }
  if (!wait) return console.log(health()), 0;
  while (Date.now() < until) {
    await sleep(15_000);
    const now = api(`repos/${REPO}/pulls/${pr.number}`);
    if (now.merged) return console.log(`landed #${pr.number}\n${health()}`), 0;
    if (has(now, STOPPED)) {
      const s = statusOf(pr.head.sha, 'landing');
      return console.log(`stopped: ${s?.description}\n${s?.target_url}`), 1;
    }
  }
  return console.log(`#${pr.number} is still riding. Call go --wait again`), 3;
}

if (import.meta.main) {
  const [cmd = 'status', ...rest] = process.argv.slice(2);
  try {
    if (cmd === 'status') console.log(landingLines().join('\n'));
    else if (cmd === 'go') process.exitCode = await go(rest.includes('--wait'));
    else if (['claim', 'prepare', 'finish', 'release', 'fold', 'unfold'].includes(cmd)) throw new Error(`\`${cmd}\` is gone: there is no lock and no fold. Push the branch and run \`land.mjs go --wait\``);
    else throw new Error(`unknown command ${cmd}`);
  } catch (e) {
    console.error(`land: ${String(e.stderr || e.message).trim()}`);
    process.exitCode = 1;
  }
}
