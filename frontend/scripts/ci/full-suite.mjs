#!/usr/bin/env node
/**
 * THE FULL SUITE ON ONE MACHINE OF SEVERAL (full.yml): `node scripts/ci/full-suite.mjs`. Every machine takes the next piece
 * of work nobody has taken until none is left, so a slow machine does less, one that came late joins in, and they end
 * together. Dealt out beforehand, the slowest of three played for 22 minutes beside one that took 11, and a break stays
 * live until the last is done.
 *
 * Two kinds of machine share it. A spec that is `blind` (tests/e2e/_fixtures.js `lean`) draws nothing, and GitHub's Linux machines, of which
 * there are twenty, play it as quickly as its Macs, of which there are five for everything that needs a graphics card. A Mac takes
 * what is drawn first and helps with the rest; every-screen took a Mac twelve minutes and takes a Linux machine four.
 *
 * A piece is one long spec file or a few short ones, the longest first, by what each cost in the last full suite. It is
 * taken by creating a ref, which only one machine can: refs/full/claims/<run>/<piece>.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { REPO, api, fullReports, git, sleep, tryGit } from './_gh.mjs';

const OUT = 'full-results';
const CLAIMS = 'refs/full/claims';
const PIECE_S = 45;
const PORT = '4179'; // playwright.config.js
const STUCK_MS = 60_000; // after this a piece that cannot be taken is played anyway, twice if need be
const LAST_S = 24 * 60; // no piece is begun later than this: the job is stopped at thirty minutes
const CARD = process.env.E2E_GPU === '1';

/** PURE. Whether a spec's pages draw nothing. */
export const isBlind = (source) => /\blean:[^},]*'blind'/.test(source);

/** PURE. The pieces, the longest first, blind specs and drawn ones never in one. `took` maps a file to its seconds; an unknown one counts as an average one. */
export function pieces(files, took, blind = new Set()) {
  const known = files.map((f) => took.get(f)).filter(Boolean);
  const mean = known.length ? known.reduce((a, b) => a + b, 0) / known.length : PIECE_S;
  const cost = (f) => took.get(f) || mean;
  const out = [];
  for (const f of [...files].sort((a, b) => cost(b) - cost(a) || a.localeCompare(b))) {
    const last = out.findLast((p) => blind.has(p.files[0]) === blind.has(f));
    if (last && last.sum + cost(f) <= PIECE_S) { last.sum += cost(f); last.files.push(f); } else out.push({ sum: cost(f), files: [f] });
  }
  return out.map((p) => p.files);
}

/** PURE. The seconds each spec file took, its retries with them: one that is broken on main costs the same again next time. */
export function seconds(reports) {
  const took = new Map();
  const walk = (suite, file) => {
    for (const s of suite.suites || []) walk(s, s.file || file);
    for (const spec of suite.specs || []) for (const t of spec.tests || []) took.set(spec.file || file, (took.get(spec.file || file) || 0) + (t.results || []).reduce((ms, r) => ms + (r.duration || 0), 0) / 1000);
  };
  for (const r of reports) for (const s of r.suites || []) walk(s, s.file);
  return took;
}

/** What the last full suite cost. Every machine must read the same one, or their pieces differ: one that cannot is no machine. */
function lastCost() {
  for (let left = 3; ; ) try {
    const runs = api(`repos/${REPO}/actions/workflows/full.yml/runs?branch=main&status=completed&per_page=40`).workflow_runs.filter((r) => ['success', 'failure'].includes(r.conclusion) && r.id < Number(process.env.GITHUB_RUN_ID));
    for (const run of runs) {
      const took = seconds(fullReports(run.id));
      if (took.size) return took; // one that tested nothing has no times
    }
    return new Map();
  } catch (e) {
    if (!--left) throw e;
  }
}

async function main() {
  const began = Date.now();
  const mine = `${CLAIMS}/${process.env.GITHUB_RUN_ID}-${process.env.GITHUB_RUN_ATTEMPT}`;
  const files = readdirSync('tests/e2e').filter((f) => f.endsWith('.spec.js'));
  const blind = new Set(files.filter((f) => isBlind(readFileSync(`tests/e2e/${f}`, 'utf8'))));
  const work = pieces(files, lastCost(), blind);
  const drawn = (i) => !blind.has(work[i][0]);
  mkdirSync(OUT, { recursive: true });
  writeFileSync(`${OUT}/pieces`, String(work.length)); // the guard counts the reports against it
  const refs = () => git('ls-remote', 'origin', `${CLAIMS}/*`).split('\n').filter(Boolean).map((l) => l.split('\t')[1]);
  const old = refs().filter((r) => !r.startsWith(`${mine}/`));
  if (old.length) tryGit('push', '--quiet', 'origin', '--delete', ...old);

  const built = spawnSync('npx', ['vite', 'build', '--mode', 'e2e', '--logLevel', 'warn'], { stdio: ['ignore', 'inherit', 'pipe'], encoding: 'utf8' });
  process.stderr.write(built.stderr);
  if (built.status !== 0) {
    writeFileSync(`${OUT}/stopped`, built.stderr.slice(0, 4000)); // the guard finds the landing that did it
    throw new Error('the e2e build failed');
  }
  // Not through npx, and with no share in this step's output: a server that outlives its parent holds the step open.
  const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--mode', 'e2e', '--outDir', 'build-e2e', '--port', PORT, '--strictPort', '--no-open'], { stdio: 'ignore' });
  for (let i = 0; !(await fetch(`http://localhost:${PORT}/`).then((r) => r.ok, () => false)); i++) {
    if (i > 60) throw new Error('the build is not served');
    await sleep(500);
  }
  let bad = 0;
  const played = new Set(); // on this machine
  // A piece whose ref was refused: another machine was quicker, and it is listed as taken a moment later, or GitHub takes no
  // such ref. The first run stood still for a quarter of an hour, all six browsers asking for the one piece that was refused.
  const refused = new Map();
  /** One browser's work. Its token is a commit of its own, so that a second push to a ref is refused. It is empty, because the token of a workflow may
   *  give a ref no files with other workflows than main has by now. */
  const player = async (n) => {
    const token = git('-c', 'user.name=wowlegend', '-c', 'user.email=36414223+wowlegend@users.noreply.github.com', 'commit-tree', git('hash-object', '-t', 'tree', '/dev/null'), '-m', `${process.env.RUNNER_NAME} ${process.pid} ${n}`);
    while (Date.now() - began < LAST_S * 1000) {
      const taken = new Set(refs());
      const free = work.map((_, i) => i).filter((i) => !taken.has(`${mine}/${i}`) && !played.has(i) && (CARD || !drawn(i))).sort((a, b) => drawn(b) - drawn(a));
      if (!free.length) return;
      const k = free.find((i) => !refused.has(i)) ?? free[0];
      try {
        git('push', '--quiet', 'origin', `${token}:${mine}/${k}`);
      } catch (e) {
        if (!refused.has(k)) refused.set(k, Date.now());
        if (Date.now() - refused.get(k) < STUCK_MS) { await sleep(free.every((i) => refused.has(i)) ? 3000 : 300); continue; }
        console.log(`piece ${k + 1} is nobody's and cannot be taken, so it is played without: ${String(e.stderr).trim().split('\n').slice(-3).join(' ')}`);
      }
      played.add(k);
      console.log(`piece ${k + 1} of ${work.length}: ${work[k].join(' ')}`);
      const report = `${OUT}/${k}/results.json`;
      // Two failed tests say that a spec is broken; hud-at-rest failed nine the same way, in ten minutes.
      const enough = work[k].length === 1 ? ['--max-failures=2'] : [];
      const code = await new Promise((done) => {
        spawn('npx', ['playwright', 'test', ...work[k].map((f) => `tests/e2e/${f}`), '--grep-invert=@local-only', '--retries=1', '--workers=1', '--pass-with-no-tests', ...enough, '--reporter=list,json', `--output=test-results/${k}`],
          { stdio: 'inherit', env: { ...process.env, E2E_SERVED: '1', PLAYWRIGHT_JSON_OUTPUT_NAME: report } }).on('close', done);
      });
      if (code !== 0) bad++;
      if (!existsSync(report)) {
        mkdirSync(`${OUT}/${k}`, { recursive: true });
        writeFileSync(report, JSON.stringify({ suites: [], errors: code === 0 ? [] : [{ message: `playwright ended with ${code}` }] }));
      }
    }
  };
  try {
    await Promise.all(Array.from({ length: Number(process.env.E2E_WORKERS || 1) }, (_, n) => player(n)));
  } finally {
    server.kill('SIGKILL');
  }
  console.log(`${bad} pieces failed here, in ${Math.round((Date.now() - began) / 1000)} s`);
  // Out of time, with pieces that nobody has taken: main is not good by a suite that left them out. The guard counts them.
  let left = [];
  if (Date.now() - began >= LAST_S * 1000) {
    const taken = new Set(refs());
    left = work.filter((_, i) => !taken.has(`${mine}/${i}`) && !played.has(i));
    if (left.length) console.log(`::error::out of time, and nobody has played ${left.flat().join(' ')}`);
  }
  process.exit(bad || left.length ? 1 : 0);
}

if (import.meta.main) await main();
