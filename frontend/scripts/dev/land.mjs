#!/usr/bin/env node
/**
 * LAND. Say a PR is ready and the train takes it: .github/workflows/land.yml merges every ready PR onto main together,
 * checks the result once (ci.yml, about five minutes) and moves main. No lock, no queue to poll. LANDED IS NOT LIVE: main
 * goes live once an hour at most (../ci/live.mjs). `go` and `status` say which commit the live address serves.
 *
 *   node scripts/dev/land.mjs go [--wait]   this branch's PR is ready. --wait polls up to 9 minutes in the one call:
 *                                           exit 0 landed, 1 stopped (it prints why), 3 still riding: call it again
 *   ... go --first                          for a rewrite of many files: it rides alone and before the others, and a PR that
 *                                           changes the same lines waits until it landed. Say it before you merge main.
 *   ... go --now                            only for a fix to a live game that cannot be played: live as it lands
 *   node scripts/dev/land.mjs status        what is waiting, what was stopped and why, and whether main is healthy
 *
 * A stopped PR did not land: it conflicts, it is red, or it takes out what others have just landed (../ci/undone.mjs). Merge origin/main into the branch, fix it, push, `go` again.
 * Merge main yourself only for that: the train does it for every rider.
 *
 * A PR that edits .github/workflows is landed from here, because GitHub lets no workflow push such a commit: `go --wait`
 * merges the last car on the line (or main), pushes, reads its `ci ok` and fast-forwards main.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { api, ciRuns, ciVerdict, cut, cutOff, failedJobs, git, jobs, notes, ownRed, replaced, sh, sleep, tryGit } from '../ci/_gh.mjs';
import { given, HOME, isSwitch, ledger, liveCommit, next, setLive, SITE, standing, steppedBack, turn, unlisted } from '../ci/live.mjs';
import { mergeRegistry, REGISTRY } from '../ci/registry-merge.mjs';
import { takesOut } from '../ci/undone.mjs';
import { putRight, setNames, today } from './names.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const REPO = 'wowlegend/Crafty';
const LAND = 'land';
const STOPPED = 'land:stopped';
const BY_HAND = 'land:by-hand';
const FIRST = 'land:first';
const NOW = 'land:now';

const open = () => api(`repos/${REPO}/pulls?state=open&base=main&per_page=100`);
const has = (pr, name) => pr.labels.some((l) => l.name === name);
const statusOf = (sha, context) => api(`repos/${REPO}/commits/${sha}/status`).statuses.find((s) => s.context === context) || null;
const unlabel = (n, name) => { try { sh('gh', ['api', '-X', 'DELETE', `repos/${REPO}/issues/${n}/labels/${encodeURIComponent(name)}`]); } catch { /* not on it */ } };

/** main's health as the full suite last said it, with what it is running now. */
export function health() {
  const runs = api(`repos/${REPO}/actions/workflows/full.yml/runs?branch=main&per_page=20`).workflow_runs;
  const now = runs.find((r) => r.status === 'in_progress');
  let going = now ? ` (running on ${now.head_sha.slice(0, 10)})` : '';
  for (const r of runs) {
    if (r.status !== 'completed' || replaced(r)) continue;
    const s = statusOf(r.head_sha, 'full suite');
    if (s) return `full suite  ${s.state === 'success' ? 'good' : 'BROKEN'} at ${r.head_sha.slice(0, 10)}: ${s.description}${going}`;
    if (r.conclusion === 'failure' || cutOff(r)) going = `; ${r.conclusion === 'failure' ? 'RED' : 'CUT OFF by its time limit'} at ${r.head_sha.slice(0, 10)}, not judged yet${going}`;
  }
  return `full suite  no verdict yet${going}`;
}

/** What the last speed run on main said (scripts/perf/speed.mjs). */
function speed() {
  let runs = [];
  try { runs = api(`repos/${REPO}/actions/workflows/speed.yml/runs?branch=main&status=completed&per_page=10`).workflow_runs; } catch { /* not on main yet */ }
  let since = '';
  for (const r of runs) {
    if (replaced(r)) continue;
    const s = statusOf(r.head_sha, 'speed');
    if (s) return `speed       ${{ success: 'good', failure: 'SLOWER', error: 'NOT TIMED' }[s.state] ?? s.state} at ${r.head_sha.slice(0, 10)}: ${s.description}${since}`;
    if (cutOff(r)) since = `; CUT OFF by its time limit at ${r.head_sha.slice(0, 10)}${since}`;
  }
  return `speed       no verdict yet${since}`;
}

/** What else plays or looks at main after a landing, and what orient calls it. */
const WATCHERS = [['robot.yml', 'robots'], ['pictures.yml', 'pictures'], ['phone.yml', 'iPhone'], ['browsers.yml', 'browsers']];
/** What its last run on main that ended says, and of a red one what stopped it, by the titles its own `::error` lines have. */
function watcher([file, name]) {
  const says = name.padEnd(12);
  let run = null, titles = [];
  try {
    run = api(`repos/${REPO}/actions/workflows/${file}/runs?branch=main&status=completed&per_page=20`).workflow_runs.find((r) => ['success', 'failure', 'timed_out'].includes(r.conclusion) || cutOff(r));
    if (!run) return `${says}no verdict yet`;
    if (run.conclusion === 'success') return `${says}good at ${run.head_sha.slice(0, 10)}`;
    titles = jobs(run).filter((j) => j.conclusion !== 'success' && j.conclusion !== 'skipped').flatMap((j) => {
      const said = notes(j), own = said.filter((a) => a.title).map((a) => a.title);
      return own.length ? own : [`${j.name}: ${cut(j, said) ? 'stopped at its time limit' : j.conclusion}`];
    });
  } catch (e) { if (!run) return `${says}cannot be read: ${e.message.split('\n')[0]}`; }
  return `${says}RED at ${run.head_sha.slice(0, 10)}: ${[...new Set(titles)].slice(0, 4).join('; ') || run.html_url}`;
}

/** What the live address serves, read from the page itself, and whether `sha` is in it. */
export async function liveLine(sha = 'origin/main') {
  const live = today(await liveCommit());
  if (!live) return `live        ${SITE} does not say which commit it is, or cannot be reached from here`;
  git('fetch', '--quiet', 'origin', 'main');
  given(); // a game that was stepped back to is no commit of main
  const since = tryGit('log', '--first-parent', '--format=%s', `${live}..origin/main`);
  if (since === null) return `live        ${live.slice(0, 10)}, which this clone does not have: git fetch --unshallow`;
  const behind = since.split('\n').filter((s) => s && !isSwitch(s)).length;
  const has = tryGit('merge-base', '--is-ancestor', sha, live) !== null;
  const back = steppedBack(live);
  const said = `live        ${live.slice(0, 10)}: ${back ? `${back}, since main's could not be played. ` : ''}`;
  if (has || !behind) return said + (sha === 'origin/main' ? 'all of main' : 'this landing is LIVE');
  const clock = (ms) => `${new Date(ms).toISOString().slice(11, 16)} UTC`;
  const not = `${said}${sha === 'origin/main' ? 'main' : 'this landing'} is NOT live yet, main is ${behind} ahead. `;
  if (HOME === 'cloudflare') {
    const { asked, at, next: from } = turn();
    const how = asked && standing(tryGit('merge-base', '--is-ancestor', asked, live) !== null, Date.now() - at);
    const now = { building: `Cloudflare builds ${asked?.slice(0, 10)} since ${clock(at)}. `, missing: `Cloudflare has NOT BUILT ${asked?.slice(0, 10)}, on the branch live since ${clock(at)}. ` }[how] ?? '';
    const when = from > Date.now() ? `from ${clock(from)}` : 'with the next landing, or once no car is on the line';
    return `${not}${now}The next version goes out ${when}${ledger().good ? '' : ', once the full suite or the guard calls main good: it cannot be played'}`;
  }
  const books = ledger(), at = next(books);
  const no = books.refused ? `Vercel REFUSED ${books.asked.slice(0, 10)} at ${clock(books.refused)}: ${books.why}. ` : '';
  const when = at > Date.now() ? `the next version goes out from ${clock(at)}` : 'the next goes out with the next car that lands, or once no car is on the line';
  return `${not}${no}${when[0].toUpperCase()}${when.slice(1)}${books.good ? '' : ', six hours after the last, because the full suite says the game cannot be played'}`;
}

/** Whether the version players have was built without its first programs. Cloudflare's builder writes them anew, where nobody reads the log. */
async function lacks() {
  try {
    const none = unlisted(Buffer.from(await (await fetch(`${SITE}first-programs.bin`, { cache: 'no-store', signal: AbortSignal.timeout(10_000) })).arrayBuffer()));
    return none.length ? [`            built WITHOUT its first programs at ${none.join(', ')}: a first visit there waits seconds longer (scripts/assets/first-programs.mjs)`] : [];
  } catch { return []; }
}

/** What the train's last run died of, or nothing: while it crashes no PR boards and nothing goes live. */
function crashed() {
  const last = api(`repos/${REPO}/actions/workflows/land.yml/runs?per_page=30`).workflow_runs.find((r) => r.status === 'in_progress' || ['success', 'failure', 'timed_out'].includes(r.conclusion) || cutOff(r));
  return !last || last.status === 'in_progress' || last.conclusion === 'success' ? [] : [`train       CRASHED at ${last.updated_at.slice(11, 16)} UTC, so nothing lands: ${last.html_url}`];
}

/** The landing lines `orient` prints. */
export function landingLines() {
  const prs = open();
  const riding = prs.filter((p) => has(p, LAND));
  return [
    ...crashed(),
    `landing     ${riding.length ? `on the train: ${riding.map((p) => `#${p.number}`).join(' ')}` : 'nothing waiting'}`,
    ...prs.filter((p) => has(p, STOPPED)).map((p) => `            #${p.number} stopped: ${statusOf(p.head.sha, 'landing')?.description || 'no reason recorded'}`),
    health(),
    speed(),
    ...WATCHERS.map(watcher),
  ];
}

function mine() {
  const branch = git('rev-parse', '--abbrev-ref', 'HEAD');
  const pr = open().find((p) => p.head.ref === branch && p.head.repo?.full_name === p.base.repo.full_name); // not a fork's of the same name
  if (!pr) throw new Error(`no open PR has head ${branch}: open one first`);
  git('fetch', '--quiet', 'origin', 'main', branch);
  // The branch as git has it: the API can lag a push by some seconds.
  if (git('rev-parse', 'HEAD') !== git('rev-parse', `origin/${branch}`)) throw new Error('HEAD is not what the PR has on GitHub: push first');
  return { ...pr, head: { ...pr.head, sha: git('rev-parse', 'HEAD') } };
}

const holds = (ref, sha = 'HEAD') => tryGit('merge-base', '--is-ancestor', ref, sha) !== null;

/** Merge main, or the train's last car, into this branch, the registry row by row. False on a conflict, which it takes back. */
function take(ref) {
  const ours = git('rev-parse', 'HEAD');
  const base = git('merge-base', ours, ref);
  if (tryGit('merge', '--no-ff', '--no-commit', ref) === null) {
    tryGit('merge', '--abort');
    return false;
  }
  const at = (ref) => tryGit('show', `${ref}:${REGISTRY}`) || '';
  writeFileSync(join(ROOT, REGISTRY), mergeRegistry(at(base), at(ours), at(ref)));
  execFileSync('git', ['add', REGISTRY], { cwd: ROOT });
  git('commit', '--quiet', '-m', "Merge remote-tracking branch 'origin/main'");
  return true;
}

/** The train's last car as it stands on GitHub, or main when none is on the line. */
function tail() {
  const cars = git('ls-remote', 'origin', 'refs/heads/land/car-*').split('\n').filter(Boolean).map((l) => l.split('\t'));
  git('fetch', '--quiet', 'origin', 'main', ...cars.map(([, ref]) => ref));
  const n = (ref) => Number(ref.split('-').pop());
  return { ref: cars.sort((a, b) => n(b[1]) - n(a[1]))[0]?.[0] || 'origin/main', cars: cars.map(([sha]) => sha) };
}

/** What a session committed on the merge that took a car in behind `own`: { at, since }, that merge with its switch, and a line for each commit after it. */
function onCar(own, car) {
  const line = git('log', '--first-parent', '--reverse', '--format=%H%x09%P%x09%h %s', `${own}..HEAD`).split('\n').map((l) => l.split('\t'));
  let i = line.findIndex(([, parents]) => parents.endsWith(` ${car}`));
  while (i >= 0 && line[i + 1] && isSwitch(line[i + 1][2].slice(line[i + 1][2].indexOf(' ') + 1))) i++;
  return { at: line[i]?.[0] ?? own, since: line.slice(i + 1).map(([, , said]) => said) };
}

/** The landing of a PR that edits a workflow, checked behind the cars on the line and not after them. Same exit codes as
 *  `go --wait`. */
async function byHand(pr, until) {
  // No car leaves while the label is on; it comes off when this one lands or is red.
  api(`repos/${REPO}/issues/${pr.number}/labels`, '-X', 'POST', '-f', `labels[]=${BY_HAND}`);
  const push = (...how) => git('push', '--quiet', ...how, 'origin', 'HEAD');
  setLive(false); // a branch that took a live version in would deploy again
  let sha = git('rev-parse', 'HEAD');
  // The car this branch took and that has not landed, and the branch before it. Kept in git: a call can end in between. Under refs/worktree/,
  // which each worktree has for itself: beside it another session may land by hand too.
  const noted = (name) => tryGit('rev-parse', '-q', '--verify', `refs/worktree/land/${name}`) ?? tryGit('rev-parse', '-q', '--verify', `refs/land/${name}`); // where they were till 25 Dec 2026
  let behind = noted('behind'), own = noted('own');
  if (!behind || !holds(behind) || !holds(own)) { behind = null; own = sha; }
  let again = null;
  for (; Date.now() < until; await sleep(15_000)) {
    const { ref, cars } = tail();
    if (behind && holds(behind, 'origin/main')) { behind = null; own = sha; }
    if (behind && !cars.includes(behind)) {
      // It was red: back to this branch without it. Only the merge may be lost by that, and a session can have mended its own fault on top between two calls.
      const { at, since } = onCar(own, behind);
      if (since.length) {
        unlabel(pr.number, BY_HAND);
        console.log(`the car ahead was red and is gone, and this stands on it:\n${since.join('\n')}\nTake it along without the car, then go --wait again:\n  git rebase --onto ${own.slice(0, 10)} ${at.slice(0, 10)} && git push --force-with-lease`);
        return 1;
      }
      git('reset', '--quiet', '--keep', own);
      push(`--force-with-lease=${pr.head.ref}:${sha}`);
      sha = own;
      behind = null;
    }
    if (!holds(ref)) {
      if (take(ref)) {
        setLive(false);
        sha = git('rev-parse', 'HEAD');
        if (ref === 'origin/main') own = sha;
        else {
          behind = ref;
          git('update-ref', 'refs/worktree/land/behind', behind);
          git('update-ref', 'refs/worktree/land/own', own);
        }
        push();
      } else if (ref === 'origin/main') throw new Error('main conflicts with this branch: merge origin/main, resolve, commit, push, go again');
      continue; // a conflict with a car waits until that one landed or is gone
    }
    const v = ciVerdict(sha);
    if (v === 'failure' && !ownRed(sha, true)) {
      const run = ciRuns(sha)[0];
      if (run.run_attempt === 1) { // once, whichever call of this asked for it; GitHub can list the first try a moment longer
        if (again !== sha) {
          console.log(`a machine may have let it down (${failedJobs(sha)}): running that once more`);
          api(`repos/${REPO}/actions/runs/${run.id}/rerun-failed-jobs`, '-X', 'POST');
          again = sha;
        }
        continue;
      }
    }
    if (v === 'failure' && behind) continue; // the car ahead may be the cause: it says so itself in a moment
    if (v === 'failure') return unlabel(pr.number, BY_HAND), console.log(`red: ${failedJobs(sha)}`), 1;
    if (v !== 'success') continue;
    git('push', '--quiet', 'origin', `${sha}:main`);
    unlabel(pr.number, BY_HAND);
    return console.log(`landed #${pr.number}: main is ${sha.slice(0, 10)}\n${await liveLine(sha)}`), 0;
  }
  return console.log(`#${pr.number} at ${sha.slice(0, 10)}: ${ciRuns(sha)[0]?.status || 'no run yet'}. Call go --wait again`), 3;
}

async function go(wait, first, now) {
  const until = Date.now() + 9 * 60_000;
  setNames();
  const pr = mine();
  const right = putRight(pr.head.sha);
  if (right !== pr.head.sha) {
    git('push', '--quiet', `--force-with-lease=refs/heads/${pr.head.ref}:${pr.head.sha}`, 'origin', `${right}:refs/heads/${pr.head.ref}`);
    // The same files, so nothing in the working tree moves. After the push: one that failed would leave this clone on commits nobody has.
    git('update-ref', '-m', 'land: wowlegend\'s name', 'HEAD', right, pr.head.sha);
    console.log(`this branch's commits carry wowlegend's name now: it is at ${right.slice(0, 10)}, the same files`);
    pr.head.sha = right;
  }
  let old = null;
  try { old = takesOut('origin/main', 'HEAD'); } catch (e) { console.log(`whether this branch takes out newer work cannot be told: ${String(e.stderr || e.message).trim().split('\n').pop()}`); }
  if (old) return console.log(`stopped: this branch ${old.why}\n\n${old.more}`), 1;
  for (const [asked, label] of [[first, FIRST], [now, NOW]]) if (asked && !has(pr, label)) api(`repos/${REPO}/issues/${pr.number}/labels`, '-X', 'POST', '-f', `labels[]=${label}`);
  if (git('diff', '--name-only', `origin/main...HEAD`, '--', ':/.github/workflows')) {
    if (!wait) return console.log('this PR edits a workflow, so it lands from here: run go --wait'), 1;
    if (now) console.log('it goes live by its hour all the same, since it edits a workflow: land what mends the game in a PR of its own');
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
    if (now.merged) return console.log(`landed #${pr.number}\n${await liveLine(pr.head.sha)}\n${health()}`), 0;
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
    if (cmd === 'status') console.log([...landingLines(), await liveLine(), ...await lacks()].join('\n'));
    else if (cmd === 'go') process.exitCode = await go(rest.includes('--wait'), rest.includes('--first'), rest.includes('--now'));
    else if (/^(--)?help$/.test(cmd)) console.log(readFileSync(import.meta.filename, 'utf8').match(/\/\*\*\n([\s\S]*?)\n \*\//)[1].replace(/^ \* ?/gm, ''));
    else throw new Error(`unknown command ${cmd}: land.mjs help`);
  } catch (e) {
    console.error(`land: ${String(e.stderr || e.message).trim()}`);
    process.exitCode = 1;
  }
}
