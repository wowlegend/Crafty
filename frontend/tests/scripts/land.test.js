import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { landingState, claimDecision, holderIdle, IDLE_MINUTES, NO_CI_MINUTES, QUEUE_GRACE_MINUTES, nextItem, fragmentMap, renumber, renumberCited, insertEntry, foldAll, fragmentName, strandedItems, unfoldRecord, unnumberCited, unnumberOwnLines, bareNumbers, landedClaims, collapseAfterMerge, registryAfterMerge, foldTargets, LOCK, QUEUED, STALE_MINUTES, lookGate, LOOK_READ, conflictAdvice, DECISIONS, runMainCopy, MAIN_COPY, buildsBeforePush, strayPlaceholders, strandedBlocking } from '../../scripts/dev/land.mjs';

// The landing queue's rules (DECISIONS 2026-12-13): who holds the lock, who lands next, and how a decisions fragment
// becomes numbered items at landing. The GitHub calls are thin; the choices are these pure functions.

const ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const NOW = Date.parse('2026-12-13T12:00:00Z');
const ago = (min) => new Date(NOW - min * 60_000).toISOString();
const pr = (number, labels, since = {}) => ({ number, title: `pr ${number}`, labels, since });

describe('landingState', () => {
  it('the earliest lock label holds; a later one is a contender; the queue runs oldest first', () => {
    const s = landingState([
      pr(5, [QUEUED], { [QUEUED]: ago(5) }),
      pr(9, [LOCK], { [LOCK]: ago(3) }),
      pr(7, [LOCK], { [LOCK]: ago(10) }),
      pr(4, [QUEUED], { [QUEUED]: ago(30) }),
      pr(3, []),
    ], NOW);
    expect(s.holder.number).toBe(7);
    expect(s.holder.stale).toBe(false);
    expect(s.contenders.map((p) => p.number)).toEqual([9]);
    expect(s.queue.map((p) => p.number)).toEqual([4, 5]);
  });

  it(`a lock older than ${STALE_MINUTES} minutes is stale`, () => {
    expect(landingState([pr(7, [LOCK], { [LOCK]: ago(STALE_MINUTES + 1) })], NOW).holder.stale).toBe(true);
    expect(landingState([pr(7, [LOCK], { [LOCK]: ago(STALE_MINUTES - 1) })], NOW).holder.stale).toBe(false);
  });
});

describe('claimDecision', () => {
  const state = (prs) => landingState(prs, NOW);
  it('waits behind a live lock and reports its place', () => {
    const d = claimDecision(state([pr(7, [LOCK], { [LOCK]: ago(10) }), pr(4, [QUEUED], { [QUEUED]: ago(30) })]), 8);
    expect(d).toMatchObject({ act: 'wait', position: 2 });
  });
  it('a free lock goes to the first in the queue, not to a later PR', () => {
    const s = state([pr(4, [QUEUED], { [QUEUED]: ago(30) }), pr(8, [QUEUED], { [QUEUED]: ago(2) })]);
    expect(claimDecision(s, 8).act).toBe('wait');
    expect(claimDecision(s, 4).act).toBe('take');
  });
  it('--jump skips the queue but never a live lock', () => {
    expect(claimDecision(state([pr(4, [QUEUED], { [QUEUED]: ago(30) })]), 8, { jump: true }).act).toBe('take');
    expect(claimDecision(state([pr(7, [LOCK], { [LOCK]: ago(10) })]), 8, { jump: true }).act).toBe('wait');
  });
  it('a queued PR whose ci ok is red holds no place ahead of a later one', () => {
    const red = { ...pr(4, [QUEUED], { [QUEUED]: ago(30) }), red: true };
    const s = state([red, pr(8, [QUEUED], { [QUEUED]: ago(20) }), pr(9, [QUEUED], { [QUEUED]: ago(10) })]);
    expect(claimDecision(s, 8).act).toBe('take');
    expect(claimDecision(s, 9)).toMatchObject({ act: 'wait', why: '#8 is first in the queue' });
    expect(claimDecision(s, 4).act).toBe('take');
  });
  it('the holder is told it holds', () => {
    expect(claimDecision(state([pr(7, [LOCK], { [LOCK]: ago(1) })]), 7).act).toBe('held');
  });
  it('a stale lock may be taken, and names whose', () => {
    expect(claimDecision(state([pr(7, [LOCK], { [LOCK]: ago(STALE_MINUTES + 5) })]), 8)).toMatchObject({ act: 'take', stale: 7, landFor: null });
  });
  it('a stopped holder is cleared by any claim, and the queue then decides who takes the lock', () => {
    const stopped = { ...pr(7, [LOCK], { [LOCK]: ago(60) }), headAt: ago(50), ci: { status: 'completed', conclusion: 'success', completedAt: ago(IDLE_MINUTES + 1) } };
    const s = state([stopped, pr(4, [QUEUED], { [QUEUED]: ago(30) })]);
    expect(claimDecision(s, 8)).toMatchObject({ act: 'wait', stale: 7, landFor: 7 });
    expect(claimDecision(s, 4)).toMatchObject({ act: 'take', stale: 7, landFor: 7 });
  });
  it('a stopped holder whose CI failed is requeued, not landed', () => {
    const red = { ...pr(7, [LOCK], { [LOCK]: ago(60) }), headAt: ago(50), ci: { status: 'completed', conclusion: 'failure', completedAt: ago(IDLE_MINUTES + 1) } };
    expect(claimDecision(state([red]), 8)).toMatchObject({ act: 'take', stale: 7, landFor: null });
  });
});

describe('a first-in-queue that does not claim its turn', () => {
  const q = (freedMin) => landingState([pr(4, [QUEUED], { [QUEUED]: ago(60) }), pr(8, [QUEUED], { [QUEUED]: ago(50) })], NOW, { freedAt: ago(freedMin) });
  it(`keeps its turn for ${QUEUE_GRACE_MINUTES} minutes after the lock comes free`, () => {
    expect(q(QUEUE_GRACE_MINUTES - 1).queue[0].late).toBe(false);
    expect(claimDecision(q(QUEUE_GRACE_MINUTES - 1), 8)).toMatchObject({ act: 'wait' });
  });
  it('then goes to the back, and the next queued claim takes the lock', () => {
    const s = q(QUEUE_GRACE_MINUTES + 1);
    expect(s.queue[0].late).toBe(true);
    expect(claimDecision(s, 8)).toMatchObject({ act: 'take', skip: 4 });
    expect(claimDecision(s, 4)).toMatchObject({ act: 'take' });
    expect(claimDecision(s, 9)).toMatchObject({ act: 'wait', skip: 4 });
  });
  it('with no known free time nobody is skipped', () => {
    const s = landingState([pr(4, [QUEUED], { [QUEUED]: ago(600) }), pr(8, [QUEUED], { [QUEUED]: ago(500) })], NOW);
    expect(claimDecision(s, 8)).toMatchObject({ act: 'wait' });
  });
  it('a lock held is never a late queue', () => {
    const s = landingState([pr(7, [LOCK], { [LOCK]: ago(5) }), pr(4, [QUEUED], { [QUEUED]: ago(60) })], NOW, { freedAt: ago(90) });
    expect(s.queue[0].late).toBeUndefined();
  });
});

describe('holderIdle', () => {
  const h = (over) => ({ at: ago(40), headAt: ago(35), ...over });
  it('a holder whose CI is still running holds, however long the run', () => {
    expect(holderIdle(h({ ci: { status: 'in_progress', conclusion: null, completedAt: null } }), NOW).stale).toBe(false);
  });
  it(`a finished CI is acted on within ${IDLE_MINUTES} minutes, or the holder has stopped`, () => {
    const done = (min, conclusion = 'success') => h({ ci: { status: 'completed', conclusion, completedAt: ago(min) } });
    expect(holderIdle(done(IDLE_MINUTES - 1), NOW).stale).toBe(false);
    expect(holderIdle(done(IDLE_MINUTES + 1), NOW)).toMatchObject({ stale: true, green: true });
    expect(holderIdle(done(IDLE_MINUTES + 1, 'failure'), NOW)).toMatchObject({ stale: true, green: false });
  });
  it('a claim on a head whose CI finished long ago starts the clock again', () => {
    const late = (claimedMin) => h({ at: ago(claimedMin), headAt: ago(60), ci: { status: 'completed', conclusion: 'success', completedAt: ago(55) } });
    expect(holderIdle(late(1), NOW).stale).toBe(false);
    expect(holderIdle(late(IDLE_MINUTES - 1), NOW).stale).toBe(false);
    expect(holderIdle(late(IDLE_MINUTES + 1), NOW)).toMatchObject({ stale: true, green: true });
  });
  it('a claim after the verdict means the holder is still working: a green run that finished while it was queued', () => {
    expect(holderIdle(h({ at: ago(2), headAt: ago(50), ci: { status: 'completed', conclusion: 'success', completedAt: ago(IDLE_MINUTES + 10) } }), NOW).stale).toBe(false);
  });
  it('a push after the verdict means the holder is still working', () => {
    expect(holderIdle(h({ headAt: ago(2), ci: { status: 'completed', conclusion: 'failure', completedAt: ago(IDLE_MINUTES + 10) } }), NOW).stale).toBe(false);
  });
  it(`no CI run on the head ${NO_CI_MINUTES} minutes after the claim or the last push has stopped`, () => {
    expect(holderIdle(h({ at: ago(NO_CI_MINUTES + 1), headAt: ago(NO_CI_MINUTES + 5), ci: null }), NOW).stale).toBe(true);
    expect(holderIdle(h({ at: ago(NO_CI_MINUTES + 1), headAt: ago(5), ci: null }), NOW).stale).toBe(false);
  });
  it('a holder whose CI was not read keeps only the age rule', () => {
    expect(holderIdle(h({ ci: undefined }), NOW).stale).toBe(false);
  });
});

const RECORD = `# Crafty — Decision Record

> header

---

## 2026-12-09 (older) — [KEVIN] "x"

594. **the last one.**
     1. a nested list that is not an item

593. **before it.**
`;

const FRAGMENT = `## 2026-12-13 (the landing queue) — [KEVIN] "y"

D+1. **one PR lands at a time.** See item D+2.

D+2. **numbers are given at landing.**
`;

describe('the DECISIONS fold', () => {
  it('nextItem is one past the largest number that opens a line', () => {
    expect(nextItem(RECORD)).toBe(595);
  });

  it('a fragment maps D+1.. to the next numbers and refuses a real number or a gap', () => {
    expect(fragmentMap(FRAGMENT, 595)).toEqual({ 1: 595, 2: 596 });
    expect(() => fragmentMap('## h\n\n595. **x**\n', 595)).toThrow(/real number/);
    expect(() => fragmentMap('## h\n\nD+1. a\n\nD+3. b\n', 595)).toThrow(/D\+1, D\+2/);
    expect(() => fragmentMap('## h\n\nD+1. a, see D+4\n', 595)).toThrow(/D\+4 names no item/);
    expect(() => fragmentMap('D+1. a\n', 595)).toThrow(/heading/);
  });

  it('renumber replaces only the placeholders it maps', () => {
    expect(renumber('item D+1 and D+2; ID+1 and D+9 stay', { 1: 595, 2: 596 })).toBe('item 595 and 596; ID+1 and D+9 stay');
  });

  it('in code, a citation is renumbered and arithmetic on a D is not', () => {
    const map = { 1: 602, 2: 603, 3: 604 };
    expect(renumberCited('// the siege (item D+1)\nconst n = D+1;', map)).toBe('// the siege (item 602)\nconst n = D+1;');
    expect(renumberCited(' * items D+1, D+2 and D+3 say why', map)).toBe(' * items 602, 603 and 604 say why');
    expect(renumberCited('see item D+9', map)).toBe('see item D+9');
  });

  it('a placeholder in a code span describes the format and is left as written', () => {
    expect(renumber('write items `D+1`, `D+2` and cite `item D+1`; this is item D+1', { 1: 595, 2: 596 })).toBe('write items `D+1`, `D+2` and cite `item D+1`; this is item 595');
    expect(fragmentMap('## h\n\nD+1. **a**, cite as `item D+7`\n', 595)).toEqual({ 1: 595 });
  });

  it('the entry goes above the newest dated heading, below the header', () => {
    const out = insertEntry(RECORD, '## new\n\n595. x');
    expect(out.indexOf('> header')).toBeLessThan(out.indexOf('## new'));
    expect(out.indexOf('## new')).toBeLessThan(out.indexOf('## 2026-12-09'));
  });

  it('two fragments open at once get distinct numbers, the later-named on top', () => {
    const { text, maps } = foldAll(RECORD, [
      { name: 'b.md', text: '## 2026-12-13 (b)\n\nD+1. **b one.**\n' },
      { name: 'a.md', text: FRAGMENT },
    ]);
    expect(maps).toEqual([{ name: 'a.md', map: { 1: 595, 2: 596 } }, { name: 'b.md', map: { 1: 597 } }]);
    expect(text).toMatch(/^595\. \*\*one PR lands at a time\.\*\* See item 596\.$/m);
    expect(text).toMatch(/^597\. \*\*b one\.\*\*$/m);
    expect(text.indexOf('(b)')).toBeLessThan(text.indexOf('(the landing queue)'));
    expect(text).not.toMatch(/D\+\d/);
    expect(nextItem(text)).toBe(598);
  });

  it('a branch name becomes a safe file name', () => {
    expect(fragmentName('claude/project-thread-dlkw9e')).toBe('claude-project-thread-dlkw9e.md');
  });
});

describe('foldTargets', () => {
  it('renumbers the branch refs but never the files that teach the notation', () => {
    const touched = [
      'docs/superpowers/DECISIONS.md',
      'docs/superpowers/decisions.d/x.md',
      'memory/registry.jsonl',
      'frontend/src/game/lights.js',
      'frontend/scripts/dev/land.mjs',
      'frontend/tests/scripts/land.test.js',
      'frontend/public/a.png',
    ];
    expect(foldTargets(touched)).toEqual([
      { rel: 'memory/registry.jsonl', code: false },
      { rel: 'frontend/src/game/lights.js', code: true },
    ]);
  });
});

describe('strandedItems', () => {
  const main = '# DECISIONS\n\n## 2026-12-14\n\n619. **the dragon two**\n\n618. **the dragon**\n\n617. **older**\n';
  it('names a fold that main never got: numbers it lacks and numbers it gave to another item', () => {
    const head = '# DECISIONS\n\n## 2026-12-14\n\n620. **beat c**\n\n619. **beat b**\n\n618. **beat a**\n\n617. **older**\n';
    expect(strandedItems(main, head)).toEqual([620, 619, 618]);
  });
  it('names nothing on a branch whose record is main\'s, or main\'s plus nothing of its own', () => {
    expect(strandedItems(main, main)).toEqual([]);
    expect(strandedItems(main + '\n616. **oldest**\n', main)).toEqual([]);
  });
});

describe('unfold: a fold that never landed goes back to the fragment', () => {
  const MAIN = '# DECISIONS\n\n## 2026-12-14 (old)\n\n617. **older**\n';
  const FRAG = '## 2026-12-18 (lane)\n\nD+2. **second**, after item D+1.\n\nD+1. **first**; items D+1 to D+2 land together.\n';
  const folded = () => foldAll(MAIN, [{ name: 'lane.md', text: FRAG }]).text;

  it('returns the record to main\'s and the fragment to its D+1.., so the next fold numbers it after main', () => {
    const r = unfoldRecord(MAIN, folded());
    expect(r.record).toBe(MAIN);
    expect(r.fragment).toBe(FRAG);
    expect(r.map).toEqual({ 618: 1, 619: 2 });
    const moved = MAIN.replace('## 2026-12-14 (old)', '## 2026-12-18 (other)\n\n619. **theirs b**\n\n618. **theirs a**\n\n## 2026-12-14 (old)');
    const again = foldAll(moved, [{ name: 'lane.md', text: r.fragment }]).text;
    expect(again).toMatch(/^621\. \*\*second\*\*, after item 620\.$/m);
    expect(again).toMatch(/^620\. \*\*first\*\*; items 620 to 621 land together\.$/m);
  });

  it('is null with nothing stranded, and refuses a section holding items main has beside items it lacks', () => {
    expect(unfoldRecord(MAIN, MAIN)).toBeNull();
    const mixed = MAIN.replace('617. **older**', '618. **new**\n\n617. **older**');
    expect(() => unfoldRecord(MAIN, mixed)).toThrow(/move them apart by hand/);
  });

  it('writes back cited numbers only, and keeps the lines main holds', () => {
    const map = { 618: 1, 619: 2 };
    expect(unnumberCited('items 618, 619 and 617; `item 618` stays', map)).toBe('items D+1, D+2 and 617; `item 618` stays');
    const main = 'main cites item 618, its own\nshared';
    const head = 'main cites item 618, its own\nshared\nthe branch cites item 618 and (619)';
    const r = unnumberOwnLines(head, main, map);
    expect(r.text).toBe('main cites item 618, its own\nshared\nthe branch cites item D+1 and (619)');
    expect(r.bare).toEqual(['the branch cites item D+1 and (619)']);
    expect(bareNumbers('6190 MB, D+619, 618%', map)).toEqual([]);
  });
});

describe('landedClaims', () => {
  const main = '# Cursor\n\n**Queued, PR #123** (items D+1 to D+46).\n**Landed, PR #120** (the lock).\n';
  it('names a line that says this PR landed and main does not hold', () => {
    const head = '# Cursor\n\n**Landed, PR #123** (items 629 to 674).\n**Landed, PR #120** (the lock).\n';
    expect(landedClaims(main, head, 123)).toEqual(['**Landed, PR #123** (items 629 to 674).']);
  });
  it('names nothing for main\'s own lines, another PR, or a number that only starts with this one', () => {
    expect(landedClaims(main, main, 123)).toEqual([]);
    expect(landedClaims(main, main, 120)).toEqual([]);
    expect(landedClaims(main, main + '**Landed, PR #1234** (later).\n', 123)).toEqual([]);
  });
});

describe('collapseAfterMerge: one registry row per id after merging main in', () => {
  const row = (id, extra = {}) => JSON.stringify({ id, state: 'open', ...extra });
  it('keeps main\'s own copy of an id the merge left twice, at the first copy\'s place, even at the same state', () => {
    const mainText = [row('a', { note: 'main' }), row('b')].join('\n');
    const merged = [row('a', { note: 'branch' }), row('b'), row('c'), row('a', { note: 'main' })].join('\n');
    const r = collapseAfterMerge(merged, mainText);
    expect(r.conflicts).toEqual([]);
    expect(r.collapsed).toEqual(['a']);
    expect(r.text.split('\n')).toEqual([row('a', { note: 'main' }), row('b'), row('c')]);
  });
  it('keeps a copy this branch closed over main\'s open one: closed is final (#137, j1-pressure)', () => {
    const mainText = row('j', { note: 'main' });
    const merged = [row('j', { note: 'main' }), row('k'), row('j', { state: 'closed', closedBy: 'abc' })].join('\n');
    const r = collapseAfterMerge(merged, mainText);
    expect(r.collapsed).toEqual(['j']);
    expect(r.text.split('\n')).toEqual([row('j', { state: 'closed', closedBy: 'abc' }), row('k')]);
  });
  it('keeps this branch\'s edit where main never changed the row since the merge base (#138: three notes lost)', () => {
    const base = [row('n', { note: 'old' }), row('m')].join('\n');
    const mainText = [row('n', { note: 'old' }), row('m', { note: 'main moved' })].join('\n');
    const merged = [row('n', { note: 'old' }), row('m', { note: 'main moved' }), row('n', { note: 'old, then ours' }), row('m')].join('\n');
    const r = collapseAfterMerge(merged, mainText, base);
    expect(r.conflicts).toEqual([]);
    expect(r.text.split('\n')).toEqual([row('n', { note: 'old, then ours' }), row('m', { note: 'main moved' })]);
  });
  it('never takes a stale reopened copy over main\'s closed row, untouched or not: closed is final', () => {
    const closed = row('c', { state: 'closed', closedBy: 'abc' });
    const r = collapseAfterMerge([closed, row('c', { note: 'reopened' })].join('\n'), closed, closed);
    expect(r.text).toBe(closed);
  });
  it('falls back to the copy furthest along where neither is main\'s, and names a same-state clash for a hand merge', () => {
    const merged = [row('x'), row('x', { state: 'closed' })].join('\n');
    expect(collapseAfterMerge(merged, '').text).toBe(row('x', { state: 'closed' }));
    const clash = [row('y', { note: 1 }), row('y', { note: 2 })].join('\n');
    expect(collapseAfterMerge(clash, '')).toEqual({ text: clash, collapsed: [], conflicts: ['y'] });
  });
  it('leaves a registry with no repeated id as it was', () => {
    const t = [row('a'), row('b')].join('\n') + '\n';
    expect(collapseAfterMerge(t, t)).toEqual({ text: t, collapsed: [], conflicts: [] });
  });
  it('names a row both sides edited since the merge base for a hand merge, rather than drop this branch\'s note (#147)', () => {
    const base = row('s', { note: 'old' });
    const mainText = row('s', { note: 'old, then main' });
    const merged = [row('s', { note: 'old, then ours' }), row('t'), mainText].join('\n');
    expect(collapseAfterMerge(merged, mainText, base)).toEqual({ text: merged, collapsed: [], conflicts: ['s'] });
  });
});

describe('registryAfterMerge: prepare collapses the merge a conflict left for a hand commit', () => {
  const row = (id, extra = {}) => JSON.stringify({ id, state: 'open', ...extra });
  const mainText = [row('a', { note: 'main' }), row('b')].join('\n');
  const doubled = [row('a', { note: 'branch' }), row('b'), row('a', { note: 'main' })].join('\n');
  const fakeGit = (laneMerge) => (...args) => {
    const cmd = args.join(' ');
    if (cmd === 'rev-list --merges -1 origin/main..HEAD') return laneMerge;
    if (cmd.startsWith('merge-base ')) return 'B';
    if (cmd === 'show origin/main:memory/registry.jsonl') return mainText;
    if (cmd === 'show B:memory/registry.jsonl') return row('b');
    return null;
  };
  it('after a merge committed by hand, the no-op merge of main still collapses the rows it doubled (#147)', () => {
    const r = registryAfterMerge(false, doubled, fakeGit('M'));
    expect(r.conflicts).toEqual([]);
    expect(r.collapsed).toEqual(['a']);
    expect(r.text.split('\n')).toEqual([row('a', { note: 'main' }), row('b')]);
  });
  it('asks for a hand merge of every doubled row when the merge base registry cannot be read, rather than let main win (#149)', () => {
    const noBase = (...args) => (args.join(' ').startsWith('show B:') ? null : fakeGit('M')(...args));
    expect(registryAfterMerge(false, doubled, noBase)).toEqual({ conflicts: ['a'], collapsed: [] });
  });
  it('reads the merge prepare just made, and leaves a lane with no merge of its own alone', () => {
    expect(registryAfterMerge(true, doubled, fakeGit(null)).collapsed).toEqual(['a']);
    expect(registryAfterMerge(false, doubled, fakeGit(null))).toEqual({ conflicts: [], collapsed: [] });
  });
});

describe('lookGate: a visual PR lands on its real-GPU look verdict', () => {
  const run = (status, conclusion, started_at = '2026-12-13T10:00:00Z') => ({ status, conclusion, started_at, html_url: 'u' });
  it('no look run is not a visual PR: land', () => {
    expect(lookGate([], []).code).toBe(0);
  });
  it('a look run still going waits', () => {
    expect(lookGate([run('queued', null)], []).code).toBe(3);
  });
  it('a passed look lands', () => {
    expect(lookGate([run('completed', 'success')], []).code).toBe(0);
  });
  it('a regressed look refuses, unless the frames were read and the PR says so', () => {
    expect(lookGate([run('completed', 'failure')], []).code).toBe(1);
    expect(lookGate([run('completed', 'failure')], [LOOK_READ]).code).toBe(0);
  });
  it('the newest run decides: an old pass does not cover a new failure', () => {
    const runs = [run('completed', 'success', '2026-12-13T09:00:00Z'), run('completed', 'failure', '2026-12-13T11:00:00Z')];
    expect(lookGate(runs, []).code).toBe(1);
  });
});

describe('conflictAdvice: what prepare says when main does not merge', () => {
  it('a DECISIONS conflict names the stale fold and the revert that clears it', () => {
    const say = conflictAdvice(`${DECISIONS}\nsrc/a.js`, 126);
    expect(say).toContain('#126');
    expect(say).toContain('src/a.js');
    expect(say).toMatch(/git revert/);
  });
  it('a conflict elsewhere is resolved by hand, with no word of a fold', () => {
    const say = conflictAdvice('src/a.js', 126);
    expect(say).toContain('src/a.js');
    expect(say).not.toMatch(/revert/);
  });
});

describe('runMainCopy: the lock runs under main\'s rules', () => {
  const harness = (self, mainText, env = {}) => {
    const calls = { wrote: [], ran: [] };
    const out = runMainCopy(['claim'], {
      self, mainText, env,
      write: (name, text) => calls.wrote.push([name, text]),
      run: (name, argv, e) => { calls.ran.push([name, argv, e.LAND_SELF]); return 3; },
    });
    return { out, ...calls };
  };
  it('a branch whose copy differs from main\'s runs main\'s, with its arguments, and returns its exit code', () => {
    const r = harness('old rules\n', 'new rules\n');
    expect(r.wrote).toEqual([[MAIN_COPY, 'new rules\n']]);
    expect(r.ran).toEqual([[MAIN_COPY, ['claim'], 'main']]);
    expect(r.out).toBe(3);
  });
  it('the same copy, no main to read, or LAND_SELF set: this copy runs', () => {
    for (const r of [harness('rules\n', 'rules'), harness('old', null), harness('old', 'new', { LAND_SELF: '1' })]) {
      expect(r.out).toBeNull();
      expect(r.ran).toEqual([]);
    }
  });
});

describe('every decisions fragment folds', () => {
  // A merge that drops a fragment's dated heading, or puts a real number on an item, is refused by prepare under the
  // lock (#128, 2026-12-17); this finds it on the push, before the claim.
  it('each file in decisions.d passes the fold\'s own check', () => {
    const dir = join(ROOT_DIR, 'docs/superpowers/decisions.d');
    const names = readdirSync(dir).filter((n) => n.endsWith('.md') && n !== 'README.md');
    for (const name of names) expect(() => fragmentMap(readFileSync(join(dir, name), 'utf8'), 1, name), name).not.toThrow();
  });
});

describe('prepare builds before it pushes', () => {
  it('builds when the merged branch differs from main in what ships', () => {
    expect(buildsBeforePush(['frontend/src/game/simRandom.js'])).toBe(true);
    expect(buildsBeforePush(['memory/registry.jsonl', 'frontend/package.json'])).toBe(true);
    expect(buildsBeforePush(['frontend/package-lock.json'])).toBe(true);
    expect(buildsBeforePush(['frontend/vite.config.js'])).toBe(true);
    expect(buildsBeforePush(['frontend/public/sw.js'])).toBe(true);
  });
  it('skips the build for records, tests and scripts alone', () => {
    expect(buildsBeforePush([])).toBe(false);
    expect(buildsBeforePush(['memory/registry.jsonl', 'docs/superpowers/DECISIONS.md'])).toBe(false);
    expect(buildsBeforePush(['frontend/tests/e2e/first-night.spec.js', 'frontend/scripts/dev/land.mjs'])).toBe(false);
    expect(buildsBeforePush(['frontend/src/game/simRandom.test.js'])).toBe(false);
  });
});

describe('prepare refuses a placeholder the fold left', () => {
  it('finds a D+n in prose and a cited one in code', () => {
    const lines = [
      'memory/registry.jsonl:854:{"note": "Decided and fixed (D+15): the fireball scales"}',
      'frontend/src/systems/dragonDamagePath.test.jsx:79:    // pays whoever lands the last blow (DECISIONS item D+16).',
      'docs/superpowers/specs/x.md:3:as items D+2 and D+3 say',
      'frontend/tests/gates/x.test.js:6: * (DECISIONS items 797 and D+2): the fold renumbers only a citation that opens on D+n',
    ];
    expect(strayPlaceholders(lines)).toEqual(lines);
  });
  it('leaves the notation in code spans, the fragments, the manual and bare code', () => {
    expect(strayPlaceholders([
      'CLAUDE.md:62:as items `D+1`, `D+2`, numbered at landing',
      'docs/superpowers/decisions.d/claude-x.md:4:D+1. **An item.** As item D+2 says.',
      'frontend/scripts/dev/land.mjs:26: * dated heading and items numbered D+1., D+2.',
      'frontend/tests/scripts/land.test.js:9:    expect(renumber("item D+1", map))',
      'frontend/src/game/x.js:5:  const k = D+1;',
      'frontend/package-lock.json:6043:      "integrity": "sha512-HbrHDKD+0B2X4",',
      '',
    ])).toEqual([]);
  });
});

describe('a fold is stranded only once main moves', () => {
  it('blocks while main has landed something the branch lacks, not while main is already in it', () => {
    expect(strandedBlocking([800, 801], false)).toEqual([800, 801]);
    expect(strandedBlocking([800, 801], true)).toEqual([]);
    expect(strandedBlocking([], false)).toEqual([]);
  });
});
