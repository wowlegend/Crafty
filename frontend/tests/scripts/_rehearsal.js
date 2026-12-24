// main in a throwaway repository, judged by the real guard.mjs: git is git, and `gh`, `npm`, `npx` and `unzip` are this file, which knows only that
// repository. The game is a few text files. It cannot be played while one of src/ says `throws`; a spec is one line, the file it reads and the
// words it expects there (`b.txt old`), or `throws`.
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fixtureGit, isolatedGitEnv } from './_isolatedGit.js';

const HERE = import.meta.filename, APP = resolve(import.meta.dirname, '../..');
const PAGE = 6; // pushes to a page of GitHub's list, which holds a hundred
const text = (file) => (existsSync(file) ? readFileSync(file, 'utf8') : '');
const lines = (file) => text(file).split('\n').filter(Boolean).map((l) => JSON.parse(l));

/** What Playwright would report of these spec files in the game that stands in `app`. `once`: { spec: error } for one that ends otherwise. */
function played(app, specs, once = {}) {
  const thrown = readdirSync(join(app, 'src')).some((f) => text(join(app, 'src', f)) === 'throws');
  const error = (spec) => {
    const [file, ...want] = text(join(app, 'tests/e2e', spec)).split(' ');
    if (once[spec[0]] || thrown || file === 'throws') return 'pageerror: boom';
    const is = text(join(app, 'src', file));
    return is === want.join(' ') ? '' : `expect("${is}").toBe("${want.join(' ')}")`;
  };
  return { suites: specs.filter((s) => existsSync(join(app, 'tests/e2e', s))).map((file) => ({ file, title: file, specs: [{ file, title: 'plays', ok: !error(file), tests: [{ results: [{ errors: error(file) ? [{ message: error(file) }] : [] }] }] }] })) };
}

const tools = {
  npm: () => execFileSync('sh', ['-c', JSON.parse(text('package.json')).scripts.prepare], { stdio: 'ignore' }),
  npx(top, [what, , ...args]) {
    if (what !== 'playwright' || !process.env.PLAYWRIGHT_JSON_OUTPUT_NAME) return;
    const specs = args.filter((a) => a.startsWith('tests/e2e/')).map((a) => a.slice('tests/e2e/'.length));
    appendFileSync(join(top, 'asked'), `${JSON.stringify(specs)}\n`);
    writeFileSync(process.env.PLAYWRIGHT_JSON_OUTPUT_NAME, JSON.stringify(played('.', specs)));
  },
  unzip(top, [, zip, , dir]) { mkdirSync(join(dir, '0')); copyFileSync(zip, join(dir, '0/results.json')); },
  gh(top, args) {
    const path = args.findLast((a) => a.startsWith('repos/')).replace(/^repos\/[^/]+\/[^/]+\//, ''), out = (o) => process.stdout.write(JSON.stringify(o));
    const is = (what) => new RegExp(`^${what}`).exec(path);
    if (args.includes('-X')) {
      const f = Object.fromEntries(args.flatMap((a, i) => (args[i - 1] === '-f' ? [[a.slice(0, a.indexOf('=')), a.slice(a.indexOf('=') + 1)]] : [])));
      if (is('statuses/')) appendFileSync(join(top, 'statuses'), `${JSON.stringify({ sha: path.slice(9), ...f })}\n`);
      else if (is('issues/')) appendFileSync(join(top, 'told'), `${JSON.stringify({ pr: Number(path.split('/')[1]), ...f })}\n`);
    } else if (is('actions/workflows/full.yml/runs')) out({ workflow_runs: lines(join(top, 'runs')).reverse() });
    else if (is('actions/workflows/ci.yml/runs')) out({ workflow_runs: [{ id: 1, status: 'completed', conclusion: 'success' }] });
    else if (is('actions/runs/\\d+/artifacts')) out({ artifacts: [{ id: is('actions/runs/(\\d+)')[1], name: 'results-mac 1' }] });
    else if (is('actions/runs/\\d+/jobs')) out({ jobs: [{ id: 7, name: 'full · mac 1', conclusion: 'cancelled' }] });
    else if (is('check-runs/7/annotations')) out([{ annotation_level: 'failure', title: '', message: 'The job has exceeded the maximum execution time of 30m0s' }]);
    else if (is('actions/artifacts/')) process.stdout.write(text(join(top, `run-${is('actions/artifacts/(\\d+)')[1]}/results-mac 1/0/results.json`)));
    else if (is('activity')) {
      const pushes = text(join(top, 'origin.git/logs/refs/heads/main')).split('\n').filter(Boolean).map((l) => ({ before: l.slice(0, 40), after: l.slice(41, 81) })).reverse();
      out(args.includes('--slurp') ? [pushes.slice(0, PAGE), pushes.slice(PAGE)] : pushes.slice(0, PAGE));
    } else if (is('commits/\\w+/status')) out({ statuses: lines(join(top, 'statuses')).filter((s) => s.sha === path.split('/')[1]).reverse() });
    else out([]);
  },
};

/** A main with these files, green. `close` it afterwards. */
export function rehearsal(files) {
  const top = mkdtempSync(join(tmpdir(), 'rehearsal-')), work = join(top, 'work'), app = join(work, 'frontend'), bin = join(top, 'bin');
  // Its own commits run no hook. The guard's would fail on one: a person's hooks are not for it.
  const git = (...a) => fixtureGit(work, '-c', 'core.hooksPath=/dev/null', ...a);
  for (const d of [bin, join(work, '.githooks'), join(app, 'src'), join(app, 'tests/e2e')]) mkdirSync(d, { recursive: true });
  for (const name of Object.keys(tools)) writeFileSync(join(bin, name), `#!/bin/sh\nexec '${process.execPath}' '${HERE}' ${name} '${top}' "$@"\n`, { mode: 0o755 });
  for (const hook of ['pre-commit', 'pre-push', 'prepare-commit-msg']) writeFileSync(join(work, '.githooks', hook), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  fixtureGit(top, 'init', '-q', '--bare', '-b', 'main', 'origin.git');
  fixtureGit(join(top, 'origin.git'), 'config', 'core.logAllRefUpdates', 'always'); // every push, for GitHub's list of them
  git('init', '-q', '-b', 'main');
  for (const [key, value] of [['user.name', 't'], ['user.email', 't@example.com'], ['remote.origin.url', join(top, 'origin.git')], ['push.negotiate', 'false']]) git('config', key, value);
  const env = isolatedGitEnv({ PATH: `${bin}${delimiter}${process.env.PATH}`, GITHUB_ACTIONS: 'true', GITHUB_REPOSITORY: 'a/b', LIVE_MINUTE: '1' });
  writeFileSync(join(top, 'nofetch.mjs'), 'globalThis.fetch = async () => { throw new Error("no network"); };');
  const run = (...args) => spawnSync(process.execPath, ['--import', join(top, 'nofetch.mjs'), ...args], { cwd: app, encoding: 'utf8', env });

  const main = {
    git,
    close: () => rmSync(top, { recursive: true, force: true }),
    checkout() { git('fetch', '-q', 'origin', '+refs/heads/main:refs/remotes/origin/main'); git('checkout', '-q', '--force', '--detach', 'origin/main'); },
    read: (file) => text(join(app, file)),
    /** A pull request lands: `Land #n`. */
    land(n, change) {
      if (n) main.checkout();
      for (const [file, words] of Object.entries(change)) { mkdirSync(dirname(join(app, file)), { recursive: true }); writeFileSync(join(app, file), words); }
      git('add', '-A');
      git('commit', '-q', '-m', `Land #${n}: x`);
      git('push', '-q', 'origin', 'HEAD:refs/heads/main');
    },
    /** The full suite plays main as it is and the guard judges it: { says: the verdict, asked: how often it played }. `once` as in played();
     *  `cut`: a machine ran into its time limit, so that not all was played. */
    suite({ once, cut } = {}) {
      main.checkout();
      const sha = git('rev-parse', 'HEAD'), id = lines(join(top, 'runs')).length + 1, left = join(top, `run-${id}`), of = join(left, 'results-mac 1');
      const report = played(app, readdirSync(join(app, 'tests/e2e')), once), whole = !cut && report.suites.every((s) => s.specs[0].ok);
      mkdirSync(join(of, '0'), { recursive: true });
      writeFileSync(join(of, 'pieces'), cut ? '2' : '1');
      writeFileSync(join(of, '0/results.json'), JSON.stringify(report));
      const before = lines(join(top, 'asked')).length;
      if (whole) {
        appendFileSync(join(top, 'statuses'), `${JSON.stringify({ sha, state: 'success', context: 'full suite', description: 'every spec passed' })}\n`);
        git('push', '-q', '--force', 'origin', 'HEAD:refs/full/green');
      } else {
        const ended = run(join(APP, 'scripts/ci/guard.mjs'), left);
        if (ended.status !== 0) throw new Error(`the guard died: ${ended.stderr}`);
      }
      // As GitHub calls it: _gh.mjs cutOff.
      appendFileSync(join(top, 'runs'), `${JSON.stringify({ id, head_sha: sha, status: 'completed', conclusion: cut ? 'cancelled' : whole ? 'success' : 'failure', run_started_at: '2026-12-24T01:00:00Z', updated_at: '2026-12-24T01:31:00Z' })}\n`);
      return { says: lines(join(top, 'statuses')).findLast((s) => s.sha === sha && s.context === 'full suite').description, asked: lines(join(top, 'asked')).length - before };
    },
    /** What a pull request was told, one entry a comment. */
    told: (n) => lines(join(top, 'told')).filter((t) => t.pr === n && t.body).map((t) => t.body),
    /** What `expression` gives of a script's exports, in this repository. */
    ask: (script, expression) => JSON.parse(run('--input-type=module', '-e', `import * as m from ${JSON.stringify(join(APP, 'scripts', script))}; console.log(JSON.stringify(${expression}))`).stdout),
  };
  main.land(0, { 'package.json': JSON.stringify({ scripts: { prepare: JSON.parse(text(join(APP, 'package.json'))).scripts.prepare } }), 'vercel.json': '{ "main": false }', ...files });
  main.suite();
  return main;
}

if (import.meta.main) tools[process.argv[2]](...[process.argv[3], process.argv.slice(4)]);
