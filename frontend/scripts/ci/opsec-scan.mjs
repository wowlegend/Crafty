#!/usr/bin/env node
/**
 * opsec-scan.mjs: this repo is PUBLIC. No key, nothing about its owner's machine and no line of a tool's may get into it: a push cannot be
 * taken back, and a commit on top leaves the one before it readable for good. A rule in words does not do: a status line's program
 * once wrote a home path into a tracked settings file by itself.
 *
 *   node scripts/ci/opsec-scan.mjs                 what is staged (.githooks/pre-commit)
 *   ... --push <address> < what git gives a hook   every file and message of every commit that this push makes public (.githooks/pre-push)
 *   ... --all                                      every tracked file (ci.yml)
 *
 * What it reads it reads from git, so a mend that is not committed mends nothing here. Of a picture or a model only the keys and the
 * home paths are looked for: Blender writes the path of its file into both. Not refused: the owner's first name, which stands in some 200 files.
 * What is on GitHub already it says nothing of.
 *
 * Exit: 0 clean, or nothing to read · 1 something was found · 3 IT COULD NOT READ, which is no pass.
 */
import { execFileSync } from 'node:child_process';
import { createHash, scryptSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/** Words this repo never publishes, kept as hashes so that the file does not say them. A quick hash lets one word in four thousand through to
 *  the slow one, or a scan of every word in the tree would take minutes. `node scripts/ci/opsec-scan.mjs --hash < file` prints the row of a word. */
const SALT = '0cf4c6c97709a9be58c8214c42e5d1dd';
const quick = (word) => createHash('sha256').update(SALT + word).digest().readUInt16BE(0) >> 4;
const slow = (word) => scryptSync(word, SALT, 32, { N: 2 ** 14, r: 8, p: 1 }).toString('hex');
export const hashWord = (word) => { const w = word.trim().toLowerCase(); return [quick(w), slow(w)]; };
const BLOCKED_WORDS = [[286, '527e977ce8966d69afda866ef75072b4448924ea5f8beacca2ba9de1328cf3fc']];

/** The rule that refuses the words of `rows`: whole words in any case, also as part of a longer name with a hyphen or an underscore. */
export function wordRule(rows) {
  const known = new Map();
  return {
    id: 'blocked-word',
    re: /[A-Za-z]+/g,
    is(match) {
      const word = match.toLowerCase();
      if (!known.has(word)) {
        const q = quick(word), near = rows.filter((row) => row[0] === q);
        known.set(word, near.length > 0 && near.some((row) => row[1] === slow(word)));
      }
      return known.get(word);
    },
    why: 'a word this repo never publishes; it is not printed here, since this log is public too',
    fix: 'say it another way',
  };
}

export const RULES = [
  wordRule(BLOCKED_WORDS),
  {
    id: 'home-path',
    // A username after /Users/ or /home/. `git` and `runner` are CI-owned, not an operator's machine.
    re: /\/(?:Users|home)\/(?!runner\b|git\b)[A-Za-z0-9._-]+\//g,
    why: 'publishes the operator username and home-directory layout on a PUBLIC repo',
    fix: 'use a relative path, $HOME, or ${CLAUDE_PROJECT_DIR}; machine-specific config belongs in .claude/settings.local.json',
  },
  {
    id: 'secret',
    re: /(\bsk-[A-Za-z0-9_-]{20,}|\bsk_[a-f0-9]{40,}|\bhf_[A-Za-z0-9]{30,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,}|xox[baprs]-[0-9A-Za-z-]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/g,
    why: 'looks like a live credential — the one class where a public leak is unrecoverable',
    fix: 'remove it, ROTATE the credential (assume it is compromised the moment it is pushed), and keep it out of the tree entirely',
  },
  {
    id: 'agent-attribution',
    // At the start of a line, as a tool writes it: a sentence about the rule never has it there.
    re: /^(?:Co-Authored-By:\s*Claude|Claude-Session:|Generated with \[Claude)|noreply@anthropic\.com/gm,
    why: 'agent attribution in a tracked file; this estate keeps it out of git history',
    fix: 'delete the line',
  },
];

/** The rules that a file of bytes is asked by too. */
const BYTES = RULES.filter((r) => r.id === 'home-path' || r.id === 'secret');
/** And a commit's message by all but this one: names.mjs takes a tool's lines out of it, on every machine and again on the way to main. */
const WORDS = RULES.filter((r) => r.id !== 'agent-attribution');

/** This file and its test: they hold what the rules look for. */
const EXEMPT = ['frontend/scripts/ci/opsec-scan.mjs', 'frontend/tests/scripts/opsec-scan.test.js'];

/** PURE. What the rules find in one text, comments too: they are published like the rest. */
export function scanText(text, file, rules = RULES) {
  const out = [];
  for (const rule of rules) for (const m of text.matchAll(rule.re)) {
    if (rule.is && !rule.is(m[0])) continue;
    // The log of a check is public too.
    const match = rule.is ? '(not shown)' : rule.id === 'secret' ? `${m[0].slice(0, 6)}...` : m[0].slice(0, 60);
    out.push({ file, line: text.slice(0, m.index).split('\n').length, rule: rule.id, match, why: rule.why, fix: rule.fix });
  }
  return out;
}

const REPO = (() => { try { return execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); } catch { return resolve('.'); } })();
const run = (args, input = '') => execFileSync('git', args, { cwd: REPO, input, maxBuffer: 1 << 30, stdio: ['pipe', 'pipe', 'pipe'] });
const git = (...args) => run(args).toString().trim();
const known = (sha) => { try { git('cat-file', '-e', sha); return true; } catch { return false; } };

const LINK = '160000'; // another repository's commit: nothing of it is in this one
/** What the index holds, or with `staged` only what the next commit changes: [{ id, name }]. */
function tracked(staged) {
  if (!staged) return git('ls-files', '-s', '-z').split('\0').filter(Boolean).map((l) => /^(\d+) (\w+) \d\t([^]*)$/.exec(l)).filter((m) => m[1] !== LINK).map(([, , id, name]) => ({ id, name }));
  const said = git('diff', '--cached', '--raw', '-z', '--no-abbrev', '--no-renames', '--diff-filter=d').split('\0'), out = [];
  for (let i = 0; i + 1 < said.length; i += 2) {
    const [, mode, , id] = said[i].split(' ');
    if (mode !== LINK) out.push({ id, name: said[i + 1] });
  }
  return out;
}

/** An address without what may differ between two ways to write it. */
const place = (url) => url.toLowerCase().replace(/^\w+:\/\//, '').replace(/^[^@/]+@/, '').replace(':', '/').replace(/(\.git)?\/*$/, '');
/** What a push to `url` makes public, by the lines git gives the hook: the commits, as `git log` takes them. */
function outgoing(lines, url) {
  const refs = lines.split('\n').filter(Boolean).map((l) => l.split(' ')), real = (sha) => !/^0+$/.test(sha);
  const tips = refs.map(([, sha]) => sha).filter(real);
  // There already: what stands there now, what this clone has seen there, and, in one that was cloned without its whole history, the commits it
  // begins at. GitHub takes no push that would leave it such a hole, so it has them.
  const remotes = git('remote', '-v').split('\n').map((l) => /^(\S+)\s+(\S+) \(fetch\)/.exec(l)).filter((m) => m && place(m[2]) === place(url)).map((m) => `--remotes=${m[1]}`);
  let from = [];
  if (git('rev-parse', '--is-shallow-repository') === 'true') from = readFileSync(resolve(REPO, git('rev-parse', '--git-path', 'shallow')), 'utf8').split('\n').filter(Boolean);
  return tips.length ? [...tips, '--not', ...remotes, ...refs.map(([, , , sha]) => sha).filter((sha) => real(sha) && known(sha)), ...from.filter(known)] : [];
}
/** Every object of those commits that is not there yet. One that this clone lacks (`?`) came from there. */
const objects = (range) => (range.length ? git('rev-list', '--objects', '--missing=print', ...range).split('\n').filter((l) => l && l[0] !== '?').map((l) => ({ id: l.split(' ')[0], name: l.slice(l.indexOf(' ') + 1) })) : []);

/** Which commit of `range` brought each of these files, the first that did. One walk for all of them: over the whole history git takes half a minute for each. */
function brought(ids, range) {
  const by = new Map();
  let at = '';
  for (const l of ids.size ? git('log', '--format=%h', '--raw', '--no-abbrev', '--no-renames', '--diff-merges=first-parent', ...range).split('\n') : []) {
    if (l[0] !== ':') at = l || at;
    else if (ids.has(l.split(' ')[3])) by.set(l.split(' ')[3], at.slice(0, 10));
  }
  return by;
}

const HEAP = 200e6; // how much is read at once
const MOST = 20; // how many findings are shown: a push to an address that this clone has seen nothing of can have ten thousand
/** Give `use` each of these with its text, a tree apart: a commit's or a tag's is its message. */
function read(rows, use) {
  const sizes = run(['cat-file', '--batch-check=%(objecttype) %(objectsize)'], rows.map((r) => `${r.id}\n`).join('')).toString().trim().split('\n').map((l) => l.split(' '));
  const heaps = [];
  let room = 0;
  for (const [i, row] of rows.entries()) {
    const [type, size] = sizes[i];
    if (!(Number(size) >= 0)) throw new Error(`${row.id} ${row.name} cannot be read`);
    if (type === 'tree') continue;
    if (!heaps.length || (room -= Number(size)) < 0) { heaps.push([]); room = HEAP - Number(size); }
    heaps.at(-1).push(row);
  }
  for (const heap of heaps) {
    const all = run(['cat-file', '--batch'], heap.map((r) => `${r.id}\n`).join(''));
    let at = 0;
    for (const row of heap) {
      const line = all.indexOf(10, at), [, type, size] = all.toString('latin1', at, line).split(' '), body = all.subarray(line + 1, line + 1 + Number(size));
      at = line + 2 + Number(size);
      if (type === 'blob') { const bytes = body.includes(0); use(row, body.toString(bytes ? 'latin1' : 'utf8'), bytes ? BYTES : RULES); }
      else use({ ...row, name: `the message of ${type} ${row.id.slice(0, 10)}`, said: true }, body.subarray(body.indexOf('\n\n') + 2).toString(), WORDS);
    }
  }
}

if (import.meta.main && process.argv.includes('--hash')) {
  console.log(JSON.stringify(hashWord(readFileSync(0, 'utf8'))));
} else if (import.meta.main) {
  const all = process.argv.includes('--all'), at = process.argv.indexOf('--push');
  try {
    const range = at > 0 ? outgoing(readFileSync(0, 'utf8'), process.argv[at + 1] ?? '') : [];
    const rows = at > 0 ? objects(range) : tracked(!all), found = [];
    let count = 0;
    read(rows, (row, text, rules) => {
      if (EXEMPT.includes(row.name)) return;
      count += 1;
      found.push(...scanText(text, row.name, rules).map((f) => ({ ...f, id: row.said || at < 0 ? '' : row.id })));
    });
    if (all && !count) throw new Error('no tracked file was found');
    if (found.length || all || at > 0) console.log(`opsec-scan: ${count} file(s)${at > 0 ? ' and message(s) that go out' : ''} read, ${found.length} finding(s)${found.length ? '' : '\n\u2713 opsec-scan: clean'}`);
    const shown = found.slice(0, MOST), from = brought(new Set(shown.map((f) => f.id).filter(Boolean)), range);
    for (const f of shown) {
      const by = from.get(f.id);
      console.log(`  \u2716 ${f.file}:${f.line}${by ? ` in commit ${by}` : ''}  [${f.rule}]  ${f.match}\n      ${f.why}\n      fix: ${f.fix}`);
    }
    if (found.length > MOST) console.log(`  and ${found.length - MOST} more`);
    if (found.length) console.log(`\nThis repo is PUBLIC, and what was pushed stays readable for good.${at > 0 ? ' NOTHING WAS PUSHED. A commit on top does not help: it goes out with the one before it.\nAmend the commit, or make them anew: `git reset --soft <the last good one>`, mend, commit.' : ''}`);
    process.exitCode = found.length ? 1 : 0;
  } catch (e) {
    console.error(`opsec-scan: COULD NOT READ, so nothing was checked: ${String(e.stderr || e.message).trim()}`);
    process.exitCode = 3;
  }
}
