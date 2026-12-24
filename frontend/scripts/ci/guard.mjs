#!/usr/bin/env node
/**
 * THE GUARD. full.yml calls it (guard.yml) when a spec of the whole suite failed on main: is the game broken, and which
 * landing did it? A break is live until this ends, so it runs as few specs as it can.
 *
 *   1. The full suites before this one say when each failed spec last passed. One that a verdict since has named is an old
 *      break, named and left. Any other broke in the landings since it passed.
 *   2. Those are looked for by halves in the landings since they passed. One that fails on none of them runs once more on
 *      this commit: it is the last landing's, or it is unsteady.
 *   3. If the break is one a player cannot play past (the page threw, the world never built, the GPU context died), its
 *      landing is reverted on main through ci.yml. Any other break is an expectation that moved, which the change may
 *      have meant, so it is only named. Either way: `full suite` on main's commit, and the `broke-main` label and a
 *      comment on the PR, which wakes the session that landed it.
 *
 * A full suite that tested nothing (the game did not build on its machines) is a break too: every other one hides behind it.
 * Its landing is looked for by building, and named the same way.
 *
 *   node scripts/ci/guard.mjs <folder with what the full suite's machines left: results.json files, and how many to expect>
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { asks, isSwitch, met, playable, setLive } from './live.mjs';
import { REPO, api, dispatch, failedJobs, fullReports, git, ownRed, setStatus, tryGit, waitForCi } from './_gh.mjs';
import { marked } from '../dev/names.mjs';

export const GREEN = 'refs/full/green';
const log = (s) => console.log(`[guard] ${s}`);

/** PURE. The failed specs of Playwright JSON reports: [{ file, titles, errors, first }], `first` the whole name of the first
 *  test that failed. */
export function failedSpecs(reports) {
  const out = new Map();
  const walk = (suite, file, path) => {
    for (const s of suite.suites || []) walk(s, s.file || file, [...path, s.title]);
    for (const spec of suite.specs || []) {
      if (spec.ok) continue;
      const row = out.get(spec.file || file) || { file: spec.file || file, titles: [], errors: '', first: [...path, spec.title].join(' ') };
      row.titles.push(spec.title);
      for (const t of spec.tests || []) for (const r of t.results || []) for (const e of r.errors || []) row.errors += `${e.message || ''}\n`;
      out.set(row.file, row);
    }
  };
  for (const r of reports) for (const s of r.suites || []) walk(s, s.file, []);
  return [...out.values()];
}

/** PURE. Every spec file a set of reports ran, and whether it passed whole: Map(file, ok). */
export function verdicts(reports) {
  const out = new Map();
  const walk = (suite, file) => {
    for (const s of suite.suites || []) walk(s, s.file || file);
    for (const spec of suite.specs || []) out.set(spec.file || file, (out.get(spec.file || file) ?? true) && spec.ok);
  };
  for (const r of reports) for (const s of r.suites || []) walk(s, s.file);
  return out;
}

/** PURE. The specs a suite's verdict names after these words. */
const named = (verdict, words) => [...(verdict?.description || '').matchAll(new RegExp(`(?:${words})([\\w-]+(?:, [\\w-]+)*)`, 'g'))].flatMap((m) => m[1].split(', '));

/** PURE. For a failed spec, since when: { since: sha }, the newest earlier run it passed in (or passed when the guard asked it
 *  again), or { old: true } when it failed in a newer one whose verdict names it. A red run without a verdict was never judged:
 *  its guard was replaced while it waited, or died. One that does not name the spec did not come to it. Taken for an old break
 *  it would never be looked for, so the run before is asked. */
export function history(file, before) {
  const name = file.replace('.spec.js', '');
  for (const { sha, ran, verdict } of before) {
    if (!ran.has(file)) continue;
    if (ran.get(file) || named(verdict, 'unsteady: ').includes(name)) return { since: sha };
    const cut = verdict?.description.length >= 138 && !verdict.description.includes('not reverted yet'); // by setStatus: it may have named it
    if (verdict?.state === 'failure' && (cut || named(verdict, 'broke the game \\(|broke |cannot be played: |still failing: ').includes(name))) return { old: true };
  }
  return { since: null };
}

/** PURE. Whether these errors say the game cannot be played, rather than that a test expected something else. */
export const unplayable = (errors) => /pageerror:|page crashed|Target crashed|SETUP: (bootDev|the world never built)|context lost|Maximum update depth/i.test(errors);

const names = (l) => l.map((f) => f.file.replace('.spec.js', '')).join(', ');
/** PURE. A suite's verdict. What stops play comes first, since a status cuts the end off, and is said again while it lasts: live.mjs
 *  holds the next version back on those words. `said` are the new breaks' sentences, `old` the specs that were known to fail. */
export function summary(said, old) {
  const worst = old.filter((f) => unplayable(f.errors)), rest = old.filter((f) => !worst.includes(f));
  return [...said, worst.length && `the game still cannot be played: ${names(worst)}`, rest.length && `still failing: ${names(rest)}`]
    .filter(Boolean).sort((a, b) => playable(a) - playable(b)).join('; ');
}

/** PURE. main's landings, oldest first, from its pushes (GitHub's activity list, newest first): { before, after }. */
export function landings(activity, green, head) {
  const pushes = [];
  let at = head;
  for (const a of activity) {
    if (a.after !== at) continue;
    pushes.unshift({ before: a.before, after: a.after });
    at = a.before;
    if (at === green) return pushes;
  }
  return null;
}

/** PURE. Split a push into the PRs it carried. `commits` are the push's, oldest first: { sha, parent, subject }, `parent` the
 *  first one. The train's cars are a chain of `Land #n` merges from the old main; what is left after it is a landing made by
 *  hand, which may have taken cars in on its way. */
export function split({ before, after }, commits) {
  const units = [];
  let from = before;
  for (const { sha, parent, subject } of commits) {
    if (parent === from && isSwitch(subject)) { from = sha; continue; } // live.mjs's: nobody's change
    const pr = /^Land #(\d+)/.exec(subject)?.[1];
    if (!pr || parent !== from) continue;
    units.push({ before: from, after: sha, pr: Number(pr) });
    from = sha;
  }
  if (from !== after) units.push({ before: from, after, pr: null });
  return units;
}
/** The PRs one push of main carried. */
export const carried = (push) => split(push, git('rev-list', '--topo-order', '--reverse', '--no-commit-header', '--format=%H%x09%P%x09%s', `${push.before}..${push.after}`).split('\n').filter(Boolean)
  .map((l) => l.split('\t')).map(([sha, parents, subject]) => ({ sha, parent: parents.split(' ')[0], subject })));

const top = () => git('rev-parse', '--show-toplevel');
const tree = resolve('..', '..', 'guard-tree');
let at = null;
/** Stand a second worktree on `sha` with its own dependencies and browsers. Throws when it cannot: that is no verdict. */
function stand(sha) {
  if (at === sha) return;
  const last = at;
  if (!existsSync(tree)) git('worktree', 'add', '--quiet', '--force', '--detach', tree, sha);
  else git('-C', tree, 'checkout', '--quiet', '--force', '--detach', sha);
  at = null;
  if (last && tryGit('diff', '--quiet', last, sha, '--', ':/frontend/package.json', ':/frontend/package-lock.json') !== null) { at = sha; return; } // the same packages
  for (const [cmd, ...args] of [['npm', 'install', '--no-audit', '--no-fund'], ['npx', 'playwright', 'install', 'chromium', 'webkit']]) {
    if (spawnSync(cmd, args, { cwd: join(tree, 'frontend'), stdio: 'inherit' }).status !== 0) throw new Error(`${cmd} ${args[0]} failed on ${sha.slice(0, 10)}`);
  }
  at = sha;
}

// Of each failed spec only the first test that failed is asked about: a spec can hold ten that take half a minute each.
const first = new Map();
const quote = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** PURE. Which of the files are broken by this report. A test the commit does not have passes: nothing was broken there yet. */
export function broke(files, report) {
  const ran = verdicts([report]);
  const died = (report.errors || []).some((e) => !/No tests found/.test(e.message || ''));
  return files.filter((f) => (ran.has(f) ? !ran.get(f) : died));
}

/** Which of these specs fail on a commit, run together. */
function failing(sha, files) {
  stand(sha);
  const there = files.filter((f) => tryGit('cat-file', '-e', `${sha}:frontend/tests/e2e/${f}`) !== null);
  if (!there.length) return [];
  const out = join(mkdtempSync(join(tmpdir(), 'guard-')), 'results.json');
  spawnSync('npx', ['playwright', 'test', ...there.map((f) => `tests/e2e/${f}`), '--grep', there.map((f) => quote(first.get(f))).join('|'), '--retries=1', '--reporter=line,json'], { cwd: join(tree, 'frontend'), stdio: 'inherit', env: { ...process.env, PLAYWRIGHT_JSON_OUTPUT_NAME: out } });
  const bad = broke(there, JSON.parse(readFileSync(out, 'utf8')));
  log(`on ${sha.slice(0, 10)}: ${there.map((f) => `${f} ${bad.includes(f) ? 'fails' : 'passes'}`).join(', ')}`);
  return bad;
}

/** Whether the game builds on a commit, on this machine: a Mac's disk ignores capitals, which the landing's Linux does not. */
function builds(sha) {
  let ok = false;
  try {
    stand(sha);
    ok = spawnSync('npx', ['vite', 'build', '--mode', 'e2e', '--logLevel', 'warn'], { cwd: join(tree, 'frontend'), stdio: 'inherit' }).status === 0;
  } catch (e) { log(e.message); }
  log(`${sha.slice(0, 10)} ${ok ? 'builds' : 'does not build'}`);
  return ok;
}

/** PURE. The first of these landings after which `ok` is false, when it is false after the last one. */
export function firstBad(line, ok) {
  let lo = 0;
  for (let hi = line.length - 1; lo < hi; ) {
    const mid = (lo + hi) >> 1;
    if (ok(line[mid].after)) lo = mid + 1; else hi = mid;
  }
  return line[lo];
}

/** The full suite tested nothing. Say so on main, and tell the PR whose landing did it. */
function untested(head, error, say) {
  if (builds(head)) return say('failure', 'the full suite tested nothing: its machines stopped before the game ran, though it builds');
  const from = earlier(head)[0]?.sha;
  const line = from && landings(api(`repos/${REPO}/activity?ref=refs/heads/main&per_page=100`), from, head)?.flatMap(carried);
  if (!line) return say('failure', 'NOTHING IS TESTED: the game does not build on a Mac, and no landing to look in');
  const unit = firstBad(line, builds);
  const pr = unit.pr ?? api(`repos/${REPO}/commits/${unit.after}/pulls`)[0]?.number;
  say('failure', `NOTHING IS TESTED since ${pr ? `#${pr}` : unit.after.slice(0, 10)}: the game does not build on a Mac`);
  if (!pr) return;
  const said = 'The full suite cannot build the game since this landing';
  if (api(`repos/${REPO}/issues/${pr}/comments?per_page=100`).some((c) => c.body.startsWith(said))) return;
  api(`repos/${REPO}/issues/${pr}/labels`, '-X', 'POST', '-f', 'labels[]=broke-main');
  const why = error.replace(/\u001b\[[0-9;]*m/g, '').replace(/\/Users\/\S*?\/frontend\//g, '').trim().split('\n').slice(0, 12).join('\n');
  api(`repos/${REPO}/issues/${pr}/comments`, '-X', 'POST', '-f', `body=${said}, so no landing after it is tested. Fix this before anything else.\n\n\`\`\`\n${why}\n\`\`\`\n\nIt builds on Linux: the full suite runs on a Mac, whose disk ignores capitals. Posted by the guard (\`frontend/scripts/ci/guard.mjs\`).`);
}

/** What the full suites before this one said, the newest first: [{ sha, ran: Map(file, ok), verdict }], back to the fourth with a
 *  verdict. */
function earlier(head) {
  const runs = api(`repos/${REPO}/actions/workflows/full.yml/runs?branch=main&status=completed&per_page=40`).workflow_runs
    .filter((r) => ['success', 'failure'].includes(r.conclusion) && r.head_sha !== head && tryGit('merge-base', '--is-ancestor', r.head_sha, head) !== null);
  const out = [];
  for (const run of runs) {
    const ran = verdicts(fullReports(run.id));
    if (!ran.size) continue; // one that tested nothing says nothing
    out.push({ sha: run.head_sha, ran, verdict: api(`repos/${REPO}/commits/${run.head_sha}/status`).statuses.find((s) => s.context === 'full suite') });
    if (out.filter((r) => r.verdict).length === 4) break;
  }
  return out;
}

/** Mark a commit good, unless a later one already is: a newer full suite can finish while the guard works. */
function setGreen(sha) {
  git('fetch', '--quiet', 'origin', `+${GREEN}:${GREEN}`);
  if (tryGit('merge-base', '--is-ancestor', sha, GREEN) === null) git('push', '--quiet', '--force', 'origin', `${sha}:${GREEN}`);
}

/** PURE. The PR comment: what broke, with each spec's first error. */
export function report(text, broken, unit, undo = null) {
  const lines = broken.map((b) => `- \`${b.file}\` (${b.titles.join('; ')}): ${b.errors.replace(/\u001b\[[0-9;]*m/g, '').trim().split('\n')[0].slice(0, 300)}`);
  const back = undo ? ['', `To bring it back: on a new branch from main, \`git revert ${undo.slice(0, 10)}\`, then fix it. Merging main into the old branch takes the change out of it.`] : [];
  return [`${text}.`, ...back, '', 'These specs passed before this landing and fail since:', ...lines, '', `Landing: ${unit.before.slice(0, 10)}..${unit.after.slice(0, 10)}. Posted by the guard (\`frontend/scripts/ci/guard.mjs\`).`].join('\n');
}

/** PURE. Why a landing blamed for these specs is not taken back, or null when it is to be. One answer each way named it, and
 *  a spec that crashes now and then gives any answer: it is asked again. `fails(sha, files)` lists those that fail there. */
export function spare(unit, files, main, fails) {
  if (fails(unit.after, files).length < files.length || fails(unit.before, files).length) return 'the specs are unsteady';
  if (main !== unit.after && !fails(main, files).length) return 'main is past it: they pass there now';
  return null;
}

/** Undo one landing on main: { sha } of the revert, or { why } it stays, `again` when that is no fault of the revert. The train waits
 *  while the branch exists. */
async function revert(unit, files) {
  if (git('diff', '--name-only', unit.before, unit.after, '--', ':/.github/workflows')) return { why: 'it edits a workflow, which no workflow may undo' };
  git('fetch', '--quiet', 'origin', 'main');
  const why = spare(unit, files, git('rev-parse', 'origin/main'), failing);
  if (why) return { why };
  const branch = `land/revert-${unit.after.slice(0, 10)}`;
  let late = false;
  try {
    for (let i = 0; i < 3; i++) {
      git('fetch', '--quiet', 'origin', 'main');
      git('checkout', '--quiet', '--force', '--detach', 'origin/main');
      // Not through sh(), which trims: a patch that ends on a blank context line would be corrupt.
      const patch = execFileSync('git', ['diff', '--binary', unit.after, unit.before], { cwd: top(), maxBuffer: 1 << 30 });
      const applied = spawnSync('git', ['apply', '--3way', '--index'], { cwd: top(), input: patch, encoding: 'utf8' });
      if (applied.status !== 0) return { why: `it does not revert cleanly: ${applied.stderr.trim().split('\n').pop()}` };
      if (tryGit('diff', '--cached', '--quiet') !== null) return { why: 'main is already without it' };
      git('commit', '--quiet', '-m', marked(`Revert ${unit.pr ? `#${unit.pr}` : unit.after.slice(0, 10)}: it broke the game on main`));
      // What is kept back of the day's deployments is for this. A landing nobody has met yet goes without one. Asked at each try:
      // a version that is sent after this moves main, and the push below fails.
      const live = await met(unit.after);
      setLive(live);
      const sha = git('rev-parse', 'HEAD');
      git('push', '--quiet', '--force', 'origin', `${sha}:refs/heads/${branch}`);
      dispatch('ci.yml', branch);
      const word = await waitForCi(sha, { minutes: 20, restart: () => dispatch('ci.yml', branch) });
      if (word === 'failure') return { why: `the revert is red: ${failedJobs(sha)}`, again: !ownRed(sha) };
      late = !word; // no machine was free: once more, on main as it is by then
      if (late) continue;
      if (tryGit('push', '--quiet', 'origin', `${sha}:refs/heads/main`) !== null) {
        if (live) asks(sha);
        return { sha };
      }
    }
    return { why: late ? 'its check did not end in an hour' : 'main kept moving', again: true };
  } catch (e) {
    return { why: String(e.stderr || e.message).trim().split('\n').pop(), again: true };
  } finally {
    tryGit('push', '--quiet', 'origin', '--delete', branch);
  }
}

async function main(dir) {
  const head = git('rev-parse', 'HEAD');
  const say = (state, text) => { log(text); setStatus(head, state, 'full suite', text); };
  const left = existsSync(dir) ? readdirSync(dir, { recursive: true }) : [];
  if (!left.some((f) => f.endsWith('results.json'))) {
    const stopped = left.find((f) => /(^|\/)stopped$/.test(f));
    return untested(head, stopped ? readFileSync(join(dir, stopped), 'utf8') : 'No machine of the full suite got as far as the build.', say);
  }
  const want = Number(readFileSync(join(dir, left.find((f) => /(^|\/)pieces$/.test(f))), 'utf8'));
  const reports = left.filter((f) => f.endsWith('results.json')).map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')));
  const pieces = new Set(left.filter((f) => f.endsWith('results.json')).map((f) => f.split('/').at(-2))).size; // one can be played twice
  const whole = pieces === want && reports.every((r) => !r.errors?.length);
  // What stops play first, and no more than the job has time for.
  const all = failedSpecs(reports).sort((a, b) => Number(unplayable(b.errors)) - Number(unplayable(a.errors)));
  const failed = all.slice(0, 8);
  for (const f of all) first.set(f.file, f.first);
  if (!failed.length) {
    if (!whole) return say('failure', `${pieces} of ${want} pieces reported, and none named a failed spec`);
    // A machine that came late and played nothing can still end red, on an upload that timed out.
    setGreen(head);
    return say('success', 'every spec passed');
  }
  log(`failed on ${head.slice(0, 10)}: ${names(all)}`);
  tryGit('fetch', '--quiet', 'origin', `+${GREEN}:${GREEN}`);
  const green = tryGit('rev-parse', '-q', '--verify', GREEN);
  if (green && tryGit('merge-base', '--is-ancestor', head, green) !== null) return say('success', `main passed since, at ${green.slice(0, 10)}; failed here: ${names(all)}`);
  const before = earlier(head);
  for (const f of all) Object.assign(f, history(f.file, before));
  const old = all.filter((f) => f.old);
  const fresh = failed.filter((f) => !f.old);
  if (!fresh.length) return say('failure', summary([], old));
  // The landings since each one passed. The longest range holds them all.
  const activity = api(`repos/${REPO}/activity?ref=refs/heads/main&per_page=100`);
  const line = [...new Set(fresh.map((f) => f.since ?? green))].map((from) => landings(activity, from, head)).filter(Boolean).sort((a, b) => b.length - a.length)[0]?.flatMap(carried);
  if (!line) return say('failure', summary([`broke${fresh.some((f) => unplayable(f.errors)) ? ' the game' : ''}, and no landing to look in: ${names(fresh)}`], old));
  for (const f of fresh) {
    f.lo = Math.max(0, line.findIndex((u) => u.before === (f.since ?? green)));
    f.hi = line.length - 1;
  }
  // By halves, every spec whose range holds the commit at once: two breaks are two landings' as often as one's.
  for (let next; (next = fresh.find((f) => f.lo < f.hi)); ) {
    const mid = (next.lo + next.hi) >> 1;
    const asked = fresh.filter((f) => f.lo <= mid && mid < f.hi);
    const down = failing(line[mid].after, asked.map((f) => f.file));
    for (const f of asked) if (down.includes(f.file)) { f.hi = mid; f.seen = true; } else f.lo = mid + 1;
  }
  // One that failed on no commit so far is blamed on the last landing, or it is unsteady: only that one is asked on the head.
  const unseen = fresh.filter((f) => !f.seen).map((f) => f.file);
  const bad = unseen.length ? failing(head, unseen) : [];
  const broken = fresh.filter((f) => f.seen || bad.includes(f.file));
  if (!broken.length) {
    if (!whole || all.length > failed.length) return say('failure', summary([`not every spec was judged (${pieces} of ${want} pieces reported): ${names(all.filter((f) => !f.old))}`], old));
    if (old.length) return say('failure', `${summary([], old)}; unsteady: ${names(fresh)}`);
    setGreen(head);
    return say('success', `nothing broke; unsteady: ${names(fresh)}`);
  }
  const by = new Map();
  for (const f of broken) by.set(f.lo, [...(by.get(f.lo) || []), f]);
  const said = [];
  let undone = false;
  for (const [i, mine] of [...by].sort((a, b) => b[0] - a[0])) {
    const unit = line[i];
    unit.pr ??= api(`repos/${REPO}/commits/${unit.after}/pulls`)[0]?.number ?? null;
    const who = unit.pr ? `#${unit.pr}` : unit.after.slice(0, 10);
    let text = `${who} broke ${names(mine)}: fix the game or the spec`;
    let undo = null;
    const worst = mine.filter((b) => unplayable(b.errors));
    if (worst.length) {
      const { why, again, sha } = await revert(unit, worst.map((b) => b.file));
      undo = sha;
      undone ||= !why;
      // "Not reverted yet" is no old break to history(), so the next guard tries again.
      if (!why) text = `${who} broke the game (${names(mine)}): reverted`;
      else text = again ? `${who} broke the game, not reverted yet (${names(mine)}): ${why}` : `${who} broke the game (${names(mine)}), not reverted: ${why}`;
    }
    said.push(text);
    if (!unit.pr) continue;
    // The comment is what wakes the session that watches the PR. Once per PR, and when it is taken back: a break still open is
    // found again next run.
    const known = api(`repos/${REPO}/issues/${unit.pr}/labels`).some((l) => l.name === 'broke-main');
    if (known && !undo) continue;
    api(`repos/${REPO}/issues/${unit.pr}/labels`, '-X', 'POST', '-f', 'labels[]=broke-main');
    api(`repos/${REPO}/issues/${unit.pr}/comments`, '-X', 'POST', '-f', `body=${report(text, mine, unit, undo)}`);
  }
  say('failure', summary(said, old));
  if (undone) dispatch('full.yml', 'main');
}

if (import.meta.main) await main(resolve(process.argv[2]));
