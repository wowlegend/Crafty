#!/usr/bin/env node
/**
 * THE LANDING TRAIN. A PR labelled `land` boards a car within seconds. A car is one commit: main, every car ahead of it,
 * and its own PRs merged on top. ci.yml checks each car on that exact commit, up to three side by side, so a ready PR
 * does not wait for the check before it to end.
 *
 *   green   main moves to that car, and with it every car ahead: this commit holds them all and passed whole.
 *   red     at the head of the line: a PR red on its own is stopped; with none to blame the failed jobs run once more;
 *           (not lint or logic, which no machine makes red); then a lone PR is stopped, and several ride again in
 *           smaller cars side by side, behind the others. The cars behind held the red one's commits, so their PRs
 *           board new cars at once. A red car further back waits: the one ahead may be the cause.
 *
 * A stopped PR loses the label, gains `land:stopped`, carries the reason in the `landing` status on its head, and gets a
 * comment that says it. The line stands in git (`land/car-<n>` branches), so a new run of this script carries it on.
 *
 * Run by .github/workflows/land.yml; `node scripts/dev/land.mjs go` puts the label on. The token GitHub gives a workflow
 * may not push a commit that edits .github/workflows, so such a PR lands from its own session, once the line is empty.
 */
import { writeFileSync } from 'node:fs';
import { mergeRegistry, REGISTRY } from './registry-merge.mjs';
import { REPO, api, dispatch, git, setStatus, sh, sleep, tryGit } from './_gh.mjs';

export const LAND = 'land';
export const STOPPED = 'land:stopped';
export const BY_HAND = 'land:by-hand';
const CARS = 3; // side by side. The account's machines are shared with every PR's own checks.
const SEATS = 8;
const TICK = Number(process.env.TRAIN_TICK || 20) * 1000; // GitHub gives this token a thousand calls an hour
const GAP = 3 * TICK; // between two departures, so PRs that come together share a car
const HOLD = 36 * TICK; // the longest a PR that lands by hand is waited for
const log = (s) => console.log(`[train] ${new Date().toISOString().slice(11, 19)} ${s}`);
const names = (l) => l.map((p) => `#${p.number}`).join(' ');

/** PURE. A run's word from its jobs: 'green', 'red', 'slow' (only time limits were hit), or null while it can be either. */
export function word(run, jobs = []) {
  if (run?.status === 'completed' && run.conclusion === 'success') return 'green';
  if (jobs.some((j) => j.conclusion === 'failure' && j.name !== 'ci ok')) return 'red';
  return run?.status === 'completed' ? 'slow' : null;
}

/** PURE. The car main can move to: the furthest one that is green. -1 when none is. */
export const reach = (words) => words.lastIndexOf('green');

/** PURE. A head car that stayed red: whom to stop, and how many may share a car from now on (0: no limit). */
export function afterRed(numbers, reds) {
  const red = numbers.filter((n) => reds.includes(n));
  if (red.length) return { stop: red, seats: 0 };
  return numbers.length === 1 ? { stop: numbers, seats: 0 } : { stop: [], seats: Math.ceil(numbers.length / CARS) };
}

const status = (sha, state, description) => setStatus(sha, state, 'landing', description);
const unlabel = (n, name) => { try { sh('gh', ['api', '-X', 'DELETE', `repos/${REPO}/issues/${n}/labels/${encodeURIComponent(name)}`]); } catch { /* already gone */ } };
const rerun = (run) => api(`repos/${REPO}/actions/runs/${run.id}/rerun-failed-jobs`, '-X', 'POST');

function stop(pr, why) {
  log(`#${pr.number} stopped: ${why}`);
  status(pr.sha, 'failure', why);
  unlabel(pr.number, LAND);
  api(`repos/${REPO}/issues/${pr.number}/labels`, '-X', 'POST', '-f', `labels[]=${STOPPED}`);
  // A comment wakes the session that watches the PR; a label or a status does not.
  api(`repos/${REPO}/issues/${pr.number}/comments`, '-X', 'POST', '-f', `body=This did not land: ${why}.\n\nMerge \`origin/main\` into the branch, fix it, push, then \`node scripts/dev/land.mjs go\`. Posted by the landing train (\`frontend/scripts/ci/train.mjs\`).`);
}

let runs = []; // ci.yml's newest runs, read once a round
const runOf = (sha) => runs.find((r) => r.head_sha === sha);
const seen = new Map(); // a run's jobs as last read
/** The jobs of a run: once it is over, and now and then before that, since one failed job already decides it. */
function jobsOf(run) {
  if (!run || run.conclusion === 'success') return [];
  const key = `${run.id}.${run.run_attempt}.${run.status}`;
  const old = seen.get(key);
  if (old && (run.status === 'completed' || Date.now() - old.at < 2 * TICK)) return old.jobs;
  if (run.status !== 'completed' && Date.now() - Date.parse(run.run_started_at) < 3 * TICK) return [];
  const { jobs } = api(`repos/${REPO}/actions/runs/${run.id}/jobs?per_page=50`);
  seen.set(key, { at: Date.now(), jobs });
  return jobs;
}
const wordOf = (sha) => word(runOf(sha), jobsOf(runOf(sha)));
const HARD = /lint|logic/; // a red here is the change's own; a play spec can also draw a bad machine
const redJobs = (sha) => jobsOf(runOf(sha)).filter((j) => j.conclusion === 'failure' && j.name !== 'ci ok').map((j) => j.name).join(', ');

let line = []; // the cars, the head first: { n, branch, sha, riders, at, again }
const seats = new Map(); // PR number: how many may share its car, after a red one
const byHand = new Map(); // sha: since when it is waited for
let departed = 0;
let refused = 0;

/** The line as git has it: a run of this script that ended left its cars standing. */
function carryOn() {
  const refs = git('ls-remote', 'origin', 'refs/heads/land/car-*').split('\n').filter(Boolean).map((l) => l.split('\t'))
    .map(([sha, ref]) => ({ sha, branch: ref.slice('refs/heads/'.length), n: Number(ref.split('-').pop()) })).sort((a, b) => a.n - b.n);
  if (!refs.length) return;
  git('fetch', '--quiet', 'origin', ...refs.map((r) => r.sha));
  let from = 'origin/main';
  for (const car of refs) {
    const ahead = tryGit('merge-base', '--is-ancestor', from, car.sha) !== null && Number(git('rev-list', '--count', `${from}..${car.sha}`)) > 0;
    if (!ahead) { tryGit('push', '--quiet', 'origin', '--delete', car.branch); continue; }
    const riders = git('log', '--first-parent', '--reverse', '--format=%P\t%s', `${from}..${car.sha}`).split('\n')
      .map((l) => /^\w+ (\w+)\tLand #(\d+): (.*)$/.exec(l)).filter(Boolean).map(([, sha, number, title]) => ({ sha, number: Number(number), title }));
    line.push({ ...car, riders, at: Date.now() });
    from = car.sha;
  }
  if (line.length) log(`carrying on with ${line.map((c) => `car ${c.n} (${names(c.riders)})`).join(', ')}`);
}

/** Take the cars from `i` back off the line. Their PRs keep the label, so they board again. */
function drop(i, why) {
  for (const car of line.splice(i)) {
    log(`car ${car.n} (${names(car.riders)}) is off the line: ${why}`);
    if (!car.branch) continue;
    const run = runOf(car.sha);
    if (run && run.status !== 'completed') { try { api(`repos/${REPO}/actions/runs/${run.id}/cancel`, '-X', 'POST'); } catch { /* it just ended */ } }
    tryGit('push', '--quiet', 'origin', '--delete', car.branch);
  }
  departed = 0;
}

/** Merge one PR into the checked-out car. Returns null, or { stop: why }, or { wait: why } for a later car. */
function board(pr) {
  if (git('diff', '--name-only', `origin/main...${pr.sha}`, '--', '.github/workflows')) return { stop: 'edits a workflow: land it from its session with land.mjs go --wait' };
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

/** Put a new car at the end of the line with every PR that is ready and fits. */
function depart(ready) {
  const n = Math.max(0, ...line.map((c) => c.n), Number(process.env.GITHUB_RUN_NUMBER || 0) * 1000) + 1;
  const tail = line.at(-1)?.sha || 'origin/main';
  const lone = ready.length === 1 && !line.length && ready[0];
  // A lone PR that already holds main is its own car: its own run is the check.
  if (lone && tryGit('merge-base', '--is-ancestor', 'origin/main', lone.sha) !== null && [null, 'green'].includes(wordOf(lone.sha)) && runOf(lone.sha)
    && !git('diff', '--name-only', `origin/main...${lone.sha}`, '--', '.github/workflows')) {
    line.push({ n, branch: null, sha: lone.sha, riders: [lone], at: Date.now() });
    return log(`car ${n}: #${lone.number}, on its own run`);
  }
  git('checkout', '--quiet', '--force', '--detach', tail);
  const riders = [];
  let room = SEATS;
  for (const pr of ready) {
    if (riders.length >= Math.min(room, seats.get(pr.number) || SEATS)) continue;
    const no = board(pr);
    if (!no) { riders.push(pr); room = Math.min(room, seats.get(pr.number) || SEATS); }
    else if (no.stop) stop(pr, no.stop);
    else if (waits.get(pr.sha) !== no.wait) {
      log(`#${pr.number} waits: it ${no.wait}`);
      status(pr.sha, 'pending', `waits: it ${no.wait}`);
      waits.set(pr.sha, no.wait);
    }
  }
  if (!riders.length || git('rev-parse', 'HEAD') === git('rev-parse', tail)) return null;
  const car = { n, branch: `land/car-${n}`, sha: git('rev-parse', 'HEAD'), riders, at: Date.now() };
  git('push', '--quiet', '--force', 'origin', `HEAD:refs/heads/${car.branch}`);
  dispatch('ci.yml', car.branch);
  line.push(car);
  departed = Date.now();
  log(`car ${n}: ${names(riders)} at ${car.sha.slice(0, 10)}, ${line.length - 1} ahead`);
  for (const p of riders) status(p.sha, 'pending', `in car ${n} at ${car.sha.slice(0, 10)}, ${line.length - 1} ahead of it`);
  return null;
}
const waits = new Map(); // sha: what it was last said to wait for

/** Move main to car `i`, and with it every car ahead. */
function arrive(i, labelled) {
  const { sha } = line[i];
  try {
    git('push', '--quiet', 'origin', `${sha}:refs/heads/main`);
  } catch (e) {
    const why = String(e.stderr || e.message).trim();
    log(`main did not take ${sha.slice(0, 10)}: ${why}`);
    if (++refused >= 3) throw new Error('main refused three pushes in a row', { cause: e });
    return;
  }
  refused = 0;
  for (const car of line.splice(0, i + 1)) {
    for (const p of car.riders) {
      seats.delete(p.number);
      // A push on a PR while it rode: what landed is what was checked, and the rest rides next.
      if (labelled.get(p.number)?.sha === p.sha) unlabel(p.number, LAND);
      status(p.sha, 'success', `landed: main is ${sha.slice(0, 10)}`);
    }
    log(`landed car ${car.n} (${names(car.riders)}): main is ${sha.slice(0, 10)}`);
    if (car.branch) tryGit('push', '--quiet', 'origin', '--delete', car.branch);
  }
  // A push made with the workflow token starts no workflow, so what runs after a landing is started by hand.
  for (const wf of ['full.yml', 'look.yml']) {
    try { dispatch(wf, 'main'); } catch (e) { log(`${wf} did not start: ${e.message.split('\n')[0]}`); }
  }
}

/** Read the line's checks and act on them. True when something moved, so the round starts over. */
function judge(labelled) {
  const words = line.map((c) => wordOf(c.sha));
  const i = reach(words);
  const same = (p) => labelled.get(p.number)?.sha === p.sha; // not pushed to since it boarded
  if (i >= 0) { arrive(i, labelled); return true; }
  for (const [k, car] of line.entries()) {
    const run = runOf(car.sha);
    if (!run && car.branch && Date.now() - car.at > 9 * TICK) { dispatch('ci.yml', car.branch); car.at = Date.now(); }
    const reds = car.riders.filter((p) => wordOf(p.sha) === 'red' && (words[k] === 'red' || HARD.test(redJobs(p.sha))));
    if (reds.length) {
      drop(k, `${names(reds)} red`);
      for (const p of reds.filter(same)) stop(p, `red: ${redJobs(p.sha)}`);
      return true;
    }
    if (words[k] !== 'red' && words[k] !== 'slow') continue;
    if (k) continue; // the one ahead may be the cause
    const hard = HARD.test(redJobs(car.sha));
    if (!hard && run.status !== 'completed') continue;
    if (!hard && run.run_attempt === 1) {
      log(`car ${car.n} is ${words[k]} (${redJobs(car.sha) || 'time limit'}): its failed jobs run once more`);
      rerun(run);
      run.status = 'queued';
      continue;
    }
    const why = redJobs(car.sha) || 'time limit, twice';
    const { stop: out, seats: most } = afterRed(car.riders.map((p) => p.number), []);
    drop(k, `red: ${why}`);
    for (const p of car.riders) {
      if (out.includes(p.number)) { if (same(p)) stop(p, `red: ${why}`); } else seats.set(p.number, most);
    }
    return true;
  }
  return false;
}

/** The PRs that may board now. One red on its own is stopped, after its play specs had a second machine. */
function ready(labelled) {
  const riding = new Set(line.flatMap((c) => c.riders.map((p) => p.sha)));
  const out = [];
  for (const pr of labelled.values()) {
    if (riding.has(pr.sha)) continue;
    const run = runOf(pr.sha);
    if (wordOf(pr.sha) === 'red') {
      const why = redJobs(pr.sha);
      if (HARD.test(why) || run.run_attempt > 1) stop(pr, `red: ${why}`);
      else if (run.status === 'completed') { log(`#${pr.number} is red (${why}): its failed jobs run once more`); rerun(run); run.status = 'queued'; }
      continue;
    }
    if (run?.run_attempt > 1 && run.status !== 'completed') continue;
    out.push(pr);
  }
  return out;
}

async function round() {
  const heads = git('ls-remote', 'origin', 'refs/heads/main', 'refs/heads/land/revert-*');
  // The guard is putting a revert on main: nothing else moves it.
  if (heads.includes('land/revert-')) return true;
  git('fetch', '--quiet', 'origin', 'main');
  const open = api(`repos/${REPO}/pulls?state=open&base=main&sort=created&direction=asc&per_page=100`).filter((p) => p.head.repo?.full_name === p.base.repo.full_name);
  const has = (p, name) => p.labels.some((l) => l.name === name);
  const labelled = new Map(open.filter((p) => has(p, LAND)).map((p) => [p.number, { number: p.number, title: p.title, sha: p.head.sha }]));
  if (!labelled.size && !line.length) return false;
  runs = api(`repos/${REPO}/actions/workflows/ci.yml/runs?per_page=60`).workflow_runs;
  // Main moved by another hand: a car it holds has landed, and one that lacks it checks something that will never be main.
  while (line.length && tryGit('merge-base', '--is-ancestor', line[0].sha, 'origin/main') !== null) drop(0, 'main has it');
  const stale = line.findIndex((c) => tryGit('merge-base', '--is-ancestor', 'origin/main', c.sha) === null);
  if (stale >= 0) drop(stale, 'main moved');
  const left = line.findIndex((c) => c.riders.some((p) => !labelled.has(p.number)));
  if (left >= 0) drop(left, 'a PR got off');
  if (judge(labelled)) return true;
  const hand = open.filter((p) => has(p, BY_HAND)).find((p) => {
    if (!byHand.has(p.head.sha)) byHand.set(p.head.sha, Date.now());
    return Date.now() - byHand.get(p.head.sha) < HOLD;
  });
  if (hand) return true;
  const go = ready(labelled);
  if (!go.length || line.length >= CARS || (line.length && Date.now() - departed < GAP && !go.some((p) => seats.has(p.number)))) return true;
  git('fetch', '--quiet', 'origin', ...go.map((p) => p.sha));
  // GitHub can still list a PR that landed seconds ago.
  const fresh = go.filter((p) => tryGit('merge-base', '--is-ancestor', p.sha, 'origin/main') === null);
  fresh.sort((a, b) => seats.has(a.number) - seats.has(b.number));
  if (fresh.length) depart(fresh);
  return true;
}

if (import.meta.main) {
  const mine = git('rev-parse', 'HEAD');
  const from = Date.now();
  git('fetch', '--quiet', 'origin', 'main');
  carryOn();
  while (await round()) {
    // Hand the line to a newer copy of this script, or to a fresh machine before this one's time is up.
    if (git('diff', '--name-only', mine, 'origin/main', '--', ':/frontend/scripts/ci') || Date.now() - from > 150 * 60_000) {
      log('handing over to a new run');
      dispatch('land.yml', 'main');
      process.exit(0);
    }
    await sleep(TICK);
  }
  log('no PR is waiting to land');
}
