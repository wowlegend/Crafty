#!/usr/bin/env node
/**
 * THE GUARD. full.yml runs it on main when a spec of the whole suite failed: is the game broken, and which landing did it?
 *
 *   1. The failed specs are run on the last commit the guard passed (refs/full/green), on this same machine. One that
 *      fails there too is old or unsteady, not a break: it is named and that is all.
 *   2. A spec that passes there broke since. The landings in between are bisected with it.
 *   3. If the break is one a player cannot play past (the page threw, the world never built, the GPU context died), the
 *      landing is reverted on main through ci.yml. Any other break is an expectation that moved, which the change may
 *      have meant, so it is only named. Either way: `full suite` on main's commit, and the `broke-main` label and a
 *      comment on the PR, which wakes the session that landed it.
 *
 *   node scripts/ci/guard.mjs <folder with the shards' results.json files>
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { REPO, api, dispatch, failedJobs, git, setStatus, sh, tryGit, waitForCi } from './_gh.mjs';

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

const tree = resolve('..', '..', 'guard-tree');
/** Run specs on another commit. True when every one passed. */
function passes(sha, files) {
  if (!tryGit('-C', tree, 'rev-parse', 'HEAD')) git('worktree', 'add', '--quiet', '--detach', tree, sha);
  git('-C', tree, 'checkout', '--quiet', '--force', '--detach', sha);
  const app = join(tree, 'frontend');
  const run = (cmd, args) => spawnSync(cmd, args, { cwd: app, stdio: 'inherit' }).status === 0;
  if (!run('npm', ['install', '--no-audit', '--no-fund'])) return false;
  const present = files.filter((f) => tryGit('cat-file', '-e', `${sha}:frontend/tests/e2e/${f}`) !== null);
  if (!present.length) return true;
  const ok = run('npx', ['playwright', 'test', ...present.map((f) => `tests/e2e/${f}`), '--retries=1', '--reporter=line']);
  log(`${present.join(' ')} on ${sha.slice(0, 10)}: ${ok ? 'pass' : 'fail'}`);
  return ok;
}

/** PURE. The PR comment: what broke, with each spec's first error. */
export function report(text, broken, unit) {
  const lines = broken.map((b) => `- \`${b.file}\` (${b.titles.join('; ')}): ${b.errors.replace(/\u001b\[[0-9;]*m/g, '').trim().split('\n')[0].slice(0, 300)}`);
  return [`${text}.`, '', 'These specs pass on the commit before this landing and fail on it:', ...lines, '', `Landing: ${unit.before.slice(0, 10)}..${unit.after.slice(0, 10)}. Posted by the guard (\`frontend/scripts/ci/guard.mjs\`).`].join('\n');
}

const setGreen = (sha) => git('push', '--quiet', '--force', 'origin', `${sha}:${GREEN}`);

async function revert(unit) {
  for (let i = 0; i < 3; i++) {
    git('fetch', '--quiet', 'origin', 'main');
    git('checkout', '--quiet', '--force', '--detach', 'origin/main');
    const patch = sh('git', ['diff', '--binary', unit.after, unit.before], { cwd: git('rev-parse', '--show-toplevel') });
    const applied = spawnSync('git', ['apply', '--3way', '--index'], { cwd: git('rev-parse', '--show-toplevel'), input: `${patch}\n`, encoding: 'utf8' });
    if (applied.status !== 0) return `it does not revert cleanly: ${applied.stderr.trim().split('\n').pop()}`;
    git('commit', '--quiet', '-m', `Revert ${unit.pr ? `#${unit.pr}` : unit.after.slice(0, 10)}: it broke the game on main`);
    const sha = git('rev-parse', 'HEAD');
    const branch = `land/revert-${unit.after.slice(0, 10)}`;
    git('push', '--quiet', '--force', 'origin', `${sha}:refs/heads/${branch}`);
    dispatch('ci.yml', branch);
    if ((await waitForCi(sha)) !== 'success') return `the revert is red: ${failedJobs(sha)}`;
    if (tryGit('push', '--quiet', 'origin', `${sha}:refs/heads/main`) !== null) {
      tryGit('push', '--quiet', 'origin', `:refs/heads/${branch}`);
      return null;
    }
  }
  return 'main kept moving';
}

async function main(dir) {
  const head = git('rev-parse', 'HEAD');
  const say = (state, text) => { log(text); setStatus(head, state, 'full suite', text); };
  const reports = readdirSync(dir, { recursive: true }).filter((f) => f.endsWith('results.json')).map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')));
  const failed = failedSpecs(reports);
  if (!failed.length) return say('failure', 'a shard died before it reported a failed spec');
  const names = (l) => l.map((f) => f.file.replace('.spec.js', '')).join(', ');
  log(`failed on ${head.slice(0, 10)}: ${names(failed)}`);
  if (tryGit('fetch', '--quiet', 'origin', `${GREEN}:${GREEN}`) === null) return say('failure', `no earlier green run to compare: ${names(failed)}`);
  const green = git('rev-parse', GREEN);
  const broken = failed.filter((f) => passes(green, [f.file]));
  if (!broken.length) {
    setGreen(head);
    return say('success', `nothing new broke; unsteady or old: ${names(failed)}`);
  }
  const line = landings(api(`repos/${REPO}/activity?ref=refs/heads/main&per_page=100`), green, head)?.flatMap(split);
  if (!line) return say('failure', `broke since ${green.slice(0, 10)}: ${names(broken)}`);
  let [lo, hi] = [0, line.length - 1];
  const files = broken.map((b) => b.file);
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (passes(line[mid].after, files)) lo = mid + 1; else hi = mid;
  }
  const unit = line[lo];
  const pr = unit.pr ?? api(`repos/${REPO}/commits/${unit.after}/pulls`)[0]?.number ?? null;
  const who = pr ? `#${pr}` : unit.after.slice(0, 10);
  if (pr) api(`repos/${REPO}/issues/${pr}/labels`, '-X', 'POST', '-f', 'labels[]=broke-main');
  let text = `${who} broke ${names(broken)}: fix the game or the spec`;
  if (broken.some((b) => unplayable(b.errors))) {
    const why = await revert({ ...unit, pr });
    text = why ? `${who} broke the game (${names(broken)}) and was not reverted: ${why}` : `${who} broke the game (${names(broken)}): reverted`;
  }
  say('failure', text);
  // The comment is what wakes the session that watches the PR.
  if (pr) api(`repos/${REPO}/issues/${pr}/comments`, '-X', 'POST', '-f', `body=${report(text, broken, unit)}`);
}

if (import.meta.main) await main(resolve(process.argv[2]));
