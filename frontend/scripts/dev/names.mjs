#!/usr/bin/env node
/**
 * WHOSE COMMITS THESE ARE: Kevin's, every one, as author and as committer, and no line in a message says otherwise
 * (24 Dec 2026: "all commits must be tagged as authored by wowlegend, not Claude bot"). A machine comes with a name of its own,
 * so nothing here is left to whoever sits at it: `npm install`, `npm run orient` and `land.mjs` set this clone's name, the
 * hooks refuse another and take the lines out, and `land.mjs go` and the train put right what is on a branch already.
 *
 * WHAT MADE IT is the message's last line, so that cloud work can still be told apart: `Made-by: crafty train` on what the train
 * and the guard commit, `Made-by: cloud session` on the rest from a cloud machine, nothing on a commit from Kevin's own.
 * `git log --grep='^Made-by: cloud session'` lists them.
 *
 *   node scripts/dev/names.mjs                  set this clone's name
 *   node scripts/dev/names.mjs --check          the commit about to be made carries it (.githooks/pre-commit)
 *   node scripts/dev/names.mjs --message <file> <kind>   take a tool's lines out of a message, and say what made it, but for one that
 *                                               is there already and is amended, picked or rebased (.githooks/prepare-commit-msg)
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { git, tryGit, wholeHistory } from '../ci/_gh.mjs';

export const NAME = 'wowlegend';
export const EMAIL = '36414223+wowlegend@users.noreply.github.com';
const OURS = `${NAME} <${EMAIL}>`;
const LINE = /^\W*(co-authored-by:.*(claude|anthropic)|generated (with|by) \W*claude|claude-session:)/i;

// Not trimEnd: a commit is read byte for byte, and half of an accented letter can look like a space to it.
const trim = (text) => text.replace(/[ \t\r\n]+$/, '');
/** PURE. A message without the lines a tool signs it with. */
export function clean(message) {
  const lines = message.split('\n'), kept = lines.filter((l) => !LINE.test(l));
  return kept.length === lines.length ? message : `${trim(kept.join('\n').replace(/\n{3,}/g, '\n\n'))}\n`;
}

const TRAIN = 'crafty train', CLOUD = 'cloud session';
/** What commits here: '' on a machine of Kevin's. */
const maker = (env = process.env) => (env.GITHUB_ACTIONS ? TRAIN : env.CLAUDE_CODE_REMOTE === 'true' ? CLOUD : '');
/** PURE, given `by`. A message whose last line says what made the commit. The first word on that stands. */
export function marked(message, by = maker()) {
  if (!by || /^Made-by: /m.test(message)) return message;
  const text = trim(message), last = text.split(/\n\n+/).slice(1).pop();
  return `${text}${last && last.split('\n').every((l) => /^[\w-]+: /.test(l)) ? '\n' : '\n\n'}Made-by: ${by}\n`;
}
/** PURE. What made a commit from before that line, by the name it carried. */
const madeBy = (head) => (/^author Claude </m.test(head) ? CLOUD : /^author crafty train </m.test(head) ? TRAIN : '');

/** PURE. A commit as git stores it, by Kevin, on these parents. The text itself when it is his already: then it keeps its sha
 *  and its signature, which no changed commit can. One that he made on GitHub's own page has GitHub as its committer. */
export function mine(raw, parent = (sha) => sha) {
  const at = raw.indexOf('\n\n');
  const head = raw.slice(0, at).replace(/^parent (\w+)$/gm, (_, sha) => `parent ${parent(sha)}`);
  const by = (whose) => `${head.replace(/^(author|committer) (.*) (\d+ [+-]\d{4})$/gm, whose)}\n\n${marked(clean(raw.slice(at + 2)), madeBy(head))}`;
  if (by((line, who, name, when) => (who === 'committer' && name === 'GitHub <noreply@github.com>' ? line : `${who} ${OURS} ${when}`)) === raw) return raw;
  const next = by((_, who, name, when) => `${who} ${OURS} ${when}`), end = next.indexOf('\n\n');
  return next.slice(0, end + 1).replace(/^gpgsig.*\n( .*\n)*/m, '') + next.slice(end + 1);
}

/** Every one of these commits as git stores it, byte for byte: a message can hold anything. */
function read(shas) {
  const all = execFileSync('git', ['cat-file', '--batch'], { input: shas.join('\n'), maxBuffer: 1 << 30, stdio: ['pipe', 'pipe', 'pipe'] });
  let at = 0;
  return shas.map(() => {
    const line = all.indexOf(10, at), from = line + 1, size = Number(all.toString('latin1', at, line).split(' ')[2]);
    at = from + size + 1;
    return all.toString('latin1', from, from + size);
  });
}
/** Store a commit in git, as git does, without a process for each: an old branch can hold thousands. */
function store(text, objects) {
  const body = Buffer.concat([Buffer.from(`commit ${Buffer.byteLength(text, 'latin1')}\0`), Buffer.from(text, 'latin1')]);
  const id = createHash('sha1').update(body).digest('hex'), dir = join(objects, id.slice(0, 2)), file = join(dir, id.slice(2));
  if (!existsSync(file)) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(`${file}.new`, deflateSync(body), { mode: 0o444 });
    renameSync(`${file}.new`, file);
  }
  return id;
}
/** The commit that holds what `sha` holds, with every commit that is not on `base` yet under Kevin's name: `sha` itself when they
 *  all are. The files are the same. The same commits give the same answer everywhere, so a branch from before main's own history
 *  was put right (24 Dec 2026) comes out on the main there is now. */
export function putRight(sha, base = 'origin/main') {
  const head = git('rev-parse', sha), to = new Map();
  wholeHistory('main', head); // in half of one, main's own old commits count as the branch's
  const shas = git('rev-list', '--topo-order', '--reverse', head, '--not', base).split('\n').filter(Boolean);
  const objects = git('rev-parse', '--path-format=absolute', '--git-path', 'objects');
  read(shas).forEach((was, i) => {
    const now = mine(was, (p) => to.get(p) ?? p);
    if (now !== was) to.set(shas[i], store(now, objects));
  });
  return to.get(head) ?? head;
}

const known = new Map();
/** A commit of main by the id it has today. What was written down before main's own history was put right (24 Dec 2026, 16:05 UTC) names it
 *  by the one it had: the page's mark, a run of the full suite, the last good commit. As it came when it was never main's. */
export function today(sha, main = 'origin/main') {
  const holds = (id) => tryGit('merge-base', '--is-ancestor', id, main) !== null;
  if (!sha || holds(sha)) return sha;
  if (!known.has(sha)) {
    if (tryGit('cat-file', '-e', `${sha}^{commit}`) === null) tryGit('fetch', '--quiet', 'origin', sha);
    let now = null;
    try { now = putRight(sha, main); } catch { /* a clone that lacks the old history */ }
    known.set(sha, now && holds(now) ? now : sha);
  }
  return known.get(sha);
}

/** Give this clone Kevin's name. Somebody else's fork keeps its own. */
export function setNames() {
  if (!/[/:]wowlegend\/crafty(\.git)?$/i.test(tryGit('config', '--get', 'remote.origin.url') || '')) return false;
  for (const [key, value] of [['user.name', NAME], ['user.email', EMAIL]]) if (tryGit('config', '--local', '--get', key) !== value) git('config', '--local', key, value);
  return true;
}

if (import.meta.main) {
  const [how, file, kind] = process.argv.slice(2);
  // With no kind it is empty yet: somebody writes it in an editor, and leaves it empty to stop.
  if (how === '--message') {
    if (!kind || kind === 'template') process.exit();
    const text = clean(readFileSync(file, 'utf8')), there = kind === 'commit' || tryGit('rev-parse', '-q', '--verify', 'CHERRY_PICK_HEAD');
    writeFileSync(file, there ? text : marked(text));
  }
  else if (setNames() && how === '--check') {
    // Asked after the name was set: what a shell exports wins over it.
    const wrong = ['GIT_AUTHOR_IDENT', 'GIT_COMMITTER_IDENT'].map((v) => git('var', v)).find((v) => !v.startsWith(`${OURS} `));
    if (wrong) {
      console.error(`This commit would be by ${wrong.replace(/ \d+ [+-]\d{4}$/, '')}. Every commit here is by ${OURS}.\nThis clone has that name now: commit again. If it says this twice, unset GIT_AUTHOR_NAME, GIT_AUTHOR_EMAIL, GIT_COMMITTER_NAME and GIT_COMMITTER_EMAIL, or add --reset-author to an --amend.`);
      process.exitCode = 1;
    }
  }
}
