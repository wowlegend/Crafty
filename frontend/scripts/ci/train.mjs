#!/usr/bin/env node
/**
 * THE LANDING TRAIN. Every open PR labelled `land` is merged onto main together, checked once, and landed together.
 *
 * Run by .github/workflows/land.yml whenever a PR gets the label; `node scripts/dev/land.mjs go` puts the label on. It
 * loops until no labelled PR is left:
 *   1. merge main and every labelled PR, oldest first, into `land/train`. One that conflicts is stopped, the rest go on.
 *   2. run ci.yml on that exact commit (a lone PR already holding main uses its own run) and read `ci ok`.
 *   3. green: main moves to it. Red: a PR whose own run is red is stopped; with none to blame, half the riders wait
 *      for the next round, so a bad pairing is found in a few rounds; a lone rider that is red is stopped.
 * A stopped PR loses the label, gains `land:stopped`, carries the reason in the `landing` status on its head, and gets a
 * comment that says it.
 *
 * The token GitHub gives a workflow may not push a commit that edits .github/workflows, so a PR that does is landed by
 * its own session (land.mjs go does it), never here.
 */
import { writeFileSync } from 'node:fs';
import { mergeRegistry, REGISTRY } from './registry-merge.mjs';
import { REPO, api, ciRuns, dispatch, failedJobs, git, ownRed, setStatus, sh, sleep, tryGit, waitForCi } from './_gh.mjs';

export const LAND = 'land';
export const STOPPED = 'land:stopped';
export const BY_HAND = 'land:by-hand';
const TRAIN = 'land/train';
const log = (s) => console.log(`[train] ${s}`);

/**
 * PURE. After a red round: whom to stop and whom to carry on with. `reds` are the numbers whose own run is red.
 */
export function afterRed(numbers, reds) {
  if (numbers.length === 1) return { stop: numbers, next: [] };
  const red = numbers.filter((n) => reds.includes(n));
  if (red.length) return { stop: red, next: numbers.filter((n) => !red.includes(n)) };
  return { stop: [], next: numbers.slice(0, Math.ceil(numbers.length / 2)) };
}

/**
 * PURE. Who boards: a PR already red on its own waits while any other does not, or it would turn the round red for them
 * all. With nobody else it rides: its red may have been the machine, and a red round stops it with the reason.
 */
export function boarding(numbers, reds) {
  const sound = numbers.filter((n) => !reds.includes(n));
  return sound.length ? sound : numbers;
}

const redAlone = (prs) => prs.filter((p) => ownRed(p.sha)).map((p) => p.number);

function labelled() {
  return api(`repos/${REPO}/pulls?state=open&base=main&sort=created&direction=asc&per_page=100`)
    .filter((p) => p.labels.some((l) => l.name === LAND) && p.head.repo?.full_name === p.base.repo.full_name)
    .map((p) => ({ number: p.number, title: p.title, sha: p.head.sha, branch: p.head.ref }));
}

const status = (sha, state, description) => setStatus(sha, state, 'landing', description);

function unlabel(n, name) {
  try { sh('gh', ['api', '-X', 'DELETE', `repos/${REPO}/issues/${n}/labels/${encodeURIComponent(name)}`]); } catch { /* already gone */ }
}

function stop(pr, why) {
  log(`#${pr.number} stopped: ${why}`);
  status(pr.sha, 'failure', why);
  unlabel(pr.number, LAND);
  api(`repos/${REPO}/issues/${pr.number}/labels`, '-X', 'POST', '-f', `labels[]=${STOPPED}`);
  // A comment wakes the session that watches the PR; a label or a status does not.
  api(`repos/${REPO}/issues/${pr.number}/comments`, '-X', 'POST', '-f', `body=This did not land: ${why}.\n\nMerge \`origin/main\` into the branch, fix it, push, then \`node scripts/dev/land.mjs go\`. Posted by the landing train (\`frontend/scripts/ci/train.mjs\`).`);
}

/** While the guard puts a revert on main (its land/revert-* branch exists), nothing else moves main. */
async function whileReverting() {
  for (let i = 0; i < 60 && git('ls-remote', 'origin', 'refs/heads/land/revert-*'); i++) await sleep(20_000);
}

/**
 * A PR that edits a workflow lands from its session on its own run, and a train that moves main every five minutes would
 * send it back to the start each time. No train sets out while such a run is going.
 */
async function whileByHand() {
  const going = () => api(`repos/${REPO}/pulls?state=open&base=main&per_page=100`)
    .find((p) => p.labels.some((l) => l.name === BY_HAND) && ciRuns(p.head.sha)[0]?.status !== 'completed' && ciRuns(p.head.sha).length);
  for (let i = 0, pr; i < 30 && (pr = going()); i++) {
    if (!i) log(`waiting for #${pr.number}, which lands from its session`);
    await sleep(20_000);
  }
}

/** Merge one PR into the checked-out train. Returns null, or { stop: why }, or { wait: why } for the next round. */
function board(pr) {
  git('fetch', '--quiet', 'origin', pr.sha);
  if (git('diff', '--name-only', `origin/main...${pr.sha}`, '--', '.github/workflows')) return { stop: 'edits a workflow: land it from its session with land.mjs go' };
  const ours = git('rev-parse', 'HEAD');
  try {
    git('merge', '--no-ff', '--no-commit', pr.sha);
  } catch {
    const files = (tryGit('diff', '--name-only', '--diff-filter=U') || '').split('\n').filter(Boolean).map((f) => f.split('/').pop()).join(', ');
    tryGit('merge', '--abort');
    // Clean onto main alone: it conflicts with a PR ahead of it, which may not land.
    if (tryGit('merge-tree', '--write-tree', 'origin/main', pr.sha) !== null) return { wait: `conflicts with a PR ahead of it: ${files}` };
    return { stop: `conflicts with main: ${files}` };
  }
  const base = git('merge-base', ours, pr.sha);
  const at = (ref) => tryGit('show', `${ref}:${REGISTRY}`) || '';
  if (at(pr.sha) !== at(base) && at(ours) !== at(base)) {
    writeFileSync(REGISTRY, mergeRegistry(at(base), at(ours), at(pr.sha)));
    git('add', REGISTRY);
  }
  if (tryGit('rev-parse', '-q', '--verify', 'MERGE_HEAD')) git('commit', '--quiet', '-m', `Land #${pr.number}: ${pr.title}`);
  return null;
}

async function round(only) {
  const prs = labelled().filter((p) => !only || only.includes(p.number));
  if (!prs.length) return { done: !only };
  await whileReverting();
  await whileByHand();
  git('fetch', '--quiet', 'origin', 'main');
  git('checkout', '--quiet', '--force', '-B', TRAIN, 'origin/main');
  const riders = [];
  const sound = boarding(prs.map((p) => p.number), redAlone(prs));
  for (const pr of prs) {
    if (!sound.includes(pr.number)) { log(`#${pr.number} is red on its own: after the others`); continue; }
    const no = board(pr);
    if (!no) riders.push(pr);
    else if (no.stop) stop(pr, no.stop);
    else log(`#${pr.number} waits for the next round: it ${no.wait}`);
  }
  if (!riders.length) return {};
  // A lone PR that already holds main is its own train: its own run is the check, and main fast-forwards to it.
  const alone = riders.length === 1 && tryGit('merge-base', '--is-ancestor', 'origin/main', riders[0].sha) !== null && ciRuns(riders[0].sha).some((r) => r.conclusion !== 'cancelled');
  const sha = alone ? riders[0].sha : git('rev-parse', 'HEAD');
  log(`${riders.map((p) => `#${p.number}`).join(' ')} at ${sha.slice(0, 10)}${alone ? ', on its own run' : ''}`);
  for (const p of riders) status(p.sha, 'pending', `on the train at ${sha.slice(0, 10)} with ${riders.length - 1} other(s)`);
  if (!alone) {
    git('push', '--quiet', '--force', 'origin', `HEAD:refs/heads/${TRAIN}`);
    dispatch('ci.yml', TRAIN);
  }
  let verdict = await waitForCi(sha, { restart: alone ? null : () => dispatch('ci.yml', TRAIN) });
  // Red with no rider red on its own: the failed jobs run once more, on other machines. One runner in five is slow enough
  // to fail a play spec by itself.
  if (verdict === 'failure' && !redAlone(riders).length) {
    log(`red at ${sha.slice(0, 10)} (${failedJobs(sha)}): running the failed jobs once more`);
    api(`repos/${REPO}/actions/runs/${ciRuns(sha)[0].id}/rerun-failed-jobs`, '-X', 'POST');
    await sleep(20_000);
    verdict = await waitForCi(sha);
  }
  if (!verdict) {
    log('no verdict in 45 minutes: the runners are busy; trying again');
    return {};
  }
  // What happened to the riders meanwhile: a push on one is taken in the next round, a close or a lifted label is obeyed.
  const now = new Map(labelled().map((p) => [p.number, p.sha]));
  const same = (p) => now.get(p.number) === p.sha;
  if (verdict !== 'success') {
    const jobs = failedJobs(sha);
    log(`red at ${sha.slice(0, 10)}: ${jobs}`);
    const { stop: out, next } = afterRed(riders.map((p) => p.number), redAlone(riders));
    for (const p of riders) if (out.includes(p.number) && same(p)) stop(p, `red: ${jobs}`);
    return next.length ? { only: next } : {};
  }
  const off = riders.filter((p) => !now.has(p.number));
  if (off.length) {
    log(`${off.map((p) => `#${p.number}`).join(' ')} got off: going round again without`);
    return {};
  }
  await whileReverting();
  try {
    git('push', '--quiet', 'origin', `${sha}:refs/heads/main`);
  } catch (e) {
    const why = String(e.stderr || e.message).trim();
    log(`main did not take ${sha.slice(0, 10)}, trying again: ${why}`);
    // On the riders too: a session cannot read the log of a run that is still going.
    for (const p of riders) status(p.sha, 'pending', `main refused ${sha.slice(0, 10)}: ${why.split('\n').filter((l) => /remote:|rejected|error/i.test(l)).map((l) => l.replace(/^remote: */, '')).join(' ')}`);
    await sleep(10_000);
    return { retry: true };
  }
  for (const p of riders) {
    if (same(p)) unlabel(p.number, LAND);
    status(p.sha, 'success', `landed: main is ${sha.slice(0, 10)}`);
  }
  log(`landed ${riders.map((p) => `#${p.number}`).join(' ')}: main is ${sha.slice(0, 10)}`);
  // A push made with the workflow token starts no workflow, so what runs after a landing is started by hand.
  for (const wf of ['full.yml', 'look.yml']) {
    try { dispatch(wf, 'main'); } catch (e) { log(`${wf} did not start: ${e.message.split('\n')[0]}`); }
  }
  return {};
}

if (import.meta.main) {
  let only = null;
  let refused = 0;
  const mine = git('rev-parse', 'HEAD');
  for (;;) {
    // One run can go on for hours while PRs keep coming: hand over when main has a newer train than this one.
    git('fetch', '--quiet', 'origin', 'main');
    if (git('diff', '--name-only', mine, 'origin/main', '--', ':/frontend/scripts/ci')) {
      log('main has a newer train: starting that one');
      dispatch('land.yml', 'main');
      process.exit(0);
    }
    const r = await round(only);
    if (r.done) break;
    only = r.only || null;
    refused = r.retry ? refused + 1 : 0;
    if (refused >= 3) throw new Error('main refused three pushes in a row');
  }
  log('no PR is waiting to land');
}
