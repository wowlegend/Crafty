// main in a throwaway repository, judged by the real guard.mjs and sent out by the real train.mjs: git is git, and `gh`, `npm`, `npx` and `unzip` are _rehearsalTools.cjs, which
// knows only that repository. The game is a few text files. It cannot be played while one of src/ says `throws`; a spec is one line, the file it reads and the
// words it expects there (`b.txt old`), or `throws`.
import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { EMAIL, NAME } from '../../scripts/dev/names.mjs';
import { fixtureGitWith, isolatedGitEnv } from './_isolatedGit.js';
import { lines, moves, played, text, tools } from './_rehearsalTools.cjs';

const TOOLS = join(import.meta.dirname, '_rehearsalTools.cjs'), APP = resolve(import.meta.dirname, '../..');
const PLAIN = { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' }; // no signing, nor whatever else this machine's owner likes

/** A main with these files, green. `close` it afterwards. */
export function rehearsal(files) {
  const top = mkdtempSync(join(tmpdir(), 'rehearsal-')), work = join(top, 'work'), app = join(work, 'frontend'), bin = join(top, 'bin');
  const gitIn = (at, ...a) => fixtureGitWith(at, PLAIN, ...a);
  // Its own commits run no hook. The guard's would fail on one: a person's hooks are not for it.
  const git = (...a) => gitIn(work, '-c', 'core.hooksPath=/dev/null', ...a);
  for (const d of [bin, join(work, '.githooks'), join(app, 'src'), join(app, 'tests/e2e')]) mkdirSync(d, { recursive: true });
  for (const name of Object.keys(tools)) writeFileSync(join(bin, name), `#!/bin/sh\nexec '${process.execPath}' '${TOOLS}' ${name} '${top}' "$@"\n`, { mode: 0o755 });
  for (const hook of ['pre-commit', 'pre-push', 'prepare-commit-msg']) writeFileSync(join(work, '.githooks', hook), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  gitIn(top, 'init', '-q', '--bare', '-b', 'main', 'origin.git');
  gitIn(join(top, 'origin.git'), 'config', 'core.logAllRefUpdates', 'always'); // every push, for GitHub's list of them
  git('init', '-q', '-b', 'main');
  for (const [key, value] of [['user.name', 't'], ['user.email', 't@example.com'], ['remote.origin.url', join(top, 'origin.git')], ['remote.origin.fetch', '+refs/heads/*:refs/remotes/origin/*']]) git('config', key, value);
  const env = isolatedGitEnv({ PATH: `${bin}${delimiter}${process.env.PATH}`, GITHUB_ACTIONS: 'true', GITHUB_REPOSITORY: 'a/b', TMPDIR: top, ...PLAIN });
  writeFileSync(join(top, 'nofetch.mjs'), 'globalThis.fetch = async () => { throw new Error("no network"); };');
  const run = (args, more, timeout) => spawnSync(process.execPath, ['--import', join(top, 'nofetch.mjs'), ...args], { cwd: app, encoding: 'utf8', timeout, env: { ...env, ...more } });

  const put = (change) => {
    for (const [file, words] of Object.entries(change)) {
      const at = join(app, file);
      if (words === null) rmSync(at); else { mkdirSync(dirname(at), { recursive: true }); writeFileSync(at, words); }
    }
  };
  const main = {
    git,
    close: () => rmSync(top, { recursive: true, force: true }),
    checkout() { git('fetch', '-q', 'origin', '+refs/heads/main:refs/remotes/origin/main'); git('checkout', '-q', '--force', '--detach', 'origin/main'); },
    read: (file) => text(join(app, file)),
    /** A pull request lands, null for a file it deletes: `Land #n`, and the two commits every car of the train ends in (live.mjs pair()). */
    land(n, change) {
      if (n) main.checkout();
      const commit = (words) => { git('add', '-A'); git('commit', '-q', '-m', words); };
      put(change);
      commit(`Land #${n}: x`);
      for (const [on, words] of [[true, 'Goes live from here, when a version is due'], [false, 'Not a live version']]) { writeFileSync(join(app, 'vercel.json'), `{ "main": ${on} }`); commit(words); }
      git('push', '-q', 'origin', 'HEAD:refs/heads/main');
      appendFileSync(join(top, 'statuses'), `${JSON.stringify({ sha: git('rev-parse', 'HEAD'), state: 'success', context: 'ci ok' })}\n`);
    },
    /** The train wakes and goes on until it has nothing left to do. `minute`: how long one is to it, in milliseconds. What it logged. */
    train(minute) {
      main.checkout();
      const ended = run([join(APP, 'scripts/ci/train.mjs')], { LIVE_MINUTE: String(minute), TRAIN_TICK: '0.05' });
      if (ended.status !== 0) throw new Error(`the train died: ${ended.stderr}`);
      return ended.stdout;
    },
    /** A ref of origin is main as it stands: what Vercel was asked for, or what crafty.neondrop.gg has. */
    has(ref) { main.checkout(); git('push', '-q', '--force', 'origin', `HEAD:${ref}`); },
    /** Origin refuses the next so many pushes to `ref`: a bad moment of the network. */
    refuse(ref, times) {
      writeFileSync(join(top, 'blips'), 'x'.repeat(times));
      writeFileSync(join(top, 'origin.git/hooks/update'), `#!/bin/sh\n[ "$1" = ${ref} ] && [ -s '${top}/blips' ] && { printf %s "$(cut -c2- '${top}/blips')" > '${top}/blips'; exit 1; }\nexit 0\n`, { mode: 0o755 });
    },
    /** A pull request stands open that is to land by hand, and nobody comes for it. */
    byHand(n, change = {}) { main.pull(n, change, 'land:by-hand'); },
    /** One is ready for the train. */
    ready(n, change) { main.pull(n, change, 'land'); },
    pull(n, change, label) {
      main.checkout();
      put(change);
      if (Object.keys(change).length) { git('add', '-A'); git('-c', `user.name=${NAME}`, '-c', `user.email=${EMAIL}`, 'commit', '-q', '-m', 'x'); }
      git('push', '-q', 'origin', `HEAD:refs/heads/pr-${n}`);
      const repo = { full_name: 'a/b' };
      appendFileSync(join(top, 'pulls'), `${JSON.stringify({ number: n, title: 'x', labels: [{ name: label }], head: { ref: `pr-${n}`, repo }, base: { repo } })}\n`);
    },
    /** The next so many tries of ci.yml, the shipped build does not start in time: a machine that is short of it. */
    smokeFalls: (times) => writeFileSync(join(top, 'falls'), String(times)),
    /** The commit checked out here has been through ci.yml twice, and the shipped build came up neither time. */
    redTwice: () => appendFileSync(join(top, 'ci'), `${JSON.stringify({ id: 1000, sha: git('rev-parse', 'HEAD'), tries: 2, ok: false })}\n`),
    /** land.mjs as a session calls it, on the branch checked out here. It would wait nine minutes for what does not come. */
    session: (...args) => run([join(APP, 'scripts/dev/land.mjs'), ...args], {}, 60_000),
    /** Somebody pushes to main from their own machine, past the train. */
    past(change) { main.checkout(); put(change); git('commit', '-q', '-am', 'x'); git('push', '-q', 'origin', 'HEAD:refs/heads/main'); },
    /** Every commit crafty.neondrop.gg was given, the first one first. */
    second: () => moves(top, 'refs/heads/live').map((m) => m.after),
    /** The full suite plays main as it is and the guard judges it: { says: the verdict, asked: how often it played }. `once` as in played();
     *  `cut`: a machine ran into its time limit, so that not all was played; `meanwhile`: what happens before the guard's machine is up; `minute` as
     *  the train's. */
    suite({ once, cut, meanwhile, minute } = {}) {
      main.checkout();
      const sha = git('rev-parse', 'HEAD'), id = lines(join(top, 'runs')).length + 1, left = join(top, `run-${id}`), of = join(left, 'results-mac 1');
      const report = played(app, readdirSync(join(app, 'tests/e2e')), once), whole = !cut && report.suites.every((s) => s.specs[0].ok);
      mkdirSync(join(of, '0'), { recursive: true });
      writeFileSync(join(of, 'pieces'), cut ? '2' : '1');
      writeFileSync(join(of, '0/results.json'), JSON.stringify(report));
      const before = lines(join(top, 'asked')).length;
      if (whole) {
        appendFileSync(join(top, 'statuses'), `${JSON.stringify({ sha, state: 'success', context: 'full suite', description: 'every spec passed' })}\n`);
        git('push', '-q', '--force', 'origin', `${git('commit-tree', git('hash-object', '-t', 'tree', '/dev/null'), '-m', sha)}:refs/full/green`);
      } else {
        if (meanwhile) { meanwhile(); git('checkout', '-q', '--force', '--detach', sha); }
        const ended = run([join(APP, 'scripts/ci/guard.mjs'), left], minute && { LIVE_MINUTE: String(minute) });
        if (ended.status !== 0) throw new Error(`the guard died: ${ended.stderr}`);
      }
      // As GitHub calls it: _gh.mjs cutOff.
      appendFileSync(join(top, 'runs'), `${JSON.stringify({ id, head_sha: sha, status: 'completed', conclusion: cut ? 'cancelled' : whole ? 'success' : 'failure', run_started_at: '2026-12-24T01:00:00Z', updated_at: '2026-12-24T01:31:00Z' })}\n`);
      return { says: lines(join(top, 'statuses')).findLast((s) => s.sha === sha && s.context === 'full suite').description, asked: lines(join(top, 'asked')).length - before };
    },
    /** What a pull request was told by the machines, one entry a comment. */
    told: (n) => lines(join(top, 'told')).filter((t) => t.pr === n && t.body && !t.by).map((t) => t.body),
    /** Somebody writes a comment on it. */
    writes: (by, n, body) => appendFileSync(join(top, 'told'), `${JSON.stringify({ pr: n, by, body })}\n`),
  };
  // As main's was until 24 Dec 2026: on a commit of before, it turns the hooks on.
  main.land(0, { 'package.json': JSON.stringify({ scripts: { prepare: 'git config core.hooksPath || git config core.hooksPath .githooks' } }), ...files });
  main.suite();
  return main;
}
