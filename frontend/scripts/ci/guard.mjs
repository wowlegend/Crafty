#!/usr/bin/env node
/**
 * THE GUARD. full.yml calls it (guard.yml) when a spec of the whole suite failed on main: is the game broken, and which
 * landing did it? A break is live until this ends, so it runs as few specs as it can.
 *
 *   1. AN OLD BREAK is one that an earlier suite saw in the same spec, that its verdict named, and that nobody has taken back since;
 *      and a spec that crashes now is no old break when it only expected something else then. Old ones are named and left. Any
 *      other broke in the landings since the spec was last seen without it (history()).
 *   2. Those are looked for by halves in the landings since they passed. One that fails on none of them runs once more on
 *      this commit: it is the last landing's, or it is unsteady. A landing that was taken back since did none of it, but while it stood
 *      nothing could be played: what stands on it is asked without it. Where a crash still hides the answer, all that it can be are named.
 *   3. If the break is one a player cannot play past (the page threw, the world never built, the GPU context died), its
 *      landing is reverted on main through ci.yml. Where that cannot be, players get the last good game again, and where main was mended
 *      meanwhile they get that. Any other break is an expectation that moved, which the change may have meant, so it is only named.
 *      Either way: `full suite` on main's commit, and the `broke-main` label and a comment on the PR, which wakes the session that landed it.
 *
 * A full suite whose Macs tested nothing (the game did not build on them) is a break too, though its Linux machines played their share: every
 * break in what is drawn hides behind it. Its landing is looked for by building, and named the same way.
 *
 *   node scripts/ci/guard.mjs <folder with what the full suite's machines left: results.json files, and how many to expect>
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { asks, given, isSwitch, met, mirror, playable, setLive, stepBack, steppedBack, takesBack } from './live.mjs';
import { isBlind } from './full-suite.mjs';
import { REPO, api, cleared, dispatch, failedJobs, fullReports, git, ownRed, replaced, setStatus, tryGit, waitForCi } from './_gh.mjs';
import { marked, today } from '../dev/names.mjs';

export const GREEN = 'refs/full/green';
/** The last commit that every spec passed on, or null. The ref holds its id as the message of an empty commit: the token of a workflow may not
 *  point a ref at a commit with other workflows than main has by then. */
function lastGreen() {
  tryGit('fetch', '--quiet', 'origin', `+${GREEN}:${GREEN}`);
  const said = tryGit('log', '-1', '--format=%s', GREEN);
  return today(/^[0-9a-f]{40}$/.test(said) ? said : tryGit('rev-parse', '-q', '--verify', GREEN)); // until 25 Dec 2026 it was the commit itself
}
const SIGNED = 'Posted by the guard (`frontend/scripts/ci/guard.mjs`).';
/** Who the guard is on GitHub. Anybody may write a comment here that looks like one of its own. */
const MACHINE = 'github-actions[bot]';
const log = (s) => console.log(`[guard] ${s}`);

/** PURE. The failed specs of Playwright JSON reports: [{ file, titles, errors, first }], `first` the whole name of the first
 *  test that failed, or of the first that says the game cannot be played: that one is asked again on other commits. */
export function failedSpecs(reports) {
  const out = new Map();
  const walk = (suite, file, path) => {
    for (const s of suite.suites || []) walk(s, s.file || file, [...path, s.title]);
    for (const spec of suite.specs || []) {
      if (spec.ok) continue;
      const row = out.get(spec.file || file) || { file: spec.file || file, titles: [], errors: '', first: [...path, spec.title].join(' ') };
      row.titles.push(spec.title);
      const errors = (spec.tests || []).flatMap((t) => t.results || []).flatMap((r) => r.errors || []).map((e) => `${e.message || ''}\n`).join('');
      if (unplayable(errors) && !unplayable(row.errors)) row.first = [...path, spec.title].join(' ');
      row.errors += errors;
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

/** PURE. The spec files of these reports in which the game could not be played. */
export const crashes = (reports) => new Set(failedSpecs(reports).filter((f) => unplayable(f.errors)).map((f) => f.file));

/** PURE. The specs a suite's verdict names after these words. */
const named = (verdict, words) => [...(verdict?.description || '').matchAll(new RegExp(`(?:${words})([\\w-]+(?:, [\\w-]+)*)`, 'g'))].flatMap((m) => m[1].split(', '));

/** What a verdict says of a landing whose break is gone, with the commit from which on it is: first, since a status cuts the end off. */
const BACK = 'reverted in', PAST = 'not reverted, main is past it at';

/** PURE. For a failed spec, since when: { since: sha }, the newest earlier commit known to be without this break, or { old: true }
 *  when it is an old one (the header says which that is). `before` are the suites before, the newest first; `crash` whether the game cannot be
 *  played in it now; `holds` gives a short id whole when the head has that commit.
 *  - Without the break: it passed there (or did when the guard asked again), or it fails for another reason than a crash and this
 *    is one (`known`: that failure is still there), or a landing that broke it was gone from there on. Nobody may have
 *    played that last one, so `gone` is the answer for when it fails there too.
 *  - A crash there says nothing of an expectation that fails now, whatever its verdict says.
 *  - A red run whose verdict does not name it was never judged, or did not come to it. Taken for an old break it would never be
 *    looked for, so the run before is asked. So is it after "still": whether that break is gone, the verdict that found it says. */
export function history(file, before, crash = false, holds = () => null) {
  const name = file.replace('.spec.js', '');
  let still = false;
  for (const [i, { sha, ran, crashed, verdict }] of before.entries()) {
    if (!ran.has(file)) continue;
    const other = !ran.get(file) && crash && !crashed?.has(file);
    if (ran.get(file) || other || named(verdict, 'unsteady: ').includes(name)) return still ? { old: true } : { since: sha, ...(other && { known: true }) };
    if (verdict?.state !== 'failure') continue;
    const hid = !crash && crashed?.has(file);
    if (!hid && named(verdict, 'broke the game \\(|broke ').includes(name)) return { old: true };
    const left = [...verdict.description.matchAll(new RegExp(`broke the game, (?:${BACK}|${PAST}) (\\w+) \\(([^)]*)`, 'g'))].map((m) => ({ at: m[1], names: m[2].split(', ') }));
    // One landing that throws breaks more specs than the guard asks about or a status can name.
    const gone = left.findLast((l) => l.names.includes(name)) ?? (crashed?.has(file) ? left.at(-1) : undefined);
    if (gone) {
      const since = holds(gone.at);
      return since ? { since, gone: history(file, before.slice(i + 1), crash, holds) } : { old: true };
    }
    // A list of old ones that the status cut short may have named it.
    const cut = verdict.description.length >= 138 && /(cannot be played|still failing): [\w, -]*$/.test(verdict.description);
    still ||= !hid && (cut || named(verdict, 'cannot be played: |still failing: ').includes(name));
  }
  return still ? { old: true } : { since: null };
}

/** PURE. Whether these errors say the game cannot be played, rather than that a test expected something else. A spec that saw it says it in the first of these
 *  words (tests/e2e/_boot.js UNPLAYABLE). */
export const unplayable = (errors) => /CANNOT BE PLAYED:|pageerror:|page crashed|Target crashed|SETUP: (bootDev|the world never built)|context lost|Maximum update depth/i.test(errors);

const who = (u) => (u.pr ? `#${u.pr}` : u.after.slice(0, 10));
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
    if (at === green) break;
    if (a.after !== at) continue;
    pushes.unshift({ before: a.before, after: a.after });
    at = a.before;
  }
  return at === green ? pushes : null;
}
const PUSHES = `repos/${REPO}/activity?ref=refs/heads/main&per_page=100`;
let page = null, week = null;
/** main's pushes from one commit to another, or null when neither began one in a week. The first page holds a hundred, which was six hours on 24 Dec
 *  2026: the rest is read only when that does not go back far enough. */
function pushes(from, head) {
  if (!from) return null;
  return landings(page ??= api(PUSHES), from, head) ?? landings(week ??= api(`${PUSHES}&time_period=week`, '--paginate', '--slurp').flat(), from, head);
}

/** PURE. Split a push into the PRs it carried. `commits` are the push's, oldest first: { sha, parent, subject }, `parent` the
 *  first one. The train's cars are a chain of `Land #n` merges from the old main; what is left after it is a landing made by
 *  hand, which may have taken cars in on its way. */
export function split({ before, after }, commits) {
  const units = [], undoes = commits.map((c) => takesBack(c.subject)).find(Boolean);
  let from = before;
  for (const { sha, parent, subject } of commits) {
    if (parent === from && isSwitch(subject)) { from = sha; continue; } // live.mjs's: nobody's change
    const pr = /^Land #(\d+)/.exec(subject)?.[1];
    if (!pr || parent !== from) continue;
    units.push({ before: from, after: sha, pr: Number(pr) });
    from = sha;
  }
  if (from !== after) units.push({ before: from, after, pr: null, ...(undoes && { undoes }) });
  return units;
}
/** PURE. A line of landings, each that was taken back with `gone`, the place in the line of what did it, and that one with `sound`: nobody's change. */
export function undone(line) {
  for (const [i, u] of line.entries()) {
    const was = u.undoes && line.slice(0, i).findLast((v) => !v.gone && (u.undoes === `#${v.pr}` || v.after.startsWith(u.undoes)));
    if (was) { was.gone = i; u.sound = true; }
  }
  return line;
}
/** PURE. The landings that place `i` in the line stands on and that were taken back after it. */
export const under = (line, i) => line.filter((u, k) => k <= i && u.gone > i);

/** PURE, given `ask`. Look for the landing that broke each of these specs, by halves, every spec whose range holds the commit at once: two breaks are two
 *  landings' as often as one's. Each has `lo` and `hi`, the first and the last it can be, and gets them as narrow as they go, with `seen` when it
 *  failed on one that was asked. `ask(i, files)` says of the main that landing `i` left which are `bad` there and which are `hidden`: it cannot be told. Those
 *  lie together, from the break that hides them to its end, so both sides of them are halved: twice as many commits at most. */
export function search(specs, ask) {
  const next = ({ lo, hi, a, b }) => (a === undefined ? (lo < hi ? (lo + hi) >> 1 : -1) : lo < a ? (lo + a - 1) >> 1 : b + 1 < hi ? (b + hi) >> 1 : -1);
  for (let s; (s = specs.find((f) => next(f) >= 0)); ) {
    const i = next(s), asked = specs.filter((f) => f.lo <= i && i < f.hi && !(f.a <= i && i <= f.b));
    const { bad, hidden } = ask(i, asked.map((f) => f.file));
    for (const f of asked) {
      if (hidden.includes(f.file)) { f.a = Math.min(f.a ?? i, i); f.b = Math.max(f.b ?? i, i); continue; }
      if (bad.includes(f.file)) { f.hi = i; f.seen = true; } else f.lo = i + 1;
      if (f.a >= f.hi || f.b < f.lo) f.a = f.b = undefined;
    }
  }
}
/** The PRs one push of main carried. */
export const carried = (push) => split(push, git('rev-list', '--topo-order', '--reverse', '--no-commit-header', '--format=%H%x09%P%x09%s', `${push.before}..${push.after}`).split('\n').filter(Boolean)
  .map((l) => l.split('\t')).map(([sha, parents, subject]) => ({ sha, parent: parents.split(' ')[0], subject })));

const top = () => git('rev-parse', '--show-toplevel');
const tree = resolve('..', '..', 'guard-tree');
let at = null, packed = null;
/** Take a landing out of what is checked out in `dir`: git's own answer. */
function takeOut(unit, dir) {
  // Not through sh(), which trims: a patch that ends on a blank context line would be corrupt.
  const patch = execFileSync('git', ['diff', '--binary', unit.after, unit.before], { cwd: top(), maxBuffer: 1 << 30 });
  return spawnSync('git', ['apply', '--3way', '--index'], { cwd: dir, input: patch, encoding: 'utf8' });
}
/** Stand a second worktree on `sha`, without the landings `out` that it holds, with its own dependencies and browsers. False when those do not come out;
 *  throws when it cannot at all: that is no verdict. */
function stand(sha, out = []) {
  const what = [sha, ...out.map((u) => u.after)].join(' ');
  if (at === what) return true;
  at = null;
  if (!existsSync(tree)) git('worktree', 'add', '--quiet', '--force', '--detach', tree, sha);
  else git('-C', tree, 'checkout', '--quiet', '--force', '--detach', sha);
  if (out.toReversed().some((u) => takeOut(u, tree).status !== 0)) return false;
  const packs = git('-C', tree, 'ls-files', '-s', '--', 'frontend/package.json', 'frontend/package-lock.json');
  if (packs !== packed) {
    packed = null;
    for (const [cmd, ...args] of [['npm', 'install', '--no-audit', '--no-fund'], ['npx', 'playwright', 'install', 'chromium']]) {
      if (spawnSync(cmd, args, { cwd: join(tree, 'frontend'), stdio: 'inherit' }).status !== 0) throw new Error(`${cmd} ${args[0]} failed on ${sha.slice(0, 10)}`);
    }
    packed = packs;
  }
  at = what;
  return true;
}

// Of each failed spec only the first test that failed is asked about: a spec can hold ten that take half a minute each.
const first = new Map();
// The specs in which the game cannot be played: another failure of theirs is another landing's.
const stops = new Set();
const quote = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** PURE. Which of the files are broken by this report, those in `crash` only by a crash. A test the commit does not have passes: nothing
 *  was broken there yet. */
export function broke(files, report, crash = new Set()) {
  const ran = verdicts([report]), crashed = crashes([report]);
  return files.filter((f) => (ran.has(f) ? !ran.get(f) && (!crash.has(f) || crashed.has(f)) : died(report)));
}
const died = (report) => (report.errors || []).some((e) => !/No tests found/.test(e.message || ''));
/** PURE. Which of the files crashed in this report though it is something else that fails in them on the head: whether that did here cannot be told. */
function hides(files, report, crash = new Set()) {
  const ran = verdicts([report]), crashed = crashes([report]);
  return files.filter((f) => !crash.has(f) && (ran.has(f) ? crashed.has(f) : died(report)));
}

const has = (sha, file) => tryGit('cat-file', '-e', `${sha}:frontend/tests/e2e/${file}`) !== null;
/** Which of these specs fail on a commit, without the landings `out`, as they do on the head, run together: `bad`, and `hidden`, those of
 *  which that cannot be told. */
function ask(sha, files, { crash = stops, out: without = [] } = {}) {
  // What was taken back may have taken a spec away.
  const could = files.filter((f) => has(sha, f) || without.some((u) => has(u.before, f)));
  if (!could.length) return { bad: [], hidden: [] };
  if (!stand(sha, without)) {
    log(`${sha.slice(0, 10)} cannot be had without ${without.map(who).join(' and ')}`);
    return { bad: [], hidden: could };
  }
  const there = could.filter((f) => existsSync(join(tree, 'frontend/tests/e2e', f)));
  if (!there.length) return { bad: [], hidden: [] };
  const out = join(mkdtempSync(join(tmpdir(), 'guard-')), 'results.json');
  spawnSync('npx', ['playwright', 'test', ...there.map((f) => `tests/e2e/${f}`), '--grep', there.map((f) => quote(first.get(f))).join('|'), '--retries=1', '--reporter=line,json'], { cwd: join(tree, 'frontend'), stdio: 'inherit', env: { ...process.env, PLAYWRIGHT_JSON_OUTPUT_NAME: out } });
  const report = JSON.parse(readFileSync(out, 'utf8')), hidden = hides(there, report, crash), bad = broke(there, report, crash).filter((f) => !hidden.includes(f));
  log(`on ${sha.slice(0, 10)}${without.map((u) => ` without ${who(u)}`).join('')}: ${there.map((f) => `${f} ${hidden.includes(f) ? 'crashes' : bad.includes(f) ? 'fails' : 'passes'}`).join(', ')}`);
  return { bad, hidden };
}
/** Which of them fail there, by a crash or not. */
const failing = (...on) => { const { bad, hidden } = ask(...on); return [...bad, ...hidden]; };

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

/** The Macs of the full suite tested nothing. When the game does not build on one, say so on main, tell the PR whose landing did it, and
 *  answer true. `others` is what else there is to say when Linux machines played, or null when none did. */
function untested(head, error, others, say) {
  if (builds(head)) return others === null && (say('failure', 'the full suite tested nothing: its machines stopped before the game ran, though it builds'), true);
  const drew = ({ sha, ran }) => [...ran.keys()].some((f) => !isBlind(tryGit('show', `${sha}:frontend/tests/e2e/${f}`) || ''));
  const from = earlier(head).find(drew)?.sha ?? lastGreen();
  const line = pushes(from, head)?.flatMap(carried);
  // Where the last good one does not build here either it is this machine, or npm: no landing did that.
  if (!line?.length || !builds(from)) return say('failure', `NOTHING IS TESTED: the game does not build on a Mac, and no landing to look in${others ?? ''}`), true;
  const unit = firstBad(line, builds);
  const pr = unit.pr ?? api(`repos/${REPO}/commits/${unit.after}/pulls`)[0]?.number;
  say('failure', `NOTHING IS TESTED since ${pr ? `#${pr}` : unit.after.slice(0, 10)}: the game does not build on a Mac${others ?? ''}`);
  if (!pr) return true;
  const said = 'The full suite cannot build the game since this landing';
  if (api(`repos/${REPO}/issues/${pr}/comments?per_page=100`).some((c) => c.user?.login === MACHINE && c.body.startsWith(said))) return true;
  api(`repos/${REPO}/issues/${pr}/labels`, '-X', 'POST', '-f', 'labels[]=broke-main');
  const why = error.replace(/\u001b\[[0-9;]*m/g, '').replace(/\/Users\/\S*?\/frontend\//g, '').trim().split('\n').slice(0, 12).join('\n');
  api(`repos/${REPO}/issues/${pr}/comments`, '-X', 'POST', '-f', `body=${said}, so no landing after it is tested. Fix this before anything else.\n\n\`\`\`\n${why}\n\`\`\`\n\nIt builds on Linux: the full suite runs on a Mac, whose disk ignores capitals. ${SIGNED}`);
  return true;
}

/** What the full suites before this one said, the newest first: [{ sha, ran: Map(file, ok), verdict }], back to the fourth with a
 *  verdict. */
function earlier(head) {
  const runs = api(`repos/${REPO}/actions/workflows/full.yml/runs?branch=main&status=completed&per_page=40`).workflow_runs
    .filter((r) => !replaced(r) && r.head_sha !== head)
    .map((r) => ({ id: r.id, said: r.head_sha, sha: today(r.head_sha) })).filter((r) => r.sha !== head && tryGit('merge-base', '--is-ancestor', r.sha, head) !== null);
  const out = [];
  for (const run of runs) {
    const reports = fullReports(run.id), ran = verdicts(reports);
    if (!ran.size) continue; // one that tested nothing says nothing
    out.push({ sha: run.sha, ran, crashed: crashes(reports), verdict: api(`repos/${REPO}/commits/${run.said}/status`).statuses.find((s) => s.context === 'full suite') });
    if (out.filter((r) => r.verdict).length === 4) break;
  }
  return out;
}

/** Mark a commit good, unless a later one already is: a newer full suite can finish while the guard works. */
function setGreen(sha) {
  const last = lastGreen();
  if (last && tryGit('merge-base', '--is-ancestor', sha, last) !== null) return;
  git('push', '--quiet', '--force', 'origin', `${git('commit-tree', git('hash-object', '-t', 'tree', '/dev/null'), '-m', sha)}:${GREEN}`);
}

/** PURE. The PR comment: what broke, with each spec's first error, since which landings: one, when it could be told. */
export function report(text, broken, since, undo = null) {
  const lines = broken.map((b) => `- \`${b.file}\` (${b.titles.join('; ')}): ${b.errors.replace(/\u001b\[[0-9;]*m/g, '').trim().split('\n')[0].slice(0, 300)}`);
  const back = undo ? ['', `To bring it back: on a new branch from main, \`git revert ${undo.slice(0, 10)}\`, then fix it. Merging main into the old branch takes the change out of it.`] : [];
  return [`${text}.`, ...back, '', `These specs passed before ${since.length > 1 ? 'these landings' : 'this landing'} and fail since:`, ...lines, '', `Landing: ${since[0].before.slice(0, 10)}..${since.at(-1).after.slice(0, 10)}. ${SIGNED}`].join('\n');
}

const passed = 'main is past it: they pass there now', shaky = 'the specs are unsteady';
/** PURE. Why a landing blamed for these specs is not taken back, or null when it is to be. One answer each way named it, and
 *  a spec that crashes now and then gives any answer: it is asked again. `fails(sha, files)` lists those that fail there. */
export function spare(unit, files, main, fails) {
  if (fails(unit.after, files).length < files.length || fails(unit.before, files).length) return shaky;
  if (main !== unit.after && !fails(main, files).length) return passed;
  return null;
}

/** Undo one landing on main: { sha, undo }, what main is then and the commit in it that takes the change out (a second one may only
 *  send the game out), or { why } it stays, `again` when that is no fault of the revert, `past` the main that is sound with it. The train
 *  waits while the branch exists. */
async function revert(unit, files, line) {
  if (git('diff', '--name-only', unit.before, unit.after, '--', ':/.github/workflows')) return { why: 'it edits a workflow, which no workflow may undo' };
  git('fetch', '--quiet', 'origin', 'main');
  const now = git('rev-parse', 'origin/main'), k = line.indexOf(unit);
  const why = spare(unit, files, now, (sha, asked) => failing(sha, asked, { out: sha === now ? [] : under(line, sha === unit.after ? k : k - 1) }));
  if (why) return { why, past: why === passed && now };
  const branch = `land/revert-${unit.after.slice(0, 10)}`;
  let late = false;
  try {
    for (let i = 0; i < 3; i++) {
      git('fetch', '--quiet', 'origin', 'main');
      git('checkout', '--quiet', '--force', '--detach', 'origin/main');
      const applied = takeOut(unit, top());
      if (applied.status !== 0) return { why: `it does not revert cleanly: ${applied.stderr.trim().split('\n').pop()}` };
      if (tryGit('diff', '--cached', '--quiet') !== null) return { why: 'main is already without it' };
      git('commit', '--quiet', '-m', marked(`Revert ${who(unit)}: it broke the game on main`));
      const undo = git('rev-parse', 'HEAD');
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
        mirror(sha, log); // at once when that address has the broken one, by its hour when not
        return { sha, undo };
      }
    }
    return { why: late ? 'its check did not end in an hour' : 'main kept moving', again: true };
  } catch (e) {
    return { why: String(e.stderr || e.message).trim().split('\n').pop(), again: true };
  } finally {
    tryGit('push', '--quiet', 'origin', '--delete', branch);
  }
}

/** What players have is looked at beside the verdict on main, never in its way: null, or why they may have a broken game still. */
function tries(what) {
  try { return what() || null; } catch (e) { const why = String(e.stderr || e.message).trim().split('\n').pop(); log(`could not see to the game that players have: ${why}`); return `it could not be looked at (${why})`; }
}

async function main(dir) {
  // The revert is committed here, and `npm install` on a commit it stands on would turn a person's hooks on.
  git('config', 'core.hooksPath', '/dev/null');
  const head = git('rev-parse', 'HEAD');
  const say = (state, text) => { log(text); setStatus(head, state, 'full suite', text); };
  const left = existsSync(dir) ? readdirSync(dir, { recursive: true }) : [];
  const stopped = left.find((f) => /(^|\/)stopped$/.test(f));
  const error = stopped ? readFileSync(join(dir, stopped), 'utf8') : 'No Mac of the full suite got as far as the build.';
  if (!left.some((f) => f.endsWith('results.json'))) return untested(head, error, null, say);
  const want = Number(readFileSync(join(dir, left.find((f) => /(^|\/)pieces$/.test(f))), 'utf8'));
  const reports = left.filter((f) => f.endsWith('results.json')).map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')));
  const pieces = new Set(left.filter((f) => f.endsWith('results.json')).map((f) => f.split('/').at(-2))).size; // one can be played twice
  const whole = pieces === want && reports.every((r) => !r.errors?.length);
  const seen = whole ? [] : [`${pieces} of ${want} pieces reported`]; // in every verdict: live.mjs whole() reads it
  // What stops play first, and no more than the job has time for.
  const all = failedSpecs(reports).sort((a, b) => Number(unplayable(b.errors)) - Number(unplayable(a.errors)));
  const failed = all.slice(0, 8);
  for (const f of all) {
    first.set(f.file, f.first);
    if (unplayable(f.errors)) stops.add(f.file);
  }
  // What no Mac built this one cannot judge either: the next guard asks about what failed on Linux.
  const dark = pieces < want && (stopped || !left.some((f) => /^results-mac.*results\.json$/.test(f)));
  if (dark && untested(head, error, all.length ? `; not every spec was judged: ${names(all)}` : '', say)) return;
  if (!failed.length) {
    if (!whole) return say('failure', `${seen[0]}, and none named a failed spec`);
    // A machine that came late and played nothing can still end red, on an upload that timed out.
    setGreen(head);
    return say('success', 'every spec passed');
  }
  log(`failed on ${head.slice(0, 10)}: ${names(all)}`);
  const green = lastGreen();
  if (green && tryGit('merge-base', '--is-ancestor', head, green) !== null) return say('success', `main passed since, at ${green.slice(0, 10)}; failed here: ${names(all)}`);
  const before = earlier(head);
  const within = (a, b) => tryGit('merge-base', '--is-ancestor', a, b) !== null;
  const holds = (id) => { const now = today(id); return within(now, head) ? git('rev-parse', now) : null; };
  for (const f of all) Object.assign(f, history(f.file, before, stops.has(f.file), holds));
  for (let one; (one = failed.find((f) => f.gone)); ) {
    const from = one.since, asked = failed.filter((f) => f.gone && f.since === from);
    const { bad, hidden } = ask(from, asked.map((f) => f.file));
    for (const f of asked) {
      const was = f.gone;
      f.gone = undefined;
      if (bad.includes(f.file)) Object.assign(f, was, { seen: true, until: from });
      else if (hidden.includes(f.file)) Object.assign(f, was);
      else f.passes = from === head; // the very commit: it is unsteady
    }
  }
  const old = all.filter((f) => f.old);
  const fresh = failed.filter((f) => !f.old);
  // An old one is named and left, but players may have it still: GitHub did not take the game of before, or the train sent a later one while that guard played.
  const stuck = failed.filter((f) => f.old && stops.has(f.file)).map((f) => f.file), had = stuck.length && green && given();
  if (had && !steppedBack(had) && !within(had, green)) tries(() => { if (failing(had, stuck).length && !failing(green, stuck).length) stepBack(green, had, log); });
  if (!fresh.length) return say('failure', summary(seen, old));
  // The landings since each one passed, or since all did for one that no suite has played: where that is not there yet nothing runs. The longest
  // range holds them all.
  for (const f of fresh) f.range = f.passes ? null : pushes(f.since ?? green, head);
  const line = undone(fresh.flatMap((f) => (f.range ? [f.range] : [])).sort((a, b) => b.length - a.length)[0]?.flatMap(carried) ?? []);
  for (const f of fresh) {
    f.lo = f.range?.length ? line.filter((u) => within(u.after, f.range[0].before)).length : line.length;
    f.hi = (f.until ? line.filter((u) => within(u.after, f.until)).length : line.length) - 1; // main's tip is no landing: a car ends in the switch
  }
  search(fresh, (i, files) => ask(line[i].after, files, { out: under(line, i) }));
  // One that failed on no commit so far is blamed on the last landing, or it is unsteady: only that one is asked on the head.
  const unseen = fresh.filter((f) => !f.seen && !f.passes).map((f) => f.file);
  const bad = unseen.length ? failing(head, unseen) : [];
  const broken = fresh.filter((f) => f.seen || bad.includes(f.file));
  // It crashed, and does not crash again. What it failed by before that it still does.
  const calm = fresh.filter((f) => !broken.includes(f) && stops.has(f.file));
  for (const f of calm) f.errors = '';
  old.push(...calm.filter((f) => f.known));
  if (!broken.length) {
    const loose = fresh.filter((f) => !old.includes(f));
    if (!whole || all.length > failed.length) return say('failure', summary([...seen, `not every spec was judged: ${names(all.filter((f) => !old.includes(f)))}`], old));
    // One that fails otherwise now is another break: the next suite finds it by that.
    const lame = calm.filter((f) => !f.known).map((f) => f.file);
    if (lame.length && failing(head, lame, { crash: new Set() }).length) return say('failure', summary([`broke, and no landing to look in: ${names(loose)}`], old));
    if (old.length) return say('failure', `${summary([], old)}${loose.length ? `; unsteady: ${names(loose)}` : ''}`);
    setGreen(head);
    return say('success', `nothing broke; unsteady: ${names(fresh)}`);
  }
  const said = [];
  let mended = false;
  const could = (f) => line.slice(f.lo, f.hi + 1).filter((u) => !u.gone && !u.sound);
  for (const mine of [...Map.groupBy(broken, (f) => could(f).map((u) => u.after).join()).values()].sort((a, b) => b[0].lo - a[0].lo)) {
    const units = could(mine[0]), worst = mine.filter((b) => unplayable(b.errors));
    if (!units.length) { said.push(`broke${worst.length ? ' the game' : ''}, and no landing to look in: ${names(mine)}`); continue; }
    for (const u of units) u.pr ??= api(`repos/${REPO}/commits/${u.after}/pulls`)[0]?.number ?? null;
    const whose = units.length < 2 ? who(units[0]) : units.length < 4 ? `one of ${units.map(who).join(', ')}` : `one of the ${units.length} landings ${who(units[0])} to ${who(units.at(-1))}`;
    let text = `${whose} broke ${names(mine)}: fix the game or the spec`;
    let undo = null, stays = worst.length > 0, sound = null;
    if (worst.length && units.length > 1) text = `${whose} broke the game (${names(mine)}), not reverted: which one cannot be told`;
    else if (worst.length) {
      const { why, again, past, sha, undo: id } = await revert(units[0], worst.map((b) => b.file), line);
      undo = id;
      mended ||= !why;
      stays = !!why && why !== shaky;
      sound = past;
      // "Not reverted yet" is no old break to history(), so the next guard tries again.
      if (!why || past) text = `${whose} broke the game, ${why ? PAST : BACK} ${(sha ?? past).slice(0, 10)} (${names(mine)})`;
      else text = again ? `${whose} broke the game, not reverted yet (${names(mine)}): ${why}` : `${whose} broke the game (${names(mine)}), not reverted: ${why}`;
    }
    // Main keeps it, or keeps players waiting for its hour with the mend, which is no reason for them to: when what they have is broken by it they get
    // main where that is mended, or else the last game that every spec passed.
    let back = '';
    const still = stays && tries(() => {
      const files = worst.map((b) => b.file), served = given();
      if (!served || !within(units[0].after, served) || !failing(served, files).length) return null;
      if (sound && cleared(sound)) { mirror(sound, log, { urgent: true }); return null; }
      if (!green || within(units[0].after, green)) return null;
      if (failing(green, files).length) return 'the last good one cannot be played either by now';
      const why = stepBack(green, served, log);
      if (!why) back = `; till it is mended, players at crafty.neondrop.gg have the game of ${green.slice(0, 10)} again`;
      return why;
    });
    if (still) { back = `; players at crafty.neondrop.gg STILL HAVE IT: ${still}`; text += '; PLAYERS STILL HAVE IT'; }
    said.push(text);
    for (const { pr } of units.filter((u) => u.pr)) {
      // The comment is what wakes the session that watches the PR. Once for each spec, and when it is taken back: a break still open is
      // found again next run.
      const told = api(`repos/${REPO}/issues/${pr}/comments?per_page=100`).filter((c) => c.user?.login === MACHINE && c.body.endsWith(SIGNED)).map((c) => c.body).join('\n');
      if (!undo && mine.every((f) => told.includes(`\n- \`${f.file}\` (`))) continue;
      api(`repos/${REPO}/issues/${pr}/labels`, '-X', 'POST', '-f', 'labels[]=broke-main');
      api(`repos/${REPO}/issues/${pr}/comments`, '-X', 'POST', '-f', `body=${report(`${text}${back}`, mine, units, undo)}`);
    }
  }
  say('failure', summary([...seen, ...said], old));
  if (mended) dispatch('full.yml', 'main');
}

if (import.meta.main) await main(resolve(process.argv[2]));
