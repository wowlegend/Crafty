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
 * A HOLDER THAT STOPS must not stall the queue (DECISIONS 2026-12-17: twice that day a session ended its turn holding
 * the lock). So a holder polls CI in the same turn (`finish --wait`) until it lands or releases, and the next `claim`,
 * by anyone, clears a holder that has stopped (`holderIdle`): its `ci ok` finished over 15 minutes ago, or it has no
 * `ci ok` run 30 minutes after it claimed or pushed, or the lock is over 120 minutes old. A stopped holder whose head
 * passed and still sits on main is landed for it; any other goes back in the queue. A first-in-queue that has not
 * claimed 10 minutes after the lock came free is moved to the back by the next claim, so a queued session should
 * also keep calling `claim` in its turn.
 *
 * DECISIONS FRAGMENTS. A lane writes its decisions in its own file, `docs/superpowers/decisions.d/<branch>.md`, as one
 * dated `## ` heading and items numbered `D+1.`, `D+2.`, and refers to them anywhere in the PR as `item D+1`. Under
 * the lock, after main is merged in, `prepare` folds every fragment into the top of DECISIONS.md with the next free
 * numbers and replaces each `D+n` in the files the branch changed. No two PRs can then take one number. A branch that
 * released the lock after a prepare keeps that fold, and main may take its numbers meanwhile: its next merge of main
 * conflicts in DECISIONS.md; `unfold`, run before that merge, returns the fold to the fragment so prepare folds it again.
 *
 *   node scripts/dev/land.mjs status          the lock, the queue and main
 *   node scripts/dev/land.mjs claim [--jump]  take the lock for this branch's PR, or join the queue (exit 3: wait)
 *   node scripts/dev/land.mjs prepare         holding the lock: merge main, collapse a registry row the merge left
 *                                              twice, fold the fragments, commit, build and check the byte
 *                                              budget when what ships changed (--no-build skips it), push
 *   node scripts/dev/land.mjs finish [--wait] holding the lock: `ci ok` green on HEAD and main not moved, then
 *                                              fast-forward main to HEAD and release the lock; --wait polls CI for
 *                                              up to 9 minutes in the one call (exit 3: still running, call again)
 *   node scripts/dev/land.mjs release         give the lock (or the queue place) back without landing
 *   node scripts/dev/land.mjs fold            fold the fragments only (prepare runs this)
 *   node scripts/dev/land.mjs unfold          return a fold that never landed to the fragment, as D+1.. (prepare
 *                                              refuses to run over one)
 *
 * --jump is for a fix to a red main only: it skips the queue, never a lock someone holds.
 * Every command runs main's copy of this file when the branch's differs (runMainCopy); LAND_SELF=1 runs this one.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync, unlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dedupe, RANK } from '../ci/registry-dedupe.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
export const LOCK = 'land:landing';
export const QUEUED = 'land:queued';
// A lock older than this is stale and may be taken: a full CI run with its retries stays well under an hour.
export const STALE_MINUTES = 120;
// A holder whose `ci ok` finished this long ago, and who has neither landed nor pushed since, has stopped working: a
// session that holds the lock polls CI in the same turn (`finish --wait`), so it acts within a minute of the verdict.
export const IDLE_MINUTES = 15;
// A holder with no `ci ok` run on its head this long after it claimed or last pushed never got to CI.
export const NO_CI_MINUTES = 30;
// The first queued PR has this long, from when it became first with the lock free (or it queued, if later), to claim.
export const QUEUE_GRACE_MINUTES = 10;
export const FRAGMENT_DIR = 'docs/superpowers/decisions.d';
export const DECISIONS = 'docs/superpowers/DECISIONS.md';
export const CI_CHECK = 'ci ok';
// The real-GPU look run (.github/workflows/look.yml): its frames are shot on a GPU runner and scored by look-judge.mjs.
// It runs only when a PR touches what a player sees, so a PR without it is not a visual PR.
export const LOOK_CHECK = 'look judge';
// The landing session read the frames itself and accepts a look the judge flagged (or a look run that broke).
export const LOOK_READ = 'look:read';

/**
 * PURE. Whether the look judge lets a PR land. `runs`: the LOOK_CHECK check runs on its head; `labels`: its label
 * names. No run: not a visual PR, land. Newest run not completed: wait (3). Success, or LOOK_READ on the PR: land.
 * Anything else refuses (1), naming the run, because a regressed look lands only once a session has read its frames.
 */
export function lookGate(runs, labels = []) {
  const newest = [...(runs || [])].sort((a, b) => String(b.started_at).localeCompare(String(a.started_at)))[0];
  if (!newest) return { code: 0, say: `no \`${LOOK_CHECK}\` run: not a visual change` };
  if (newest.status !== 'completed') return { code: 3, say: `\`${LOOK_CHECK}\`: ${newest.status}. Wait for its frames, then finish again.` };
  if (newest.conclusion === 'success') return { code: 0, say: `\`${LOOK_CHECK}\` passed: ${newest.html_url}` };
  if (labels.includes(LOOK_READ)) return { code: 0, say: `\`${LOOK_CHECK}\` concluded ${newest.conclusion}, and the frames were read (\`${LOOK_READ}\`): ${newest.html_url}` };
  return { code: 1, say: `\`${LOOK_CHECK}\` concluded ${newest.conclusion}: ${newest.html_url}. Read its frames (the run's look-frames artifact); fix the look, or record why it stands in the PR's DECISIONS item and label the PR \`${LOOK_READ}\`.` };
}

/* ---------- pure: the queue ---------- */

/**
 * PURE. prs: [{ number, title, labels: [name], since: { [label]: ISO time it was last added } }].
 * The holder is the PR that took the lock first; any later holder lost a race and is listed in `contenders`.
 */
export function landingState(prs, now = Date.now(), { freedAt = null } = {}) {
  const holders = prs
    .filter((p) => p.labels.includes(LOCK))
    .map((p) => ({ ...p, at: p.since?.[LOCK] || null }))
    .sort((a, b) => String(a.at).localeCompare(String(b.at)) || a.number - b.number);
  const queue = prs
    .filter((p) => p.labels.includes(QUEUED) && !p.labels.includes(LOCK))
    .map((p) => ({ ...p, at: p.since?.[QUEUED] || null }))
    .sort((a, b) => String(a.at).localeCompare(String(b.at)) || a.number - b.number);
  const holder = holders[0] || null;
  if (holder) Object.assign(holder, holderIdle(holder, now));
  // With the lock free, a first-in-queue that has not claimed in its grace has stopped too (its session ended).
  // Only a known free time counts: with none in the event window, nobody is skipped.
  if (!holder && queue[0] && freedAt) queue[0].late = minutesSince(later(freedAt, queue[0].at), now) > QUEUE_GRACE_MINUTES;
  return { holder, contenders: holders.slice(1), queue };
}

const minutesSince = (iso, now) => (now - Date.parse(iso)) / 60_000;
const later = (a, b) => (!a ? b : !b ? a : Date.parse(a) > Date.parse(b) ? a : b);

/**
 * PURE: whether the lock's holder has stopped, so the next claim may clear it. holder: { at (lock time), headAt
 * (its head commit's time), ci: undefined when not read, null when its head has no `ci ok` run, else { status,
 * conclusion, completedAt } }. green: its head passed, so the clearer can land it for it rather than bump it.
 */
export function holderIdle(holder, now = Date.now()) {
  const { at, headAt, ci } = holder;
  if (!at || minutesSince(at, now) > STALE_MINUTES) return { stale: true, why: `the lock is over ${STALE_MINUTES} min old`, green: ci?.conclusion === 'success' };
  if (ci === undefined) return { stale: false };
  if (ci === null) {
    const since = later(at, headAt);
    return minutesSince(since, now) > NO_CI_MINUTES ? { stale: true, why: `no \`${CI_CHECK}\` run on its head ${NO_CI_MINUTES} min after it claimed or pushed`, green: false } : { stale: false };
  }
  if (ci.status !== 'completed') return { stale: false };
  // From the claim too: a PR whose green run finished while it waited in the queue has acted when it claims, and was
  // cleared 90 s after its claim on 2026-12-17 (#123: `ci ok` done at 08:38, claimed 08:53, cleared by #126 at 08:54).
  const since = later(later(ci.completedAt, headAt), at);
  if (minutesSince(since, now) <= IDLE_MINUTES) return { stale: false };
  return { stale: true, why: `its \`${CI_CHECK}\` ${ci.conclusion === 'success' ? 'passed' : `concluded ${ci.conclusion}`} over ${IDLE_MINUTES} min ago and it has not acted`, green: ci.conclusion === 'success' };
}

/**
 * PURE: what `claim` should do for PR `number`. A stopped holder is cleared by whoever claims next, queued or not:
 * landed for it when its head passed (`landFor`), otherwise put back in the queue (`stale`). Then the queue decides.
 */
export function claimDecision(state, number, { jump = false } = {}) {
  const { holder, queue } = state;
  if (holder && holder.number === number) return { act: 'held' };
  if (holder && !holder.stale) return { act: 'wait', why: `#${holder.number} holds the lock since ${holder.at}`, position: queuePosition(queue, number) };
  const cleared = holder ? { stale: holder.number, landFor: holder.green ? holder.number : null, staleWhy: holder.why } : { stale: null, landFor: null };
  // A late first-in-queue goes to the back; the next queued PR's own claim then takes the turn.
  const skip = !holder && queue[0]?.late && queue[0].number !== number ? queue[0].number : null;
  if (skip) cleared.skip = skip;
  // A queued PR whose `ci ok` is red holds no place ahead of a later one: it cannot land until it is fixed.
  const first = queue.find((p) => p.number !== cleared.stale && p.number !== skip && (p.number === number || p.red !== true));
  if (!jump && first && first.number !== number) return { act: 'wait', why: `#${first.number} is first in the queue`, position: queuePosition(queue, number), ...cleared };
  return { act: 'take', ...cleared };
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

/** PURE: a citation of numbered items, `item 768`, `items 768 and 769`, `items 768 to 783`, with its numbers. */
const CITED_NUMBERS = /\bitems? \d+(?:(?:,| and| or|, and| to) \d+)*/g;

/** PURE: `text` with every cited number in `map` written back as its D+k; other numbers stay. */
export function unnumberCited(text, map) {
  return outsideCode(text, (t) => t.replace(CITED_NUMBERS, (cite) => cite.replace(/\d+/g, (n) => (map[n] !== undefined ? `D+${map[n]}` : n))));
}

/** PURE: the lines of `text` that still hold a number of `map` outside a citation, for the writer to check by hand. */
export function bareNumbers(text, map) {
  const nums = Object.keys(map);
  if (!nums.length) return [];
  const bare = new RegExp(`(?<![\\d.:#+-])(?:${nums.join('|')})(?![\\d%])`);
  return text.split('\n').filter((l) => bare.test(outsideCode(l, (t) => t.replace(CITED_NUMBERS, '')).replace(/`[^`\n]*`/g, '')));
}

/**
 * PURE: undo a fold that never landed (strandedItems), so the next prepare folds it after main. The record's sections
 * (`## ` headings) that open a stranded item come out of it, in their order, as the fragment, each stranded item numbered
 * D+1.. from the lowest; a citation of one, there or (with unnumberCited) in the branch's other files, goes back to its
 * D+k. A section holding a stranded item and one main holds is refused: which way it goes is the writer's call.
 * Returns null when nothing is stranded. #138, 2026-12-18: its sixteen items were renumbered after #141's by hand, and a
 * replacement run twice gave one row the wrong item.
 */
export function unfoldRecord(mainText, headText) {
  const stranded = strandedItems(mainText, headText);
  if (!stranded.length) return null;
  const map = Object.fromEntries([...stranded].sort((a, b) => a - b).map((n, i) => [n, i + 1]));
  const first = headText.search(/^## /m);
  const parts = headText.slice(first).split(/^(?=## )/m);
  const keep = [], out = [];
  for (const part of parts) {
    const opened = [...part.matchAll(/^(\d+)\.\s/gm)].map((m) => Number(m[1]));
    const own = opened.filter((n) => map[n] !== undefined);
    if (!own.length) { keep.push(part); continue; }
    if (own.length !== opened.length) throw new Error(`the section "${part.split('\n')[0]}" holds items main has and items it lacks; move them apart by hand`);
    out.push(part.replace(/^(\d+)(\.\s)/gm, (whole, n, dot) => `D+${map[n]}${dot}`));
  }
  const fragment = unnumberCited(out.join('').trim(), map) + '\n';
  return { record: headText.slice(0, first) + keep.join(''), fragment, map, bare: bareNumbers(fragment, map) };
}

/**
 * PURE: the lines of the branch's cursor that say PR #`number` landed and main's cursor does not hold: prose only a
 * landing makes true, written before one. #123 wrote "Landed, PR #123" into memory/ACTIVE_PLAN.md after its prepare,
 * on 2026-12-14 and again on 2026-12-17, and both times the run failed and the lock was released with the line still
 * on the branch.
 */
export function landedClaims(mainText, headText, number) {
  const onMain = new Set(mainText.split('\n'));
  const pr = new RegExp(`PR #${number}(?!\\d)`);
  return headText.split('\n').filter((l) => /\blanded\b/i.test(l) && pr.test(l) && !onMain.has(l));
}

const PLAN = 'memory/ACTIVE_PLAN.md';

function landedClaimsHere(number, root = ROOT) {
  const mainText = sh('git', ['show', `origin/main:${PLAN}`], { cwd: root, allowFail: true });
  if (mainText === null) return [];
  return landedClaims(mainText, readFileSync(join(root, PLAN), 'utf8'), number);
}

/**
 * PURE: whether prepare builds the merged branch before it pushes: when it differs from main in what ships (app source
 * other than its colocated tests, the dependencies, the build config, the public files). #143 pushed a merge of main
 * whose boot set was 629 B over its byte budget, found 40 minutes later in CI; a build here (about 4 s) finds it first.
 */
export function buildsBeforePush(changed) {
  return changed.some((f) => /^frontend\/(src\/(?!.*\.test\.[jt]sx?$)|public\/|package(-lock)?\.json$|vite\.config\.)/.test(f));
}

/**
 * PURE: of `git grep -n` lines (path:line:text), the placeholders left after a fold: a D+n outside a code span in prose,
 * or a citation of one (`item D+n`) in code. The fragments and the files that teach the notation hold them by design.
 * #138's items were renumbered by hand, and two of its citations reached main as D+15 and D+16.
 */
export function strayPlaceholders(grepLines) {
  return grepLines.filter((line) => {
    const m = /^([^:]+):\d+:(.*)$/.exec(line);
    if (!m || m[1].startsWith(`${FRAGMENT_DIR}/`) || NOTATION_FILES.includes(m[1])) return false;
    const bare = m[2].replace(/`[^`\n]*`/g, '');
    if (/\.(m?js|cjs|jsx)$/.test(m[1])) return /\bitems?\b[^;]*\bD\+\d+\b/.test(bare);
    return /\.(md|jsonl|json|html|txt)$/.test(m[1]) && /\bD\+\d+\b/.test(bare);
  });
}

/**
 * The merged branch's build, checked by the byte budget in a scratch dir, then knip in both of CI's modes (about 3 s
 * each); null when all pass, else what failed. #148 pushed a second name for one constant, which knip reports as a
 * duplicate export, and CI failed on it 40 minutes later.
 */
function budgetCheck() {
  const out = join(tmpdir(), `land-build-${process.pid}`);
  const app = join(ROOT, 'frontend');
  try {
    const build = spawnSync('npx', ['vite', 'build', '--logLevel', 'error', '--outDir', out, '--emptyOutDir'], { cwd: app, encoding: 'utf8' });
    if (build.status !== 0) return `the build failed:\n${(build.stderr || build.stdout).trim().split('\n').slice(-8).join('\n')}`;
    const budget = spawnSync('node', ['scripts/ci/bundle-budget.mjs'], { cwd: app, encoding: 'utf8', env: { ...process.env, BUNDLE_BUDGET_DIR: out } });
    if (budget.status !== 0) return (budget.stdout + budget.stderr).split('\n').filter((l) => l.includes('\u2718')).join('\n');
    for (const args of [['knip'], ['knip', '--production']]) {
      const k = spawnSync('npx', args, { cwd: app, encoding: 'utf8' });
      if (k.status !== 0) return `${args.join(' ')} failed:\n${(k.stdout + k.stderr).trim().split('\n').slice(0, 12).join('\n')}`;
    }
    return null;
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

/**
 * PURE: the folded items, of those main lacks, that stop prepare. None while main is already in the branch: nothing
 * landed since the fold, so its numbers still follow main's, and a second prepare (a CI rerun's commit, a fragment
 * added under the lock) folds after them. #146 was refused its own fold when it only added a commit.
 */
export function strandedBlocking(stranded, mainInHead) {
  return mainInHead ? [] : stranded;
}

/** What to do with stranded items, for the refusal and the release's warning. */
const STRANDED_HELP = 'Before merging main, run land.mjs unfold: it returns them to the fragment as D+1.., with their citations in the branch\'s own lines, so the next prepare numbers them after main.';

function strandedHere(root = ROOT) {
  const mainText = sh('git', ['show', `origin/main:${DECISIONS}`], { cwd: root, allowFail: true });
  if (mainText === null) return [];
  return strandedItems(mainText, readFileSync(join(root, DECISIONS), 'utf8'));
}

/** PURE: a branch name as a fragment's file name. */
/**
 * PURE: what to tell a holder whose merge of main conflicted. A conflict in DECISIONS.md after an earlier prepare is
 * the fold that prepare made then: main has since taken those numbers, so the fold has to come back out (a revert, not
 * a hand merge, which would keep the stale numbers) and prepare folds the fragment again with the next free ones.
 */
export function conflictAdvice(conflicts, prNumber) {
  const files = conflicts.split('\n').filter(Boolean);
  const lines = [`main does not merge cleanly into #${prNumber}. Conflicts:`, ...files];
  if (files.includes(DECISIONS)) {
    lines.push(`If an earlier prepare folded this branch's fragment, abort the merge, \`git revert\` that fold commit (the one titled "fold the decisions fragment"), commit, then run prepare again: it numbers the fragment anew.`);
  }
  lines.push('Otherwise resolve them, commit the merge, then run prepare again.');
  return lines.join('\n');
}

export const fragmentName = (branch) => `${branch.replace(/[^A-Za-z0-9._-]+/g, '-')}.md`;

/**
 * The lock's rules are main's. Each session runs land.mjs from its own branch, so a branch cut before a fix to these
 * rules would apply the rules main had replaced: #132's older copy cleared #128 84 seconds after its claim, under the
 * idle rule main had changed that morning. So a run whose copy differs from main's runs main's copy instead, written
 * beside this file so its relative imports resolve. LAND_SELF set runs this copy: a lane trying its own change here.
 */
export const MAIN_COPY = '.land-main.mjs';
export function runMainCopy(args, { self, mainText, env, write, run }) {
  if (env.LAND_SELF || !mainText || mainText.trim() === self.trim()) return null;
  write(MAIN_COPY, `${mainText.trim()}\n`);
  return run(MAIN_COPY, args, { ...env, LAND_SELF: 'main' });
}

/* ---------- effects ---------- */

function sh(cmd, args, { cwd = ROOT, input, allowFail = false } = {}) {
  try {
    // The registry alone is over a megabyte, the default output cap.
    return execFileSync(cmd, args, { cwd, encoding: 'utf8', input, maxBuffer: 64 * 1024 * 1024, stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'] }).trim();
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
    const pr = { number: p.number, title: p.title, branch: p.head.ref, sha: p.head.sha, labels, since: mine ? labelSince(repo, p.number) : {}, red: labels.includes(QUEUED) ? ciRed(repo, p.head.sha) : false };
    // The holder's CI decides whether it has stopped (holderIdle); a queued PR's only whether it is red.
    if (labels.includes(LOCK)) Object.assign(pr, headCi(repo, p.head.sha));
    return pr;
  });
}

function headCi(repo, sha) {
  const runs = api(`repos/${repo}/commits/${sha}/check-runs?check_name=${encodeURIComponent(CI_CHECK)}&per_page=20`).check_runs || [];
  const newest = runs.sort((a, b) => String(b.started_at).localeCompare(String(a.started_at)))[0];
  const headAt = api(`repos/${repo}/commits/${sha}`)?.commit?.committer?.date || null;
  if (newest) return { headAt, ci: { status: newest.status, conclusion: newest.conclusion, completedAt: newest.completed_at, url: newest.html_url } };
  // `ci ok` is the workflow's last job, so it has no check run while the other jobs still run: read the run itself.
  const wf = api(`repos/${repo}/actions/runs?head_sha=${sha}&per_page=20`)?.workflow_runs || [];
  const running = wf.find((r) => r.name === 'CI' && r.status !== 'completed');
  return { headAt, ci: running ? { status: running.status, conclusion: null, completedAt: null, url: running.html_url } : null };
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
  lines.push(h ? `lock        #${h.number} ${h.title} (since ${h.at}${h.stale ? `; STOPPED: ${h.why}; the next claim ${h.green ? 'lands it' : 'requeues it'}` : ''})` : 'lock        free');
  for (const c of state.contenders) lines.push(`            #${c.number} also carries ${LOCK} (lost the race; it should release)`);
  lines.push(`queue       ${state.queue.length ? state.queue.map((p, i) => `${i + 1}. #${p.number} (${p.at}${p.late ? `; missed its turn, the next claim moves it back` : ''})`).join('  ') : 'empty'}`);
  return lines;
}

const describe = (state, main) => [`main        ${main.slice(0, 10)}`, ...describeLanding(state)].join('\n');

/**
 * When the first in the queue got its turn: with the lock free (its newest label event a removal), the newest lock or
 * queue label event, since a skip moves the queue on and each new first gets its own grace. Events come newest first.
 */
function freedAt(repo) {
  const events = (api(`repos/${repo}/issues/events?per_page=100`) || []).filter((e) => e.event === 'labeled' || e.event === 'unlabeled');
  const lock = events.find((e) => e.label?.name === LOCK);
  if (lock?.event !== 'unlabeled') return null;
  return events.find((e) => e.label?.name === LOCK || e.label?.name === QUEUED).created_at;
}

/** Reads GitHub: the open PRs' landing labels and the holder's CI, as landingState takes them. */
export const readLanding = (repo) => landingState(readPrs(repo), Date.now(), { freedAt: freedAt(repo) });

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

/**
 * PURE: `head` with unnumberCited applied to its lines that `main` lacks: the branch's own lines. A line main holds keeps
 * its numbers, so main's citation of an item it gave the stranded number is not taken for the branch's.
 */
export function unnumberOwnLines(head, main, map) {
  const onMain = new Set(main.split('\n'));
  const bare = [];
  const text = head.split('\n').map((l) => {
    if (onMain.has(l)) return l;
    const after = unnumberCited(l, map);
    bare.push(...bareNumbers(after, map));
    return after;
  }).join('\n');
  return { text, bare };
}

export function unfoldInTree(root = ROOT) {
  if (sh('git', ['rev-parse', '-q', '--verify', 'MERGE_HEAD'], { cwd: root, allowFail: true })) {
    throw new Error('a merge is in progress: abort it (git merge --abort), unfold, then merge main');
  }
  const show = (rel) => sh('git', ['show', `origin/main:${rel}`], { cwd: root, allowFail: true });
  const r = unfoldRecord(show(DECISIONS) ?? '', readFileSync(join(root, DECISIONS), 'utf8'));
  if (!r) return null;
  const branch = sh('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: root });
  const fragment = `${FRAGMENT_DIR}/${fragmentName(branch)}`;
  if (existsSync(join(root, fragment))) throw new Error(`${fragment} exists: fold it or move its items into the record first`);
  writeFileSync(join(root, DECISIONS), r.record);
  writeFileSync(join(root, fragment), r.fragment);
  const changed = [DECISIONS, fragment];
  const bare = r.bare.map((l) => `${fragment}: ${l}`);
  const touched = (sh('git', ['diff', '--name-only', '--diff-filter=AM', 'origin/main', '--'], { cwd: root, allowFail: true }) || '').split('\n').filter(Boolean);
  for (const { rel } of foldTargets(touched)) {
    const abs = join(root, rel);
    if (!existsSync(abs)) continue;
    const before = readFileSync(abs, 'utf8');
    const { text, bare: left } = unnumberOwnLines(before, show(rel) ?? '', r.map);
    bare.push(...left.map((l) => `${rel}: ${l.slice(0, 160)}`));
    if (text !== before) {
      writeFileSync(abs, text);
      changed.push(rel);
    }
  }
  return { map: r.map, changed, bare };
}

function main(argv) {
  const [cmd = 'status', ...rest] = argv;
  const known = { claim: ['--jump'], prepare: ['--no-push', '--no-build'], finish: ['--wait'] }[cmd] || [];
  const unknown = rest.filter((a) => !known.includes(a));
  if (unknown.length) throw new Error(`${cmd} takes ${known.length ? known.join(' ') : 'no options'}; got ${unknown.join(' ')}`);
  if (cmd === 'unfold') {
    git('fetch', '--quiet', 'origin', 'main');
    const r = unfoldInTree();
    if (!r) return console.log('nothing to unfold: every item this branch\'s record numbers is on main'), 0;
    console.log(`unfolded items ${Object.keys(r.map).join(', ')} to D+1..D+${Object.keys(r.map).length}; changed ${r.changed.join(', ')}`);
    if (r.bare.length) console.log(`check these lines by hand: a stranded number outside a citation stays as written\n${r.bare.join('\n')}`);
    console.log('Commit them, then run prepare.');
    return 0;
  }
  if (cmd === 'fold') {
    const r = foldInTree();
    console.log(r.folded.length ? r.folded.map((m) => `folded ${m.name} as items ${Object.values(m.map).join(', ')}`).join('\n') : 'no fragments to fold');
    return 0;
  }
  const repo = slug();
  git('fetch', '--quiet', 'origin', 'main');
  if (cmd === 'status') {
    console.log(describe(readLanding(repo), git('rev-parse', 'origin/main')));
    return 0;
  }
  if (cmd === 'claim') {
    const prs = readPrs(repo);
    const pr = currentPr(repo, prs);
    const d = claimDecision(landingState(prs, Date.now(), { freedAt: freedAt(repo) }), pr.number, { jump: rest.includes('--jump') });
    if (d.act === 'held') return console.log(`#${pr.number} holds the lock. Next: land.mjs prepare`), 0;
    if (d.stale) clearStopped(repo, prs.find((p) => p.number === d.stale), d);
    if (d.skip) {
      dropLabel(repo, d.skip, QUEUED);
      addLabel(repo, d.skip, QUEUED);
      console.log(`#${d.skip} did not claim its turn within ${QUEUE_GRACE_MINUTES} min of the lock coming free; it goes to the back of the queue`);
    }
    if (d.act === 'wait') {
      if (!pr.labels.includes(QUEUED)) addLabel(repo, pr.number, QUEUED);
      console.log(`queued: #${pr.number} is number ${d.position}; ${d.why}. Run claim again when that one lands.`);
      return 3;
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
    const claims = landedClaimsHere(pr.number);
    if (claims.length) console.log(`WARNING: ${PLAN} says #${pr.number} landed and it has not; return these lines to main's wording:\n${claims.join('\n')}`);
    return 0;
  }
  if (cmd === 'prepare') {
    const pr = holdOrDie(repo);
    if (git('status', '--porcelain')) throw new Error('the tree has uncommitted changes; commit or stash them first');
    const mainInHead = sh('git', ['merge-base', '--is-ancestor', 'origin/main', 'HEAD'], { allowFail: true }) !== null;
    const stranded = strandedBlocking(strandedHere(), mainInHead);
    if (stranded.length) {
      console.log(`this branch's DECISIONS holds item(s) ${stranded.join(', ')} that main does not: a fold that never landed. ${STRANDED_HELP}`);
      return 1;
    }
    let mergeError = null;
    const before = git('rev-parse', 'HEAD');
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
        ? conflictAdvice(conflicts, pr.number)
        : `main merged into #${pr.number} without conflicts, but the merge commit was refused: ${mergeError}\nThe merge is staged: fix what the hook names, commit it, then run prepare again.`);
      return 1;
    }
    // The registry merges by union, so a row edited on both sides comes out twice, and the fold's commit hook refuses a
    // repeated id: collapse them in a commit of their own before folding.
    const reg = join(ROOT, 'memory/registry.jsonl');
    const once = registryAfterMerge(git('rev-parse', 'HEAD') !== before, readFileSync(reg, 'utf8'), (...a) => sh('git', a, { allowFail: true }));
    if (once.conflicts.length) {
      console.log(`main merged into #${pr.number}, but registry id(s) ${once.conflicts.join(', ')} appear twice at the same state with different text: both sides edited them, neither copy is main's, or the merge base's registry could not be read. Merge each by hand in memory/registry.jsonl, commit, then run prepare again.`);
      return 1;
    }
    if (once.collapsed.length) {
      writeFileSync(reg, once.text);
      git('add', '--', 'memory/registry.jsonl');
      git('commit', '-q', '-m', 'records: one row per id after the merge from main');
      console.log(`collapsed ${once.collapsed.length} registry id(s) the merge left twice: ${once.collapsed.join(', ')}`);
    }
    const r = foldInTree();
    if (r.folded.length) {
      git('add', '-A', '--', ...r.changed);
      const items = r.folded.flatMap((m) => Object.values(m.map));
      git('commit', '-q', '-m', `docs(records): fold the decisions fragment into DECISIONS as item${items.length > 1 ? 's' : ''} ${items.join(', ')}`);
      console.log(`folded ${r.folded.map((m) => m.name).join(', ')} as item(s) ${items.join(', ')}`);
    }
    const strays = strayPlaceholders((sh('git', ['grep', '-nI', '-E', 'D\\+[0-9]'], { allowFail: true }) || '').split('\n'));
    if (strays.length) {
      console.log(`#${pr.number} still cites D+n placeholders after the fold, so nothing was pushed: write each item's number, commit, then run prepare again.\n${strays.join('\n')}`);
      return 1;
    }
    const ships = git('diff', '--name-only', 'origin/main', 'HEAD').split('\n').filter(Boolean);
    if (!rest.includes('--no-build') && buildsBeforePush(ships)) {
      const over = budgetCheck();
      if (over) {
        console.log(`#${pr.number}'s merge with main fails its build, byte budget or knip, so nothing was pushed:\n${over}\nFix it (a budget raise is recorded as a decision), commit, then run prepare again (the merge and fold stand).`);
        return 1;
      }
    }
    if (!rest.includes('--no-push')) git('push', '--quiet', 'origin', 'HEAD');
    console.log(`#${pr.number} is on main plus its own work at ${git('rev-parse', '--short', 'HEAD')}. Edit the cursor, STATUS or the Command Record now if this landing changes them (commit, push), wait for \`${CI_CHECK}\` on the pushed sha, then land.mjs finish.`);
    return 0;
  }
  if (cmd === 'finish') {
    // --wait polls in this one call for up to 9 minutes (under a 10-minute shell limit); exit 3 means call it again.
    const until = Date.now() + (rest.includes('--wait') ? 9 * 60_000 : 0);
    for (;;) {
      const code = finish(repo);
      if (code !== 3 || Date.now() >= until) return code;
      execFileSync('sleep', ['30']);
    }
  }
  console.error(`land: unknown command ${cmd}`);
  return 2;
}

/**
 * The registry collapse for prepare. The merge to read is the one prepare just made, or else the newest merge this
 * lane holds that main does not: a merge that conflicted is committed by hand, and the next prepare's merge of main is
 * then a no-op, yet the union already doubled the rows that both sides edited.
 * @param {boolean} madeNow prepare's own merge made a commit
 * @param {string} text the registry at HEAD
 * @param {(...args: string[]) => string|null} gitRead runs git and gives its trimmed output, or null when it fails
 * @returns {{text?: string, collapsed: string[], conflicts: string[]}}
 */
export function registryAfterMerge(madeNow, text, gitRead) {
  const merge = madeNow ? 'HEAD' : gitRead('rev-list', '--merges', '-1', 'origin/main..HEAD');
  if (!merge) return { conflicts: [], collapsed: [] };
  const base = gitRead('merge-base', `${merge}^1`, `${merge}^2`);
  const at = (ref) => (ref && gitRead('show', `${ref}:memory/registry.jsonl`)) || '';
  const baseText = at(base);
  // Read as empty, the base would make every doubled row look new on both sides, and main's copy would win.
  if (!baseText) return { conflicts: doubledIds(text), collapsed: [] };
  return collapseAfterMerge(text, at('origin/main'), baseText);
}

/** PURE. The ids that appear more than once in a registry text, in order of first appearance. */
export function doubledIds(text) {
  const seen = new Map();
  for (const line of String(text).split('\n')) {
    let id = null;
    try {
      id = line.trim() ? JSON.parse(line)?.id : null;
    } catch {
      id = null;
    }
    if (typeof id === 'string') seen.set(id, (seen.get(id) || 0) + 1);
  }
  return [...seen].filter(([, n]) => n > 1).map(([id]) => id);
}

/**
 * PURE. One registry row per id after merging main in: where an id comes out twice and one copy is main's own line,
 * that copy stays, since main is what landed, unless another copy is further along (closed is final, so a row this
 * branch closed stays closed though main still holds it open), or main never changed the row since the merge base
 * and this branch did: union also repeats a row edited on one side only when a neighbouring row changed on the other,
 * and main's copy is then the stale one. Where both sides changed the row since the merge base and neither is further
 * along, it is a conflict: keeping either copy would drop the other side's note. Any other repeat goes by
 * registry-dedupe (the copy furthest along). The kept row takes the first copy's place.
 * @param {string} text the merged registry
 * @param {string} mainText main's registry
 * @param {string} [baseText] the registry at the merge base
 * @returns {{text: string, collapsed: string[], conflicts: string[]}}
 */
export function collapseAfterMerge(text, mainText, baseText = '') {
  const rowOf = (line) => {
    try {
      const row = line.trim() ? JSON.parse(line) : null;
      return row && typeof row.id === 'string' ? row : null;
    } catch {
      return null;
    }
  };
  const idOf = (line) => rowOf(line)?.id ?? null;
  const rank = (line) => RANK[rowOf(line)?.state] ?? -1;
  const byId = (t) => {
    const m = new Map();
    for (const line of t.split('\n')) {
      const id = idOf(line);
      if (id) m.set(id, line);
    }
    return m;
  };
  const onMain = byId(mainText);
  const onBase = byId(baseText);
  const lines = text.split('\n');
  const copies = new Map();
  lines.forEach((line, i) => {
    const id = idOf(line);
    if (id) copies.set(id, [...(copies.get(id) || []), i]);
  });
  const drop = new Set();
  const collapsed = [];
  for (const [id, at] of copies) {
    if (at.length < 2) continue;
    const mainAt = at.find((i) => lines[i] === onMain.get(id));
    if (mainAt === undefined || at.some((i) => rank(lines[i]) > rank(lines[mainAt]))) continue;
    const ours = at.filter((i) => lines[i] !== lines[mainAt]);
    const mainUntouched = onBase.get(id) === lines[mainAt];
    // Left doubled, registry-dedupe names it as a same-state clash for a hand merge.
    if (onBase.has(id) && !mainUntouched && ours.some((i) => lines[i] !== onBase.get(id) && rank(lines[i]) === rank(lines[mainAt]))) continue;
    lines[at[0]] = mainUntouched && ours.length === 1 && rank(lines[ours[0]]) >= rank(lines[mainAt]) ? lines[ours[0]] : lines[mainAt];
    for (const i of at.slice(1)) drop.add(i);
    collapsed.push(id);
  }
  const rest = dedupe(lines.filter((_, i) => !drop.has(i)).join('\n'));
  if (rest.conflicts.length) return { text, collapsed: [], conflicts: rest.conflicts };
  return { text: rest.text, collapsed: [...collapsed, ...rest.collapsed.map((c) => c.id)], conflicts: [] };
}

/** Clear a stopped holder: land its head when that passed and main has not moved past it, else requeue it. */
function clearStopped(repo, holder, d) {
  if (d.landFor && holder) {
    git('fetch', '--quiet', 'origin', `refs/pull/${holder.number}/head`);
    const sha = git('rev-parse', 'FETCH_HEAD');
    if (sha === holder.sha && sh('git', ['merge-base', '--is-ancestor', 'origin/main', sha], { allowFail: true }) !== null) {
      git('push', '--quiet', 'origin', `${sha}:main`);
      git('fetch', '--quiet', 'origin', 'main');
      dropLabel(repo, holder.number, LOCK);
      console.log(`#${holder.number} had stopped holding the lock (${d.staleWhy}) with \`${CI_CHECK}\` green on ${sha.slice(0, 10)}: landed it for it, main is ${sha.slice(0, 10)}`);
      return;
    }
  }
  dropLabel(repo, d.stale, LOCK);
  addLabel(repo, d.stale, QUEUED);
  console.log(`#${d.stale} had stopped holding the lock (${d.staleWhy}); it goes back in the queue`);
}

function finish(repo) {
  {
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
    const look = lookGate(api(`repos/${repo}/commits/${head}/check-runs?check_name=${encodeURIComponent(LOOK_CHECK)}&per_page=20`).check_runs, pr.labels);
    console.log(look.say);
    if (look.code !== 0) return look.code;
    // The sha whose verdict was read, not HEAD: a --wait poll lasts minutes, and a commit made in this worktree meanwhile
    // moved HEAD to a sha with no verdict, which main's strict check then refused (#157, 2026-12-20).
    git('push', '--quiet', 'origin', `${head}:main`);
    dropLabel(repo, pr.number, LOCK);
    const next = landingState(readPrs(repo)).queue[0];
    console.log(`landed #${pr.number}: main is ${head.slice(0, 10)}; lock released.${next ? ` Next in the queue: #${next.number}.` : ''}`);
    return 0;
  }
}

if (import.meta.main) {
  try {
    const args = process.argv.slice(2);
    const here = dirname(fileURLToPath(import.meta.url));
    const onMain = () => {
      sh('git', ['fetch', '--quiet', 'origin', 'main'], { allowFail: true });
      return sh('git', ['show', 'origin/main:frontend/scripts/dev/land.mjs'], { allowFail: true });
    };
    const ran = process.env.LAND_SELF ? null : runMainCopy(args, {
      self: readFileSync(fileURLToPath(import.meta.url), 'utf8'),
      mainText: onMain(),
      env: process.env,
      write: (name, text) => writeFileSync(join(here, name), text),
      run: (name, argv, env) => spawnSync(process.execPath, [join(here, name), ...argv], { stdio: 'inherit', env }).status ?? 1,
    });
    process.exitCode = ran ?? main(args);
  } catch (e) {
    console.error(`land: ${e.message}`);
    process.exitCode = 1;
  }
}
