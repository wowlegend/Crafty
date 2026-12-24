#!/usr/bin/env node
/**
 * ORIENT. What a session needs before its first edit, read live in a few seconds.
 *
 *   npm run orient                          main, what is live, main's health, what nobody has read yet, the libraries' known
 *                                           faults, the open PRs, the open work in numbers
 *   npm run orient -- --registry            open work by area, and every HIGH row
 *   npm run orient -- --registry <word>     the open rows of that area, or whose id or title holds the word
 *
 * A source that cannot be read says so on its own line and the report goes on: it always exits 0. `--registry` reads one
 * file and no network.
 */
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { ask } from '../ci/known-faults.mjs';
import { setNames } from './names.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../../..');
const REPO = 'repos/wowlegend/Crafty';
const SEVERITY = ['HIGH', 'MED', 'LOW'];
const LABELS = /^(land|land:.*|broke-main)$/;
/** New lines of the game that nobody but their author has read: past this many a batch is due. */
const READ_AT = 3000;
const exec = promisify(execFile);
const short = (sha) => sha.slice(0, 10);

/** What a command prints. Should this process stand still past the limit, Node gives up on a command that has long ended well, and says so by an empty
 *  answer and no error: that is one it did not read. */
export async function out(cmd, args, seconds = 20) {
  const asked = exec(cmd, args, { cwd: ROOT, timeout: seconds * 1000, maxBuffer: 1 << 24 });
  const said = await asked.catch((e) => e);
  if (asked.child.killed) throw new Error(`${cmd} ${args[0]} gave no answer in ${seconds} s`);
  if (said instanceof Error) throw said;
  return said.stdout.trim();
}
/** For a command that says no by its exit code: `value` for that. One that was not read says nothing. */
const no = (value) => (e) => { if (typeof e.code !== 'number') throw e; return value; };
const git = (...args) => out('git', args);
const api = async (path) => JSON.parse(await out('gh', ['api', `${REPO}/${path}`]));

/** `label` padded, then what `read` gives (a string or a list of lines), or why it gave nothing. */
async function line(label, read) {
  let said;
  try {
    said = [await read()].flat();
    if (said[0] === '') throw new Error('an empty answer');
  } catch (e) {
    said = [`not read: ${String(e.stderr || e.message).trim().split('\n')[0]}`];
  }
  return [`${label.padEnd(12)}${said[0] ?? 'none'}`, ...said.slice(1).map((s) => `            ${s}`)];
}

/** PURE. The newest `ci ok` on a commit, in a word or two. */
export function ciWord(checkRuns) {
  const newest = [...(checkRuns || [])].sort((a, b) => String(b.started_at).localeCompare(String(a.started_at)))[0];
  if (!newest) return 'no check yet';
  return newest.status === 'completed' ? newest.conclusion : newest.status.replace('_', ' ');
}
const ciOk = async (sha) => ciWord((await api(`commits/${sha}/check-runs?check_name=ci%20ok&per_page=20`)).check_runs);

export async function report() {
  const parts = await Promise.all([
    line('here', async () => {
      const [head, branch, dirty, hooks] = await Promise.all([
        git('log', '-1', '--format=%h %s'), git('rev-parse', '--abbrev-ref', 'HEAD'), git('status', '--porcelain'),
        git('config', 'core.hooksPath').catch(no('')),
      ]);
      const files = dirty.split('\n').filter(Boolean).length;
      return [`${branch} at ${head} (${files ? `${files} uncommitted` : 'clean'})`,
        ...(hooks ? [] : ['the commit hooks are OFF: git config core.hooksPath .githooks'])];
    }),
    line('main', async () => {
      const sha = (await git('ls-remote', 'origin', 'refs/heads/main')).split(/\s/)[0];
      if (!sha) return '';
      const behind = await git('merge-base', '--is-ancestor', sha, 'HEAD').then(() => false, no(true));
      return `${short(sha)}, checks ${await ciOk(sha)}${behind ? '; this branch does not have it: git fetch, then merge origin/main' : ''}`;
    }),
    // Some thirty calls to GitHub, one after the other, when much is red: then it matters most.
    line('landing', async () => (await out(process.execPath, [join(HERE, 'land.mjs'), 'status'], 90)).split('\n').map((l) => l.replace(/^landing\s+/, '').trim())),
    line('unread', async () => {
      const u = JSON.parse(await out(process.execPath, [join(HERE, 'read.mjs'), '--json'], 180)); // a fresh cloud clone fetches main's history first
      return `${u.lines} new lines of ${u.landings} landings since ${short(u.from)}${u.lines > READ_AT ? ': DUE, run the skill read-landings' : ' (npm run read)'}`;
    }),
    line('libraries', async () => (await ask()).text),
    line('open PRs', async () => Promise.all((await api('pulls?state=open&per_page=50')).map(async (p) => {
      const labels = p.labels.map((l) => l.name).filter((n) => LABELS.test(n));
      return `#${p.number} ${p.title} [${[...labels, `ci ${await ciOk(p.head.sha)}`].join(', ')}]`;
    }))),
    line('open work', async () => registrySummary(readRegistry()).slice(0, 1)),
  ]);
  return parts.flat().join('\n');
}

const readRegistry = () => readFileSync(join(ROOT, 'memory/registry.jsonl'), 'utf8');

/** PURE. The rows still to do, the most severe first. A line that does not parse is dropped: a landing merges by row. */
export function openRows(text) {
  const rows = [];
  for (const l of String(text).split('\n')) {
    try {
      const r = JSON.parse(l);
      if (r.state !== 'closed' && r.kind !== 'lane') rows.push(r);
    } catch { /* blank or broken */ }
  }
  const rank = (r) => (SEVERITY.indexOf(r.severity) + SEVERITY.length + 1) % (SEVERITY.length + 1);
  return rows.sort((a, b) => rank(a) - rank(b) || (a.id < b.id ? -1 : 1));
}
const rowLine = (r) => `${String(r.severity ?? '?').padEnd(5)}${r.id}  ${r.title}`;

/** PURE. The open work in one line, by area, then the HIGH rows. */
export function registrySummary(text) {
  const rows = openRows(text);
  const count = (key) => Object.entries(Object.groupBy(rows, (r) => r[key] ?? '?')).map(([k, v]) => [k, v.length]).sort((a, b) => b[1] - a[1]);
  const kevin = rows.filter((r) => r.owner === 'Kevin').length;
  return [
    `${rows.length} rows: ${count('severity').sort((a, b) => SEVERITY.indexOf(a[0]) - SEVERITY.indexOf(b[0])).map(([k, n]) => `${k} ${n}`).join(', ')}; ${kevin} wait on Kevin (npm run orient -- --registry)`,
    ...count('area').map(([k, n]) => `${String(n).padStart(4)}  ${k}`),
    ...rows.filter((r) => r.severity === 'HIGH').map(rowLine),
  ];
}

/** PURE. The open rows of an area, or whose id or title holds the word. */
export function registryFind(text, word) {
  const w = word.toLowerCase();
  const rows = openRows(text);
  const inArea = rows.filter((r) => r.area === w);
  const hits = inArea.length ? inArea : rows.filter((r) => `${r.id} ${r.title}`.toLowerCase().includes(w));
  return hits.length ? hits.map(rowLine) : [`no open row for "${word}"`];
}

if (import.meta.main) {
  const argv = process.argv.slice(2);
  const at = argv.indexOf('--registry');
  setNames();
  if (at < 0) console.log(await report());
  else console.log((argv[at + 1] ? registryFind(readRegistry(), argv[at + 1]) : registrySummary(readRegistry())).join('\n'));
}
