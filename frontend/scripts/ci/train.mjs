#!/usr/bin/env node
/**
 * THE LANDING TRAIN. A PR labelled `land` boards a car within seconds. A car is one commit: main, every car ahead of it,
 * and its own PRs merged on top. ci.yml checks each car on that exact commit, up to three side by side, so a ready PR
 * does not wait for the check before it to end.
 *
 *   green   main moves to that car, and with it every car ahead: this commit holds them all and passed whole.
 *   red     at the head of the line: a PR red on its own is stopped; with none to blame the failed jobs run once more;
 *           (not lint, build or logic, which no machine makes red); then a lone PR is stopped, and several ride again in
 *           smaller cars side by side, behind the others. The cars behind held the red one's commits, so their PRs
 *           board new cars at once. A red car further back waits: the one ahead may be the cause.
 *
 * A stopped PR loses the label, gains `land:stopped`, carries the reason in the `landing` status on its head, and gets a
 * comment that says it. The line stands in git (`land/car-<n>` branches), so a new run of this script carries it on.
 *
 * A landing is not a deployment: when one is due, a car that passed goes live as it lands, and so does main as it stands when
 * no car is on the line (live.mjs).
 *
 * Run by .github/workflows/land.yml; `node scripts/dev/land.mjs go` puts the label on. The token GitHub gives a workflow
 * may not push a commit that edits .github/workflows, so such a PR lands from its own session: the train lets the line
 * empty, starts its check and waits for it.
 */
import { writeFileSync } from 'node:fs';
import { mergeRegistry, REGISTRY } from './registry-merge.mjs';
import { goesLive, ledger, mirror, owes, pair, publish, room, watch } from './live.mjs';
import { REPO, api, ciRuns, cleared, dispatch, failedItself, git, played, setStatus, sh, sleep, tryGit } from './_gh.mjs';
import { takesOut } from './undone.mjs';
import { DRAWN } from '../perf/_speed.mjs';
import { marked, putRight } from '../dev/names.mjs';

export const LAND = 'land';
export const STOPPED = 'land:stopped';
export const BY_HAND = 'land:by-hand';
export const FIRST = 'land:first';
export const NOW = 'land:now'; // it repairs a live game that cannot be played: it does not wait for the hour
const CARS = 3; // side by side. The account's machines are shared with every PR's own checks.
const SEATS = 8;
const TICK = Number(process.env.TRAIN_TICK || 20) * 1000; // GitHub gives this token a thousand calls an hour
const GAP = 3 * TICK; // between two departures, so PRs that come together share a car
const IDLE = 30 * TICK; // how long one that goes first keeps its place with no check running and no push
const HOLD = 6 * TICK; // how long a PR that lands by hand is waited for while its session does nothing
const log = (s) => console.log(`[train] ${new Date().toISOString().slice(11, 19)} ${s}`);
const names = (l) => l.map((p) => `#${p.number}`).join(' ');

/** PURE. A run's word from its jobs: 'green', 'red', 'slow' (none failed by itself), or null while it can be either. */
export function word(run, jobs = []) {
  // Every job but the last, which only adds them up and can wait minutes for a machine. By name, so that none is missing: ci.yml
  // has the lint, the logic in as many parts as it says, and the play.
  const real = jobs.filter((j) => !/ ok$/.test(j.name));
  const parts = real.filter((j) => j.name.startsWith('logic'));
  const all = ['lint', 'play'].every((n) => real.some((j) => j.name.startsWith(n))) && parts.length === Number(parts[0]?.name.split('/')[1]);
  if (run?.status !== 'completed' && all && real.every((j) => j.conclusion === 'success')) return 'green';
  if (run?.status === 'completed' && run.conclusion === 'success') return 'green';
  if (real.some(failedItself)) return 'red';
  return run?.status === 'completed' ? 'slow' : null;
}

/** One that failed is asked again sooner, hours: what was mended in the morning read red on main until the night. */
const AGAIN_H = 6;
/** PURE. Whether a check that needs a Mac for long is due on main: its last run there is over and began `hours` ago or more. */
export const isDue = (run, hours, now = Date.now()) => !run || (run.status === 'completed' && now - Date.parse(run.created_at) >= (run.conclusion === 'success' ? hours : Math.min(hours, AGAIN_H)) * 3600_000);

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

function stop(pr, why, more = 'Merge `origin/main` into the branch, fix it, push') {
  log(`#${pr.number} stopped: ${why}`);
  status(pr.sha, 'failure', why);
  unlabel(pr.number, LAND);
  api(`repos/${REPO}/issues/${pr.number}/labels`, '-X', 'POST', '-f', `labels[]=${STOPPED}`);
  // A conflict is what going first is for: its author merges main and comes back to its place. A red one is not close.
  const second = why.startsWith('red') && firsts.has(pr.number);
  if (second) { unlabel(pr.number, FIRST); firsts.delete(pr.number); }
  // A comment wakes the session that watches the PR; a label or a status does not.
  api(`repos/${REPO}/issues/${pr.number}/comments`, '-X', 'POST', '-f', `body=This did not land: ${why}.\n\n${more.replace(/\.$/, '')}, then \`node scripts/dev/land.mjs go${second ? ' --first' : ''}\`.${second ? ' Until then it no longer goes first, so the PRs that waited for it land.' : ''} Posted by the landing train (\`frontend/scripts/ci/train.mjs\`).`);
}

const CAR = 'workflow_dispatch';
let runs = []; // ci.yml's newest runs, read once a round
// A PR's push starts a run without the play specs, and the train starts one with them on each of its cars.
const runOf = (sha, event = 'pull_request') => runs.find((r) => r.head_sha === sha && r.event === event);
const seen = new Map(); // a run's jobs as last read
/** The jobs of a run once it is over. A car's are read before that too, since one failed job decides it, and at every
 *  look near its end. */
function jobsOf(run) {
  if (!run || run.conclusion === 'success') return [];
  const key = `${run.id}.${run.run_attempt}.${run.status}`;
  const old = seen.get(key);
  if (run.status !== 'completed') {
    const age = Date.now() - Date.parse(run.run_started_at);
    if (run.event !== CAR || age < 3 * TICK) return [];
    if (old && age < 7 * TICK && Date.now() - old.at < 2.5 * TICK) return old.jobs;
  } else if (old) return old.jobs;
  const { jobs } = api(`repos/${REPO}/actions/runs/${run.id}/jobs?per_page=50`);
  seen.set(key, { at: Date.now(), jobs });
  return jobs;
}
const reds = (sha, event) => jobsOf(runOf(sha, event)).filter((j) => failedItself(j) && !/ ok$/.test(j.name));
const redJobs = (sha, event) => reds(sha, event).map((j) => j.name).join(', ');
/** A PR whose own push is red only where the shipped build is started may ride: its car asks that again on another machine, and once more. */
const wordOf = (sha, event) => {
  const said = word(runOf(sha, event), jobsOf(runOf(sha, event)));
  return said === 'red' && event !== CAR && reds(sha, event).every(played) ? 'slow' : said;
};

let line = []; // the cars, the head first: { n, branch, sha, riders, at, again }
let firsts = new Map(); // PR number: its head, of the open ones that carry `land:first`
const seats = new Map(); // PR number: how many may share its car, after a red one
const asked = new Set(); // heads whose whole check this run started
const checked = new Set(); // and commits of main that it looked for a check of
const since = new Map(); // what a PR that lands by hand is waited for: since when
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
    line.push({ ...car, riders, on: [car.sha, git('rev-parse', `${car.sha}^`)].find(goesLive), at: Date.now() });
    from = car.sha;
  }
  if (line.length) log(`carrying on with ${line.map((c) => `car ${c.n} (${names(c.riders)})`).join(', ')}`);
}

/** Take the cars from `i` back off the line. Their PRs keep the label, so they board again. */
function drop(i, why) {
  for (const car of line.splice(i)) {
    log(`car ${car.n} (${names(car.riders)}) is off the line: ${why}`);
    const run = runOf(car.sha, CAR);
    if (run && run.status !== 'completed') { try { api(`repos/${REPO}/actions/runs/${run.id}/cancel`, '-X', 'POST'); } catch { /* it just ended */ } }
    tryGit('push', '--quiet', 'origin', '--delete', car.branch);
  }
  departed = 0;
}

/** Put a PR's commits under Kevin's name before they are on main for good (../dev/names.mjs): its branch moves to the same files.
 *  Null, or why it cannot. */
function named(pr) {
  const right = putRight(pr.sha);
  if (right === pr.sha) return null;
  try {
    git('push', '--quiet', `--force-with-lease=refs/heads/${pr.ref}:${pr.sha}`, 'origin', `${right}:refs/heads/${pr.ref}`);
  } catch (e) {
    return `a commit is not by wowlegend, and its branch did not take the names: ${String(e.stderr || e.message).trim().split('\n').pop()}`;
  }
  log(`#${pr.number}: its commits carry wowlegend's name now, ${pr.sha.slice(0, 10)} is ${right.slice(0, 10)}`);
  pr.sha = right;
  return null;
}

const whole = new Map(); // where a PR left main, and its head: what undone.mjs said
/** Why this PR would take out what others have just landed, or null. When that cannot be told, no landing waits for it. */
function older(pr) {
  const key = `${git('merge-base', 'origin/main', pr.sha)} ${pr.sha}`;
  if (!whole.has(key)) try { whole.set(key, takesOut('origin/main', pr.sha)); } catch (e) {
    log(`whether #${pr.number} takes out newer work cannot be told: ${String(e.stderr || e.message).trim().split('\n').pop()}`);
    whole.set(key, null);
  }
  return whole.get(key);
}

/** Merge one PR into the checked-out car. Returns null, or { stop: why, more: what to do }, or { wait: why } for a later car. */
function board(pr) {
  const no = named(pr); // first: until then a branch from main's old history seems to edit all that main ever changed
  if (no) return { stop: no };
  if (git('diff', '--name-only', `origin/main...${pr.sha}`, '--', '.github/workflows')) return { stop: 'edits a workflow: land it from its session with land.mjs go --wait' };
  const old = older(pr);
  if (old) return { stop: old.why, more: old.more };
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
  if (tryGit('rev-parse', '-q', '--verify', 'MERGE_HEAD')) git('commit', '--quiet', '-m', marked(`Land #${pr.number}: ${pr.title}`));
  return null;
}

/** Put a new car at the end of the line with every PR that is ready and fits. */
function tell(pr, why) {
  if (waits.get(pr.sha) === why) return;
  log(`#${pr.number} waits: it ${why}`);
  status(pr.sha, 'pending', `waits: it ${why}`);
  waits.set(pr.sha, why);
}

function depart(ready) {
  const n = Math.max(0, ...line.map((c) => c.n), Number(process.env.GITHUB_RUN_NUMBER || 0) * 1000) + 1;
  const tail = line.at(-1)?.sha || 'origin/main';
  git('checkout', '--quiet', '--force', '--detach', tail);
  const riders = [];
  let room = SEATS;
  for (const pr of ready) {
    if (riders.length >= Math.min(room, seats.get(pr.number) || SEATS)) continue;
    const no = board(pr);
    if (!no) { riders.push(pr); room = Math.min(room, seats.get(pr.number) || SEATS); }
    else if (no.stop) stop(pr, no.stop, no.more);
    else tell(pr, no.wait);
  }
  if (!riders.length || git('rev-parse', 'HEAD') === git('rev-parse', tail)) return false;
  const { on, off } = pair();
  const car = { n, branch: `land/car-${n}`, sha: off, on, riders, at: Date.now() };
  git('push', '--quiet', '--force', 'origin', `HEAD:refs/heads/${car.branch}`);
  dispatch('ci.yml', car.branch);
  line.push(car);
  departed = Date.now();
  log(`car ${n}: ${names(riders)} at ${car.sha.slice(0, 10)}, ${line.length - 1} ahead`);
  for (const p of riders) status(p.sha, 'pending', `in car ${n} at ${car.sha.slice(0, 10)}, ${line.length - 1} ahead of it`);
  return true;
}

let books = null; // live.mjs's ledger, read every two minutes; null when GitHub would not say
let read = 0;
let shown = 0; // when a version last went out: Vercel lists it a moment later
let missed = false; // Vercel never took up the last one
/** Whether this commit, which passed, goes to Vercel now. Not when that cannot be told: a landing does not wait for the answer. */
function due(sha, urgent = false) {
  if (Date.now() - read > 6 * TICK) {
    read = Date.now();
    try { books = ledger(); } catch (e) {
      books = null;
      log(`when the next version goes out cannot be told: ${String(e.stderr || e.message).trim().split('\n').pop()}`);
    }
    if (books?.heard) missed = false;
    else if (books && shown && !missed && Date.now() - shown > 9 * TICK) {
      log(`Vercel never took up ${books.asked.slice(0, 10)}: main asks once more`); // it took no room, so there is no wait
      missed = true;
      shown = 0;
    }
  }
  return books !== null && room({ ...books, made: [...books.made, shown] }, Date.now(), urgent) && owes(books.last, sha);
}
/** Send a commit out: it is the game that passed as `sha`, with the switch on. No landing waits for one that fails: the next
 *  is tried when a version is due again. */
function send(on, sha) {
  shown = Date.now();
  read = 0;
  try {
    setStatus(on, 'success', 'ci ok', `the same game as ${sha.slice(0, 10)}, which passed`);
    publish(on);
    log(`${on.slice(0, 10)} goes live`);
    return true;
  } catch (e) {
    log(`${on.slice(0, 10)} DID NOT GO LIVE: ${String(e.stderr || e.message).trim().split('\n').pop()}`);
    return false;
  }
}
/** Somebody pushed this to main past the train, so nothing has checked it and nothing else will: it is checked now. Its end wakes the train again. */
function check(sha) {
  if (checked.has(sha)) return;
  checked.add(sha);
  try {
    const run = ciRuns(sha)[0];
    if (!run) dispatch('ci.yml', 'main');
    log(`${sha.slice(0, 10)} came to main past the train. ${run ? `Its check ${run.status === 'completed' ? `ended ${run.conclusion}` : 'runs'}` : 'Its check is started'}: it goes live once that is green`);
  } catch (e) { log(`${sha.slice(0, 10)} came to main past the train, and its check did not start: ${e.message.split('\n')[0]}`); }
}
let looked = 0, later = false; // whether crafty.neondrop.gg still waited when the ledger was last read
/** With no car on the line, main goes live as it stands, when it is time: no landing is coming that would take it along. Vercel
 *  and crafty.neondrop.gg each have a clock. True when it went, or with `idle` when it is still to go: this
 *  script has nothing else to do and waits for it. */
function rest(idle = false) {
  const sha = git('rev-parse', 'origin/main');
  const now = due(sha), nothing = books && !owes(books.last, sha);
  if (looked === read && !now) return idle && (later || !!(books && !nothing));
  if (!cleared(sha)) { check(sha); return false; }
  if (books && looked !== read) { looked = read; later = mirror(sha, log, { good: books.good }); }
  if (nothing) return idle && later;
  if (!now && !(idle && books)) return false;
  if (!now) return true;
  git('checkout', '--quiet', '--force', '--detach', sha);
  const { on, off } = pair();
  git('push', '--quiet', '--force', 'origin', `${off}:refs/live/next`); // GitHub gives a status only to a commit it has
  if (!send(on, sha)) return false;
  setStatus(off, 'success', 'ci ok', `the same game as ${sha.slice(0, 10)}, which passed`);
  git('push', '--quiet', 'origin', `${off}:refs/heads/main`);
  return true;
}

const waits = new Map(); // sha: what it was last said to wait for

/** Move main to car `i`, and with it every car ahead. */
function arrive(i, labelled) {
  const { sha } = line[i], was = tryGit('rev-parse', 'origin/main');
  const urgent = line.slice(0, i + 1).some((car) => car.riders.some((p) => labelled.get(p.number)?.now));
  setStatus(sha, 'success', 'ci ok', 'every job of the run passed');
  try {
    if (line[i].on && due(sha, urgent)) send(line[i].on, sha);
    git('push', '--quiet', 'origin', `${sha}:refs/heads/main`);
  } catch (e) {
    const why = String(e.stderr || e.message).trim();
    log(`main did not take ${sha.slice(0, 10)}: ${why}`);
    if (++refused >= 3) throw new Error('main refused three pushes in a row', { cause: e });
    return;
  }
  refused = 0;
  mirror(sha, log, { good: books?.good, urgent });
  // A push made with the workflow token starts no workflow, so what runs after a landing is started by hand, before anything
  // that can fail.
  for (const w of ['full.yml', 'robot.yml', 'pictures.yml']) try { dispatch(w, 'main'); } catch (e) { log(`${w} did not start: ${e.message.split('\n')[0]}`); }
  // The iPhone's Safari and the other browsers now and then, and the pictures nobody reads any more go. A clock (`schedule`) does not do it: GitHub
  // started not one of them in nine hours.
  for (const [w, hours] of [['phone.yml', 3], ['browsers.yml', 24], ['look-prune.yml', 24]]) try { if (isDue(api(`repos/${REPO}/actions/workflows/${w}/runs?branch=main&per_page=1`).workflow_runs[0], hours)) dispatch(w, 'main'); } catch (e) { log(`${w} did not start: ${e.message.split('\n')[0]}`); }
  // Whether it made the game slower (perf/speed.mjs), when it changed what a frame draws or does.
  try { if (!was || tryGit('diff', '--quiet', was, sha, '--', ...DRAWN) === null) dispatch('speed.yml', 'main'); } catch (e) { log(`speed.yml did not start: ${e.message.split('\n')[0]}`); }
  for (const car of line.splice(0, i + 1)) {
    for (const p of car.riders) {
      seats.delete(p.number);
      // A push on a PR while it rode: what landed is what was checked, and the rest rides next.
      if (labelled.get(p.number)?.sha === p.sha) unlabel(p.number, LAND);
      try { status(p.sha, 'success', `landed: main is ${sha.slice(0, 10)}`); } catch (e) { log(`#${p.number} was not told: ${e.message.split('\n')[0]}`); }
    }
    log(`landed car ${car.n} (${names(car.riders)}): main is ${sha.slice(0, 10)}`);
    tryGit('push', '--quiet', 'origin', '--delete', car.branch);
  }
}

/** Read the line's checks and act on them. True when something moved, so the round starts over. */
function judge(labelled) {
  const words = line.map((c) => wordOf(c.sha, CAR));
  const i = reach(words);
  const same = (p) => labelled.get(p.number)?.sha === p.sha; // not pushed to since it boarded
  if (i >= 0) { arrive(i, labelled); return true; }
  for (const [k, car] of line.entries()) {
    const run = runOf(car.sha, CAR);
    if (!run && Date.now() - car.at > 9 * TICK) { dispatch('ci.yml', car.branch); car.at = Date.now(); }
    const own = car.riders.filter((p) => wordOf(p.sha) === 'red');
    if (own.length) {
      drop(k, `${names(own)} red`);
      for (const p of own.filter(same)) stop(p, `red: ${redJobs(p.sha)}`);
      return true;
    }
    if (words[k] !== 'red' && words[k] !== 'slow') continue;
    if (k) continue; // the one ahead may be the cause
    const hard = !reds(car.sha, CAR).every(played);
    // Several PRs and a red play spec: they ride again apart, which answers sooner than the same machine lottery twice.
    // A lone PR's gets a second try, unless a car behind it, which holds it, is red in the same job on another machine.
    const failed = redJobs(car.sha, CAR);
    const twice = failed && line.slice(1).some((c, j) => words[j + 1] === 'red' && redJobs(c.sha, CAR).split(', ').some((n) => failed.includes(n)));
    const once = !hard && !twice && (words[k] === 'slow' || car.riders.length === 1);
    if (once && run.status !== 'completed') continue;
    if (once && run.run_attempt === 1) {
      log(`car ${car.n} is ${words[k]} (${redJobs(car.sha, CAR) || 'a time limit or an install'}): its failed jobs run once more`);
      rerun(run);
      run.status = 'queued';
      continue;
    }
    const why = redJobs(car.sha, CAR) || 'a time limit or an install, twice';
    const { stop: out, seats: most } = afterRed(car.riders.map((p) => p.number), []);
    drop(k, `red: ${why}`);
    for (const p of car.riders) {
      if (out.includes(p.number)) { if (same(p)) stop(p, `red: ${why}`); } else seats.set(p.number, most);
    }
    return true;
  }
  return false;
}

/** The PRs that may board now. One red on its own is stopped. */
const changes = (sha) => git('diff', '--name-only', `origin/main...${sha}`).split('\n');
/** A big rewrite that carries `land:first`, or null: a PR that changes the same lines waits until it landed, and does not
 *  knock it off again. For an hour at most. */
function gives(pr) {
  if (firsts.has(pr.number)) return null;
  for (const [number, sha] of firsts) {
    if (!since.has(`first ${number}`)) since.set(`first ${number}`, Date.now());
    if (Date.now() - since.get(`first ${number}`) > 180 * TICK) continue;
    const theirs = new Set(changes(sha));
    if (changes(pr.sha).some((p) => theirs.has(p)) && tryGit('merge-tree', '--write-tree', pr.sha, sha) === null) return number;
  }
  return null;
}

/** PURE. Why a PR loses its place in front, or null. `runs` are the checks of its head, `known` is since when this script
 *  has seen that head: a check that runs keeps the place, a red one ends it, and so does standing still. */
export function loses(runs, red, known, now = Date.now()) {
  if (red) return 'its check is red';
  if (runs.some((r) => r.status !== 'completed')) return null;
  const moved = Math.max(known, ...runs.map((r) => Date.parse(r.updated_at) || 0));
  return now - moved > IDLE ? 'nothing moved on it for ten minutes' : null;
}

/** Take `land:first` off the ones that hold the others and do not come nearer to landing themselves. */
function step(pr) {
  const { number, head: { sha } } = pr;
  if (line.some((c) => c.riders.some((p) => p.number === number))) return; // judged with its car
  if (!since.has(`first ${sha}`)) since.set(`first ${sha}`, Date.now());
  // One that is about to board is stopped there when it is red, which says it once.
  const red = wordOf(sha) === 'red' && !pr.labels.some((l) => l.name === LAND);
  const why = loses(runs.filter((r) => r.head_sha === sha), red, since.get(`first ${sha}`));
  if (!why) return;
  log(`#${number} no longer goes first: ${why}`);
  unlabel(number, FIRST);
  firsts.delete(number);
  api(`repos/${REPO}/issues/${number}/comments`, '-X', 'POST', '-f', `body=This no longer goes first: ${why}. The PRs that waited for it land now. When it is ready, merge \`origin/main\`, push, then \`node scripts/dev/land.mjs go --first\`. Posted by the landing train (\`frontend/scripts/ci/train.mjs\`).`);
}

function ready(labelled) {
  const riding = new Set(line.flatMap((c) => c.riders.map((p) => p.sha)));
  const out = [];
  for (const pr of labelled.values()) {
    if (riding.has(pr.sha)) continue;
    if (wordOf(pr.sha) === 'red') stop(pr, `red: ${redJobs(pr.sha)}`);
    else out.push({ ...pr, sound: wordOf(pr.sha) === 'green' });
  }
  return out;
}

let watched = 0, building = false; // whether crafty.neondrop.gg may still be on its way to the version it was asked for
async function round() {
  if (Date.now() - watched > 6 * TICK) { watched = Date.now(); building = await watch(log); }
  const heads = git('ls-remote', 'origin', 'refs/heads/main', 'refs/heads/land/revert-*');
  // The guard is putting a revert on main: nothing else moves it.
  git('fetch', '--quiet', 'origin', 'main');
  const [undo, branch] = heads.split('\n').find((l) => l.includes('land/revert-'))?.split('\t') || [];
  if (undo) {
    git('fetch', '--quiet', 'origin', undo);
    // Each of its tries makes a new commit and waits twenty minutes at most: an older one was left by a guard that was stopped.
    if (Date.now() / 1000 - Number(git('log', '-1', '--format=%ct', undo)) < 25 * 60) return true;
    log(`${branch} was left behind: deleted`);
    tryGit('push', '--quiet', 'origin', '--delete', branch);
  }
  const open = api(`repos/${REPO}/pulls?state=open&base=main&sort=created&direction=asc&per_page=100`).filter((p) => p.head.repo?.full_name === p.base.repo.full_name);
  const has = (p, name) => p.labels.some((l) => l.name === name);
  const labelled = new Map(open.filter((p) => has(p, LAND)).map((p) => [p.number, { number: p.number, title: p.title, sha: p.head.sha, ref: p.head.ref, now: has(p, NOW) }]));
  const byHand = open.filter((p) => has(p, BY_HAND));
  if (!labelled.size && !line.length && !byHand.length) {
    return rest(true) || building;
  }
  firsts = new Map(open.filter((p) => has(p, FIRST)).map((p) => [p.number, p.head.sha]));
  runs = api(`repos/${REPO}/actions/workflows/ci.yml/runs?per_page=60`).workflow_runs;
  // Main moved by another hand: a car it holds has landed, and one that lacks it checks something that will never be main.
  while (line.length && tryGit('merge-base', '--is-ancestor', line[0].sha, 'origin/main') !== null) drop(0, 'main has it');
  const stale = line.findIndex((c) => tryGit('merge-base', '--is-ancestor', 'origin/main', c.sha) === null);
  if (stale >= 0) drop(stale, 'main moved');
  const left = line.findIndex((c) => c.riders.some((p) => !labelled.has(p.number)));
  if (left >= 0) drop(left, 'a PR got off');
  if (judge(labelled)) return true;
  for (const p of open) if (firsts.has(p.number)) step(p);
  // One that lands by hand closes the line while its check runs, and for a moment before and after, in which its session
  // takes the last car in or moves main. A session that does neither holds no one.
  const aboard = new Set(line.flatMap((c) => c.riders.map((p) => p.sha)));
  const leads = open.some((p) => firsts.has(p.number) && has(p, LAND) && !aboard.has(p.head.sha) && !waits.has(p.head.sha));
  const hand = byHand.find((p) => {
    const run = runOf(p.head.sha, CAR);
    if (run && run.status !== 'completed') return true;
    if (leads && !firsts.has(p.number)) return false; // one that goes first boards before it
    const what = `${p.head.sha} ${run ? 'done' : line.at(-1)?.sha || 'main'}`;
    if (!since.has(what)) since.set(what, Date.now());
    return Date.now() - since.get(what) < HOLD;
  });
  if (!hand && !line.length && rest(!labelled.size)) return true;
  if (!hand && !labelled.size && !line.length) return false;
  if (hand) {
    // It holds the last car, or main when there is none: its whole check, which only this token may start. Its session
    // reads the answer (land.mjs).
    if (!asked.has(hand.head.sha) && !runOf(hand.head.sha, CAR)) {
      git('fetch', '--quiet', 'origin', hand.head.sha);
      if (putRight(hand.head.sha) !== hand.head.sha) {
        unlabel(hand.number, BY_HAND);
        stop({ number: hand.number, sha: hand.head.sha }, 'a commit is not by wowlegend: `land.mjs go` puts it right, in the copy main has');
        return true;
      }
      const old = older({ number: hand.number, sha: hand.head.sha }); // its session may run a land.mjs that does not ask
      if (old) {
        unlabel(hand.number, BY_HAND);
        stop({ number: hand.number, sha: hand.head.sha }, old.why, old.more);
        return true;
      }
      const tail = line.at(-1)?.sha || 'origin/main';
      // The same files as main count too: that is main with its history put right (24 Dec 2026), checked before it takes main's place.
      if (tryGit('merge-base', '--is-ancestor', tail, hand.head.sha) !== null || tryGit('diff', '--quiet', tail, hand.head.sha) !== null) {
        log(`#${hand.number} lands from its session: its check is started`);
        dispatch('ci.yml', hand.head.ref);
        asked.add(hand.head.sha);
      }
    }
    return true;
  }
  const go = ready(labelled);
  if (!go.length || line.length >= CARS || (line.length && Date.now() - departed < GAP && !go.some((p) => seats.has(p.number)))) return true;
  git('fetch', '--quiet', 'origin', ...go.map((p) => p.sha));
  // GitHub can still list a PR that landed seconds ago.
  const fresh = go.filter((p) => tryGit('merge-base', '--is-ancestor', p.sha, 'origin/main') === null);
  fresh.sort((a, b) => seats.has(a.number) - seats.has(b.number));
  if (firsts.size) git('fetch', '--quiet', 'origin', ...firsts.values());
  const lead = fresh.find((p) => firsts.has(p.number));
  if (lead && depart([lead])) return true;
  for (let i = fresh.length; i--; ) {
    const f = gives(fresh[i]);
    if (f) tell(fresh.splice(i, 1)[0], `gives way to #${f}, which goes first`);
  }
  // One whose own checks still run rides apart from those that passed: a red one takes its whole car off the line.
  // The sound ones may all wait for a car ahead, and then hold no one.
  const sound = fresh.filter((p) => p.sound);
  if (!sound.length || !depart(sound)) depart(fresh.filter((p) => !p.sound));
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
