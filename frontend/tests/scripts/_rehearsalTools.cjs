// What the guard calls in a rehearsal (_rehearsal.js) in place of the real `gh`, `npm`, `npx` and `unzip`. Each call is a process of its own, and this
// way of writing it the quickest to start.
const { execFileSync } = require('node:child_process');
const { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');

const PAGE = 5; // pushes to a page of GitHub's list, which holds a hundred
const text = (file) => (existsSync(file) ? readFileSync(file, 'utf8') : '');
const lines = (file) => text(file).split('\n').filter(Boolean).map((l) => JSON.parse(l));

/** Every push to a ref of origin, the oldest first. */
const moves = (top, ref) => text(join(top, 'origin.git/logs', ref)).split('\n').filter(Boolean).map((l) => ({ before: l.slice(0, 40), after: l.slice(41, 81), timestamp: new Date(/> (\d+)/.exec(l)[1] * 1000).toISOString() }));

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

/** ci.yml's runs, the oldest first, each as its last try left it. */
const checks = (top) => [...new Map(lines(join(top, 'ci')).map((r) => [r.id, r])).values()];
/** One try of ci.yml: green, but while `falls` of them are left the shipped build does not start in time (rehearsal's `smokeFalls`). */
function check(top, run) {
  const falls = Number(text(join(top, 'falls')));
  if (falls) writeFileSync(join(top, 'falls'), String(falls - 1));
  appendFileSync(join(top, 'ci'), `${JSON.stringify({ ...run, ok: !falls })}\n`);
  if (!falls) appendFileSync(join(top, 'statuses'), `${JSON.stringify({ sha: run.sha, state: 'success', context: 'ci ok' })}\n`);
}
/** Where a branch of origin stands. */
const tip = (top, ref) => moves(top, `refs/heads/${ref}`).at(-1)?.after;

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
      else if (is('actions/workflows/ci.yml/dispatches')) check(top, { id: 1000 + checks(top).length, sha: tip(top, f.ref), tries: 1 });
      else if (is('actions/runs/\\d+/rerun-failed-jobs')) { const run = checks(top).find((r) => r.id === Number(path.split('/')[2])); check(top, { ...run, tries: run.tries + 1 }); }
      else if (args.includes('DELETE')) appendFileSync(join(top, 'told'), `${JSON.stringify({ pr: Number(path.split('/')[1]), off: decodeURIComponent(path.split('/')[3]) })}\n`);
      else if (is('issues/')) appendFileSync(join(top, 'told'), `${JSON.stringify({ pr: Number(path.split('/')[1]), ...f })}\n`);
    } else if (is('actions/workflows/full.yml/runs')) out({ workflow_runs: lines(join(top, 'runs')).reverse() });
    else if (is('actions/workflows/ci.yml/runs')) {
      const of = /head_sha=(\w+)/.exec(path)?.[1], now = new Date().toISOString();
      out({ workflow_runs: checks(top).filter((r) => !of || r.sha === of).reverse().map((r) => ({ id: r.id, head_sha: r.sha, event: 'workflow_dispatch', status: 'completed', conclusion: r.ok ? 'success' : 'failure', run_attempt: r.tries, run_started_at: now, updated_at: now })) });
    } else if (is('actions/runs/1\\d{3}/jobs')) {
      const { ok } = checks(top).find((r) => r.id === Number(path.split('/')[2])), job = (name, step, good) => ({ name, conclusion: good ? 'success' : 'failure', steps: [{ name: step, conclusion: good ? 'success' : 'failure' }] });
      out({ jobs: [job('lint · build · boots', 'The production build boots and draws', ok), job('logic 1/1', 'Run npx vitest', true), job('play · fight, save', 'Play', true), job('ci ok', 'Every job passed', ok)] });
    }
    else if (is('actions/runs/\\d+/artifacts')) out({ artifacts: [{ id: is('actions/runs/(\\d+)')[1], name: 'results-mac 1' }] });
    else if (is('actions/runs/\\d+/jobs')) out({ jobs: [{ id: 7, name: 'full · mac 1', conclusion: 'cancelled' }] });
    else if (is('check-runs/7/annotations')) out([{ annotation_level: 'failure', title: '', message: 'The job has exceeded the maximum execution time of 30m0s' }]);
    else if (is('actions/artifacts/')) process.stdout.write(text(join(top, `run-${is('actions/artifacts/(\\d+)')[1]}/results-mac 1/0/results.json`)));
    else if (is('activity')) {
      const pushes = moves(top, /ref=([\w/]+)/.exec(path)[1]).reverse();
      out(args.includes('--slurp') ? [pushes.slice(0, PAGE), pushes.slice(PAGE)] : pushes.slice(0, PAGE));
    } else if (is('issues/\\d+/comments')) out(lines(join(top, 'told')).filter((t) => t.pr === Number(path.split('/')[1]) && t.body).map((t) => ({ user: { login: t.by ?? 'github-actions[bot]' }, body: t.body })));
    else if (is('issues/\\d+/labels')) out(lines(join(top, 'told')).filter((t) => t.pr === Number(path.split('/')[1]) && t['labels[]']).map((t) => ({ name: t['labels[]'] })));
    else if (is('commits/\\w+/status')) out({ statuses: lines(join(top, 'statuses')).filter((s) => s.sha === path.split('/')[1]).reverse() });
    else if (is('pulls\\?state=open')) {
      const off = lines(join(top, 'told')).filter((t) => t.off);
      out(lines(join(top, 'pulls')).map((p) => ({ ...p, labels: p.labels.filter((l) => !off.some((t) => t.pr === p.number && t.off === l.name)), head: { ...p.head, sha: tip(top, p.head.ref) } })));
    }
    // Vercel takes what it is asked for.
    else if (is('deployments')) out(moves(top, 'refs/live/asked').map((m) => ({ sha: m.after, created_at: m.timestamp })).reverse());
    else out([]);
  },
};

module.exports = { lines, moves, played, text, tools };
if (require.main === module) tools[process.argv[2]](process.argv[3], process.argv.slice(4));
