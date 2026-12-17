#!/usr/bin/env node
/**
 * LAND: one PR lands at a time, in the order the PRs became ready, and DECISIONS numbers are given at landing.
 *
 * WHY (DECISIONS 2026-12-13, the landing queue). Several sessions (cloud threads and Kevin's own accounts) work lanes
 * at once. GitHub's merge queue is not offered on a personally owned repository, and main moves only by a fast-forward
 * to a sha whose `ci ok` passed, so main itself is never wrong; what went wrong was the cost around it. Each landing
 * forced every other ready PR to merge main again and wait for CI again, and every PR wrote the next DECISIONS item
 * number at the top of the same file, so two PRs open at once both said item 595 and conflicted.
 *
 * THE LOCK is the `land:landing` label on one open PR; `land:queued` marks the PRs waiting, served oldest-queued first.
 * A queued PR whose head's `ci ok` concluded red holds no place ahead of the others until it is green again: it
 * cannot land, and it blocked every PR behind it (#126, red and conflicted, sat first for a day while #123 was green).
 * It is advisory: GitHub cannot stop a push to main by someone who ignores it, so `finish` checks that main has not
 * moved before it pushes, and a push to main stays a fast-forward that branch protection checks.
 *
 * DECISIONS FRAGMENTS. A lane writes its decisions in its own file, `docs/superpowers/decisions.d/<branch>.md`, as one
 * dated `## ` heading and items numbered `D+1.`, `D+2.`, and refers to them anywhere in the PR as `item D+1`. Under
 * the lock, after main is merged in, `prepare` folds every fragment into the top of DECISIONS.md with the next free
 * numbers and replaces each `D+n` in the files the branch changed. No two PRs can then take one number.
 *
 *   node scripts/dev/land.mjs status          the lock, the queue and main
 *   node scripts/dev/land.mjs claim [--jump]  take the lock for this branch's PR, or join the queue (exit 3: wait)
 *   node scripts/dev/land.mjs prepare         holding the lock: merge main, fold the fragments, commit, push
 *   node scripts/dev/land.mjs finish          holding the lock: `ci ok` green on HEAD and main not moved, then
 *                                              fast-forward main to HEAD and release the lock
 *   node scripts/dev/land.mjs release         give the lock (or the queue place) back without landing
 *   node scripts/dev/land.mjs fold            fold the fragments only (prepare runs this)
 *
 * --jump is for a fix to a red main only: it skips the queue, never a lock someone holds.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync, unlinkSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
export const LOCK = 'land:landing';
export const QUEUED = 'land:queued';
// A lock older than this is stale and may be taken: a full CI run with its retries stays well under an hour.
export const STALE_MINUTES = 120;
export const FRAGMENT_DIR = 'docs/superpowers/decisions.d';
export const DECISIONS = 'docs/superpowers/DECISIONS.md';
export const CI_CHECK = 'ci ok';

/* ---------- pure: the queue ---------- */

/**
 * PURE. prs: [{ number, title, labels: [name], since: { [label]: ISO time it was last added } }].
 * The holder is the PR that took the lock first; any later holder lost a race and is listed in `contenders`.
 */
export function landingState(prs, now = Date.now()) {
  const holders = prs
    .filter((p) => p.labels.includes(LOCK))
    .map((p) => ({ ...p, at: p.since?.[LOCK] || null }))
    .sort((a, b) => String(a.at).localeCompare(String(b.at)) || a.number - b.number);
  const queue = prs
    .filter((p) => p.labels.includes(QUEUED) && !p.labels.includes(LOCK))
    .map((p) => ({ ...p, at: p.since?.[QUEUED] || null }))
    .sort((a, b) => String(a.at).localeCompare(String(b.at)) || a.number - b.number);
  const holder = holders[0] || null;
  if (holder) holder.stale = !holder.at || now - Date.parse(holder.at) > STALE_MINUTES * 60_000;
  return { holder, contenders: holders.slice(1), queue };
}

/** PURE: what `claim` should do for PR `number`. */
export function claimDecision(state, number, { jump = false } = {}) {
  const { holder, queue } = state;
  if (holder && holder.number === number) return { act: 'held' };
  if (holder && !holder.stale) return { act: 'wait', why: `#${holder.number} holds the lock since ${holder.at}`, position: queuePosition(queue, number) };
  const first = queue.find((p) => p.number === number || p.red !== true);
  if (!jump && first && first.number !== number) return { act: 'wait', why: `#${first.number} is first in the queue`, position: queuePosition(queue, number), stale: holder?.stale ? holder.number : null };
  return { act: 'take', stale: holder?.stale ? holder.number : null };
}

function queuePosition(queue, number) {
  const i = queue.findIndex((p) => p.number === number);
  return i >= 0 ? i + 1 : queue.length + 1;
}

/* ---------- pure: the DECISIONS fold ---------- */

const PLACEHOLDER = /\bD\+(\d+)\b/g;
const HARD_ITEM = /^\d+\.\s/m;

/** PURE: the next free item number: one past the largest `N. ` that opens a line. */
export function nextItem(decisions) {
  let max = 0;
  for (const m of decisions.matchAll(/^(\d+)\.\s/gm)) max = Math.max(max, Number(m[1]));
  return max + 1;
}

/** PURE: check a fragment and map its placeholders, D+1 .. D+m, to start .. start+m-1. Throws on a bad fragment. */
export function fragmentMap(fragment, start, name = 'fragment') {
  if (!/^## \S/m.test(fragment)) throw new Error(`${name}: needs a dated "## " heading`);
  if (HARD_ITEM.test(fragment)) throw new Error(`${name}: an item carries a real number; number items D+1, D+2 and the fold gives the numbers`);
  const opened = [...fragment.matchAll(/^D\+(\d+)\.\s/gm)].map((m) => Number(m[1]));
  if (!opened.length) throw new Error(`${name}: no item opens a line as "D+1. "`);
  const sorted = [...new Set(opened)].sort((a, b) => a - b);
  if (sorted.length !== opened.length || sorted.some((k, i) => k !== i + 1)) throw new Error(`${name}: items must run D+1, D+2, ... once each; found ${opened.join(', ')}`);
  outsideCode(fragment, (t) => {
    for (const m of t.matchAll(PLACEHOLDER)) if (!sorted.includes(Number(m[1]))) throw new Error(`${name}: D+${m[1]} names no item in it`);
    return t;
  });
  return Object.fromEntries(sorted.map((k) => [k, start + k - 1]));
}

/** PURE: text outside inline code spans, mapped by fn; a span (`D+1` describing the format) is left as written. */
const outsideCode = (text, fn) => text.split(/(`[^`\n]*`)/).map((part, i) => (i % 2 ? part : fn(part))).join('');

/** PURE: replace each D+k by its number, outside code spans. */
export function renumber(text, map) {
  return outsideCode(text, (t) => t.replace(PLACEHOLDER, (whole, k) => (map[k] !== undefined ? String(map[k]) : whole)));
}

/**
 * PURE: in code, only a citation is renumbered: `item D+1`, `items D+1 and D+2`, `items D+1, D+2 or D+3`. A bare D+1 in
 * code may be arithmetic on a variable named D, so it stays as written.
 */
export function renumberCited(text, map) {
  return text.replace(/\bitems? D\+\d+(?:(?:,| and| or|, and) D\+\d+)*/g, (cite) => renumber(cite, map));
}

/** PURE: put an entry at the top of the record (before the newest dated heading), newest first as the file runs. */
export function insertEntry(decisions, entry) {
  const at = decisions.search(/^## /m);
  const block = `${entry.trim()}\n\n`;
  return at < 0 ? `${decisions.trimEnd()}\n\n${block}` : decisions.slice(0, at) + block + decisions.slice(at);
}

/**
 * PURE: fold fragments [{ name, text }] in name order. Returns the new record and, per fragment, its map.
 * Each fold puts its entry on top, so the last folded is newest.
 */
export function foldAll(decisions, fragments) {
  let text = decisions;
  const maps = [];
  for (const f of [...fragments].sort((a, b) => a.name.localeCompare(b.name))) {
    const map = fragmentMap(f.text, nextItem(text), f.name);
    text = insertEntry(text, renumber(f.text, map));
    maps.push({ name: f.name, map });
  }
  return { text, maps };
}

/**
 * PURE: the items the branch's record numbers that main's does not hold, as their numbers: a fold that never landed.
 * A prepare folds under the lock; if the lock is then released without landing, main goes on to give those numbers
 * to the next landing, and the branch's fold collides with it (#123: items 618 to 658 folded on 2026-12-14, released,
 * and main gave 618 and 619 to #127). An item is stranded when the branch's line that opens it is not in main's
 * record: a number main lacks, or one main gave to another item.
 */
export function strandedItems(mainText, headText) {
  const onMain = new Set(mainText.split('\n').filter((l) => /^\d+\.\s/.test(l)));
  return headText.split('\n').filter((l) => /^\d+\.\s/.test(l) && !onMain.has(l)).map((l) => Number(l.match(/^(\d+)/)[1]));
}

/** What to do with stranded items, for the refusal and the release's warning. */
const STRANDED_HELP = 'Return them to the fragment as D+1.. (DECISIONS.md and the files the fold renumbered back to their state before the fold commit; the fold commit names the items), so the next prepare numbers them after main.';

function strandedHere(root = ROOT) {
  const mainText = sh('git', ['show', `origin/main:${DECISIONS}`], { cwd: root, allowFail: true });
  if (mainText === null) return [];
  return strandedItems(mainText, readFileSync(join(root, DECISIONS), 'utf8'));
}

/** PURE: a branch name as a fragment's file name. */
export const fragmentName = (branch) => `${branch.replace(/[^A-Za-z0-9._-]+/g, '-')}.md`;

/* ---------- effects ---------- */

function sh(cmd, args, { cwd = ROOT, input, allowFail = false } = {}) {
  try {
    return execFileSync(cmd, args, { cwd, encoding: 'utf8', input, stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'] }).trim();
  } catch (e) {
    if (allowFail) return null;
    const msg = String(e.stderr || e.stdout || e.message).trim();
    throw new Error(`${cmd} ${args.join(' ')}: ${msg.split('\n').slice(-3).join(' | ')}`);
  }
}
const git = (...args) => sh('git', args);
const api = (path, ...more) => JSON.parse(sh('gh', ['api', ...more, path]) || 'null');

function slug() {
  const m = git('remote', 'get-url', 'origin').match(/github\.com[:/]([^/]+\/[^/.]+?)(?:\.git)?$/);
  if (!m) throw new Error('origin is not a GitHub remote');
  return m[1];
}

function labelSince(repo, number) {
  const since = {};
  for (let page = 1; page < 20; page++) {
    const events = api(`repos/${repo}/issues/${number}/events?per_page=100&page=${page}`);
    for (const e of events) if (e.event === 'labeled' && (e.label?.name === LOCK || e.label?.name === QUEUED)) since[e.label.name] = e.created_at;
    if (events.length < 100) break;
  }
  return since;
}

/** True when the newest `ci ok` on `sha` concluded, and not green: a running or absent check is not red. */
function ciRed(repo, sha) {
  const runs = api(`repos/${repo}/commits/${sha}/check-runs?check_name=${encodeURIComponent(CI_CHECK)}&per_page=20`).check_runs || [];
  const newest = runs.sort((a, b) => String(b.started_at).localeCompare(String(a.started_at)))[0];
  return !!newest && newest.status === 'completed' && newest.conclusion !== 'success';
}

function readPrs(repo) {
  const open = api(`repos/${repo}/pulls?state=open&per_page=100`);
  return open.map((p) => {
    const labels = p.labels.map((l) => l.name);
    const mine = labels.includes(LOCK) || labels.includes(QUEUED);
    return { number: p.number, title: p.title, branch: p.head.ref, sha: p.head.sha, labels, since: mine ? labelSince(repo, p.number) : {}, red: mine ? ciRed(repo, p.head.sha) : false };
  });
}

function currentPr(repo, prs) {
  const branch = git('rev-parse', '--abbrev-ref', 'HEAD');
  const pr = prs.find((p) => p.branch === branch);
  if (!pr) throw new Error(`no open PR has head ${branch}; open one first`);
  return pr;
}

const addLabel = (repo, n, name) => api(`repos/${repo}/issues/${n}/labels`, '-X', 'POST', '-f', `labels[]=${name}`);
const dropLabel = (repo, n, name) => sh('gh', ['api', '-X', 'DELETE', `repos/${repo}/issues/${n}/labels/${encodeURIComponent(name)}`], { allowFail: true });

/** The lock and the queue as `orient` and `status` print them. */
export function describeLanding(state) {
  const lines = [];
  const h = state.holder;
  lines.push(h ? `lock        #${h.number} ${h.title} (since ${h.at}${h.stale ? `; STALE after ${STALE_MINUTES} min, may be taken` : ''})` : 'lock        free');
  for (const c of state.contenders) lines.push(`            #${c.number} also carries ${LOCK} (lost the race; it should release)`);
  lines.push(`queue       ${state.queue.length ? state.queue.map((p, i) => `${i + 1}. #${p.number} (${p.at})`).join('  ') : 'empty'}`);
  return lines;
}

const describe = (state, main) => [`main        ${main.slice(0, 10)}`, ...describeLanding(state)].join('\n');

/** Reads GitHub: the open PRs' landing labels, as landingState takes them. */
export const readLanding = (repo) => landingState(readPrs(repo));

function holdOrDie(repo) {
  const prs = readPrs(repo);
  const pr = currentPr(repo, prs);
  const state = landingState(prs);
  if (state.holder?.number !== pr.number) throw new Error(`#${pr.number} does not hold the lock; run claim first\n${describe(state, git('rev-parse', 'origin/main'))}`);
  return pr;
}

/** Files that teach the D+n notation with live examples: renumbering them would turn the manual into one landing's numbers. */
export const NOTATION_FILES = Object.freeze(['frontend/scripts/dev/land.mjs', 'frontend/tests/scripts/land.test.js']);

/** PURE: of the branch's touched paths, the ones whose own refs a fold renumbers, and whether each is code. */
export function foldTargets(touched) {
  return touched
    .filter((rel) => rel !== DECISIONS && !rel.startsWith(`${FRAGMENT_DIR}/`) && !NOTATION_FILES.includes(rel))
    .map((rel) => ({ rel, code: /\.(m?js|cjs|jsx)$/.test(rel) }))
    .filter(({ rel, code }) => code || /\.(md|jsonl|json|html|txt)$/.test(rel));
}

export function foldInTree(root = ROOT) {
  const dir = join(root, FRAGMENT_DIR);
  const names = existsSync(dir) ? readdirSync(dir).filter((n) => n.endsWith('.md') && n !== 'README.md') : [];
  if (!names.length) return { folded: [], changed: [] };
  const record = join(root, DECISIONS);
  const fragments = names.map((name) => ({ name, text: readFileSync(join(dir, name), 'utf8') }));
  const { text, maps } = foldAll(readFileSync(record, 'utf8'), fragments);
  writeFileSync(record, text);
  for (const name of names) unlinkSync(join(dir, name));
  const changed = [DECISIONS, ...names.map((n) => `${FRAGMENT_DIR}/${n}`)];
  // The branch's own refs: `item D+1` in its registry rows, cursor, specs, and the comments of its code. Only one fragment's map can apply there.
  const branch = sh('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: root });
  const own = maps.find((m) => m.name === fragmentName(branch)) || (maps.length === 1 ? maps[0] : null);
  if (own) {
    const touched = (sh('git', ['diff', '--name-only', '--diff-filter=AM', 'origin/main', '--'], { cwd: root, allowFail: true }) || '').split('\n').filter(Boolean);
    for (const { rel, code } of foldTargets(touched)) {
      const abs = join(root, rel);
      if (!existsSync(abs)) continue;
      const before = readFileSync(abs, 'utf8');
      const after = code ? renumberCited(before, own.map) : renumber(before, own.map);
      if (after !== before) {
        writeFileSync(abs, after);
        changed.push(rel);
      }
    }
  }
  return { folded: maps, changed };
}

function main(argv) {
  const [cmd = 'status', ...rest] = argv;
  const known = { claim: ['--jump'], prepare: ['--no-push'] }[cmd] || [];
  const unknown = rest.filter((a) => !known.includes(a));
  if (unknown.length) throw new Error(`${cmd} takes ${known.length ? known.join(' ') : 'no options'}; got ${unknown.join(' ')}`);
  if (cmd === 'fold') {
    const r = foldInTree();
    console.log(r.folded.length ? r.folded.map((m) => `folded ${m.name} as items ${Object.values(m.map).join(', ')}`).join('\n') : 'no fragments to fold');
    return 0;
  }
  const repo = slug();
  git('fetch', '--quiet', 'origin', 'main');
  if (cmd === 'status') {
    console.log(describe(landingState(readPrs(repo)), git('rev-parse', 'origin/main')));
    return 0;
  }
  if (cmd === 'claim') {
    const prs = readPrs(repo);
    const pr = currentPr(repo, prs);
    const d = claimDecision(landingState(prs), pr.number, { jump: rest.includes('--jump') });
    if (d.act === 'held') return console.log(`#${pr.number} holds the lock. Next: land.mjs prepare`), 0;
    if (d.act === 'wait') {
      if (!pr.labels.includes(QUEUED)) addLabel(repo, pr.number, QUEUED);
      console.log(`queued: #${pr.number} is number ${d.position}; ${d.why}. Run claim again when that one lands.`);
      return 3;
    }
    if (d.stale) {
      dropLabel(repo, d.stale, LOCK);
      addLabel(repo, d.stale, QUEUED);
      console.log(`took the stale lock from #${d.stale} (it goes back in the queue)`);
    }
    addLabel(repo, pr.number, LOCK);
    dropLabel(repo, pr.number, QUEUED);
    // Two claims a second apart can both see a free lock; the earlier label wins and the later backs off.
    execFileSync('sleep', ['4']);
    const after = landingState(readPrs(repo));
    if (after.holder?.number !== pr.number) {
      dropLabel(repo, pr.number, LOCK);
      addLabel(repo, pr.number, QUEUED);
      console.log(`lost the race to #${after.holder?.number}; queued again`);
      return 3;
    }
    console.log(`#${pr.number} holds the lock. Next: land.mjs prepare`);
    return 0;
  }
  if (cmd === 'release') {
    const pr = currentPr(repo, readPrs(repo));
    dropLabel(repo, pr.number, LOCK);
    dropLabel(repo, pr.number, QUEUED);
    console.log(`#${pr.number} released`);
    const stranded = strandedHere();
    if (stranded.length) console.log(`WARNING: this branch's DECISIONS holds item(s) ${stranded.join(', ')} that main does not, and main will give those numbers to the next landing. ${STRANDED_HELP}`);
    return 0;
  }
  if (cmd === 'prepare') {
    const pr = holdOrDie(repo);
    if (git('status', '--porcelain')) throw new Error('the tree has uncommitted changes; commit or stash them first');
    const stranded = strandedHere();
    if (stranded.length) {
      console.log(`this branch's DECISIONS holds item(s) ${stranded.join(', ')} that main does not: a fold that never landed. ${STRANDED_HELP}`);
      return 1;
    }
    let mergeError = null;
    try {
      execFileSync('git', ['merge', '--no-edit', 'origin/main'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) {
      // The hook's verdict lines start with a cross; the last lines of its output are only advice.
      const out = `${e.stdout || ''}\n${e.stderr || ''}`.replace(/\x1b\[[0-9;]*m/g, '');
      const verdicts = out.split('\n').filter((l) => /^\s*\u2716/.test(l));
      mergeError = (verdicts.length ? verdicts : out.trim().split('\n').slice(-3)).join('\n');
    }
    if (mergeError !== null) {
      // A merge with no conflicted file failed in a commit hook: say which, or the list below reads empty.
      const conflicts = git('diff', '--name-only', '--diff-filter=U');
      console.log(conflicts
        ? `main does not merge cleanly into #${pr.number}. Conflicts:\n${conflicts}\nResolve them, commit the merge, then run prepare again.`
        : `main merged into #${pr.number} without conflicts, but the merge commit was refused: ${mergeError}\nThe merge is staged: fix what the hook names, commit it, then run prepare again.`);
      return 1;
    }
    const r = foldInTree();
    if (r.folded.length) {
      git('add', '-A', '--', ...r.changed);
      const items = r.folded.flatMap((m) => Object.values(m.map));
      git('commit', '-q', '-m', `docs(records): fold the decisions fragment into DECISIONS as item${items.length > 1 ? 's' : ''} ${items.join(', ')}`);
      console.log(`folded ${r.folded.map((m) => m.name).join(', ')} as item(s) ${items.join(', ')}`);
    }
    if (!rest.includes('--no-push')) git('push', '--quiet', 'origin', 'HEAD');
    console.log(`#${pr.number} is on main plus its own work at ${git('rev-parse', '--short', 'HEAD')}. Edit the cursor, STATUS or the Command Record now if this landing changes them (commit, push), wait for \`${CI_CHECK}\` on the pushed sha, then land.mjs finish.`);
    return 0;
  }
  if (cmd === 'finish') {
    const pr = holdOrDie(repo);
    const branch = git('rev-parse', '--abbrev-ref', 'HEAD');
    git('fetch', '--quiet', 'origin', branch);
    const head = git('rev-parse', 'HEAD');
    if (head !== git('rev-parse', `origin/${branch}`)) throw new Error('HEAD is not what the branch has on GitHub; push it and wait for its CI');
    if (sh('git', ['merge-base', '--is-ancestor', 'origin/main', 'HEAD'], { allowFail: true }) === null) {
      console.log('main moved under the lock (someone landed out of turn). Run prepare again.');
      return 1;
    }
    const runs = api(`repos/${repo}/commits/${head}/check-runs?check_name=${encodeURIComponent(CI_CHECK)}&per_page=20`).check_runs || [];
    const newest = runs.sort((a, b) => String(b.started_at).localeCompare(String(a.started_at)))[0];
    if (!newest || newest.status !== 'completed') return console.log(`\`${CI_CHECK}\` on ${head.slice(0, 10)}: ${newest ? newest.status : 'not started'}. Wait for it, then finish again.`), 3;
    if (newest.conclusion !== 'success') {
      console.log(`\`${CI_CHECK}\` on ${head.slice(0, 10)} concluded ${newest.conclusion}: ${newest.html_url}. Fix it on the branch, or release the lock while you do.`);
      return 1;
    }
    git('push', '--quiet', 'origin', 'HEAD:main');
    dropLabel(repo, pr.number, LOCK);
    const next = landingState(readPrs(repo)).queue[0];
    console.log(`landed #${pr.number}: main is ${head.slice(0, 10)}; lock released.${next ? ` Next in the queue: #${next.number}.` : ''}`);
    return 0;
  }
  console.error(`land: unknown command ${cmd}`);
  return 2;
}

if (import.meta.main) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (e) {
    console.error(`land: ${e.message}`);
    process.exitCode = 1;
  }
}
