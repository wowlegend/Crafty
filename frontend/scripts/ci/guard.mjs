#!/usr/bin/env node
/**
 * THE GUARD. full.yml calls it (guard.yml) when a spec of the whole suite failed on main: is the game broken, and which landing did it?
 *
 *   1. Each failed spec runs once more on this commit: one that passes now is unsteady. Then on the last commit the guard
 *      passed (refs/full/green), on this same machine: one that fails there too is old. Neither is a break; both are named.
 *   2. A spec that fails here and passes there broke since. Each one bisects the landings in between for itself.
 *   3. If the break is one a player cannot play past (the page threw, the world never built, the GPU context died), its
 *      landing is reverted on main through ci.yml. Any other break is an expectation that moved, which the change may
 *      have meant, so it is only named. Either way: `full suite` on main's commit, and the `broke-main` label and a
 *      comment on the PR, which wakes the session that landed it.
 *
 *   node scripts/ci/guard.mjs <folder with the shards' results.json files> <number of shards>
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { REPO, api, dispatch, failedJobs, git, setStatus, tryGit, waitForCi } from './_gh.mjs';

export const GREEN = 'refs/full/green';
const log = (s) => console.log(`[guard] ${s}`);

/** PURE. The failed specs of Playwright JSON reports: [{ file, titles, errors }]. */
export function failedSpecs(reports) {
  const out = new Map();
  const walk = (suite, file) => {
    for (const s of suite.suites || []) walk(s, s.file || file);
    for (const spec of suite.specs || []) {
      if (spec.ok) continue;
      const row = out.get(spec.file || file) || { file: spec.file || file, titles: [], errors: '' };
      row.titles.push(spec.title);
      for (const t of spec.tests || []) for (const r of t.results || []) for (const e of r.errors || []) row.errors += `${e.message || ''}\n`;
      out.set(row.file, row);
    }
  };
  for (const r of reports) for (const s of r.suites || []) walk(s, s.file);
  return [...out.values()];
}

/** PURE. Whether these errors say the game cannot be played, rather than that a test expected something else. */
export const unplayable = (errors) => /pageerror:|page crashed|Target crashed|SETUP: (bootDev|the world never built)|context lost|Maximum update depth/i.test(errors);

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

/** Split a push the train made into the PRs it carried: each `Land #n` merge on its first-parent line. */
function split({ before, after }) {
  const line = git('rev-list', '--first-parent', '--reverse', '--format=%H %s', '--no-commit-header', `${before}..${after}`).split('\n');
  if (!line.every((l) => /^\w+ Land #\d+/.test(l))) return [{ before, after, pr: null }];
  let from = before;
  return line.map((l) => {
    const unit = { before: from, after: l.slice(0, 40), pr: Number(/#(\d+)/.exec(l)[1]) };
    from = unit.after;
    return unit;
  });
}

const top = () => git('rev-parse', '--show-toplevel');
const tree = resolve('..', '..', 'guard-tree');
let at = null;
/** Stand a second worktree on `sha` with its own dependencies and browsers. Throws when it cannot: that is no verdict. */
function stand(sha) {
  if (at === sha) return;
  if (!at) git('worktree', 'add', '--quiet', '--force', '--detach', tree, sha);
  else git('-C', tree, 'checkout', '--quiet', '--force', '--detach', sha);
  at = null;
  for (const [cmd, ...args] of [['npm', 'install', '--no-audit', '--no-fund'], ['npx', 'playwright', 'install', 'chromium', 'webkit']]) {
    if (spawnSync(cmd, args, { cwd: join(tree, 'frontend'), stdio: 'inherit' }).status !== 0) throw new Error(`${cmd} ${args[0]} failed on ${sha.slice(0, 10)}`);
  }
  at = sha;
}

/** Whether one spec passes on a commit. A spec the commit does not have passes: nothing was broken there yet. */
function passes(sha, file) {
  stand(sha);
  if (tryGit('cat-file', '-e', `${sha}:frontend/tests/e2e/${file}`) === null) return true;
  const ok = spawnSync('npx', ['playwright', 'test', `tests/e2e/${file}`, '--retries=1', '--reporter=line'], { cwd: join(tree, 'frontend'), stdio: 'inherit' }).status === 0;
  log(`${file} on ${sha.slice(0, 10)}: ${ok ? 'pass' : 'fail'}`);
  return ok;
}

/** Mark a commit good, unless a later one already is: a newer full suite can finish while the guard works. */
function setGreen(sha) {
  git('fetch', '--quiet', 'origin', `+${GREEN}:${GREEN}`);
  if (tryGit('merge-base', '--is-ancestor', sha, GREEN) === null) git('push', '--quiet', '--force', 'origin', `${sha}:${GREEN}`);
}

/** PURE. The PR comment: what broke, with each spec's first error. */
export function report(text, broken, unit) {
  const lines = broken.map((b) => `- \`${b.file}\` (${b.titles.join('; ')}): ${b.errors.replace(/\u001b\[[0-9;]*m/g, '').trim().split('\n')[0].slice(0, 300)}`);
  return [`${text}.`, '', 'These specs pass on the commit before this landing and fail on it:', ...lines, '', `Landing: ${unit.before.slice(0, 10)}..${unit.after.slice(0, 10)}. Posted by the guard (\`frontend/scripts/ci/guard.mjs\`).`].join('\n');
}

/** Undo one landing on main. Null when main is without it, else why it stays. The train waits while the branch exists. */
async function revert(unit) {
  if (git('diff', '--name-only', unit.before, unit.after, '--', ':/.github/workflows')) return 'it edits a workflow, which no workflow may undo';
  const branch = `land/revert-${unit.after.slice(0, 10)}`;
  try {
    for (let i = 0; i < 3; i++) {
      git('fetch', '--quiet', 'origin', 'main');
      git('checkout', '--quiet', '--force', '--detach', 'origin/main');
      // Not through sh(), which trims: a patch that ends on a blank context line would be corrupt.
      const patch = execFileSync('git', ['diff', '--binary', unit.after, unit.before], { cwd: top(), maxBuffer: 1 << 30 });
      const applied = spawnSync('git', ['apply', '--3way', '--index'], { cwd: top(), input: patch, encoding: 'utf8' });
      if (applied.status !== 0) return `it does not revert cleanly: ${applied.stderr.trim().split('\n').pop()}`;
      if (tryGit('diff', '--cached', '--quiet') !== null) return 'main is already without it';
      git('commit', '--quiet', '-m', `Revert ${unit.pr ? `#${unit.pr}` : unit.after.slice(0, 10)}: it broke the game on main`);
      const sha = git('rev-parse', 'HEAD');
      git('push', '--quiet', '--force', 'origin', `${sha}:refs/heads/${branch}`);
      dispatch('ci.yml', branch);
      if ((await waitForCi(sha, { restart: () => dispatch('ci.yml', branch) })) !== 'success') return `the revert is red: ${failedJobs(sha)}`;
      if (tryGit('push', '--quiet', 'origin', `${sha}:refs/heads/main`) !== null) return null;
    }
    return 'main kept moving';
  } catch (e) {
    return String(e.stderr || e.message).trim().split('\n').pop();
  } finally {
    tryGit('push', '--quiet', 'origin', '--delete', branch);
  }
}

async function main(dir, shards) {
  const head = git('rev-parse', 'HEAD');
  const say = (state, text) => { log(text); setStatus(head, state, 'full suite', text); };
  const names = (l) => l.map((f) => f.file.replace('.spec.js', '')).join(', ');
  const reports = readdirSync(dir, { recursive: true }).filter((f) => f.endsWith('results.json')).map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')));
  const whole = reports.length === shards && reports.every((r) => !r.errors?.length);
  // What stops play first, and no more than the job has time for.
  const all = failedSpecs(reports).sort((a, b) => Number(unplayable(b.errors)) - Number(unplayable(a.errors)));
  const failed = all.slice(0, 8);
  if (!failed.length) return say('failure', `${reports.length} of ${shards} shards reported, and none named a failed spec`);
  log(`failed on ${head.slice(0, 10)}: ${names(all)}`);
  if (tryGit('fetch', '--quiet', 'origin', `+${GREEN}:${GREEN}`) === null) return say('failure', `no earlier good run to compare with: ${names(all)}`);
  const green = git('rev-parse', GREEN);
  if (tryGit('merge-base', '--is-ancestor', head, green) !== null) return say('success', `main passed since, at ${green.slice(0, 10)}; failed here: ${names(all)}`);
  // Once more on this commit: one that passes now is unsteady. Then on the good one: one that fails there is old.
  const again = failed.filter((f) => !passes(head, f.file));
  if (again.length && !passes(green, 'smoke.spec.js')) return say('failure', `failing, and the last good commit cannot be run to compare: ${names(again)}`);
  const broken = again.filter((f) => passes(green, f.file));
  if (!broken.length) {
    if (!whole || all.length > failed.length) return say('failure', `not every spec was judged (${reports.length} of ${shards} shards reported): ${names(all)}`);
    setGreen(head);
    return say('success', `nothing new broke; unsteady or old: ${names(all)}`);
  }
  const line = landings(api(`repos/${REPO}/activity?ref=refs/heads/main&per_page=100`), green, head)?.flatMap(split);
  if (!line) return say('failure', `broke since ${green.slice(0, 10)}: ${names(broken)}`);
  // Each spec finds its own landing: two breaks in one range are two landings' as often as one's.
  const by = new Map();
  for (const b of broken) {
    let [lo, hi] = [0, line.length - 1];
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (passes(line[mid].after, b.file)) lo = mid + 1; else hi = mid;
    }
    by.set(lo, [...(by.get(lo) || []), b]);
  }
  const said = [];
  let undone = false;
  for (const [i, mine] of [...by].sort((a, b) => b[0] - a[0])) {
    const unit = line[i];
    unit.pr ??= api(`repos/${REPO}/commits/${unit.after}/pulls`)[0]?.number ?? null;
    const who = unit.pr ? `#${unit.pr}` : unit.after.slice(0, 10);
    let text = `${who} broke ${names(mine)}: fix the game or the spec`;
    if (mine.some((b) => unplayable(b.errors))) {
      const why = await revert(unit);
      undone ||= !why;
      text = why ? `${who} broke the game (${names(mine)}), not reverted: ${why}` : `${who} broke the game (${names(mine)}): reverted`;
    }
    said.push(text);
    if (!unit.pr) continue;
    // The comment is what wakes the session that watches the PR. Once per PR: a break still open is found again next run.
    const known = api(`repos/${REPO}/issues/${unit.pr}/labels`).some((l) => l.name === 'broke-main');
    if (known) continue;
    api(`repos/${REPO}/issues/${unit.pr}/labels`, '-X', 'POST', '-f', 'labels[]=broke-main');
    api(`repos/${REPO}/issues/${unit.pr}/comments`, '-X', 'POST', '-f', `body=${report(text, mine, unit)}`);
  }
  say('failure', said.join('; '));
  if (undone) for (const wf of ['full.yml', 'look.yml']) dispatch(wf, 'main');
}

if (import.meta.main) await main(resolve(process.argv[2]), Number(process.argv[3] || 3));
