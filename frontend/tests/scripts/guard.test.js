// The guard played whole, one full suite after the other, in a repository of its own (_rehearsal.js).
import { expect, it, onTestFinished, vi } from 'vitest';
import { search, under, undone } from '../../scripts/ci/guard.mjs';
import { whole } from '../../scripts/ci/live.mjs';
import { rehearsal } from './_rehearsal.js';

// Every command of the guard is a process of its own, two hundred to a suite: two seconds, and many more on a machine that has no time.
vi.setConfig({ testTimeout: 90_000 });

const GAME = { 'src/game.txt': 'plays', 'src/a.txt': 'old', 'src/b.txt': 'old', 'tests/e2e/a.spec.js': 'a.txt old', 'tests/e2e/b.spec.js': 'b.txt old' };
const start = (more) => { const main = rehearsal({ ...GAME, ...more }); onTestFinished(main.close); return main; };
const BAD = { 'src/game.txt': 'throws' }, MOVED = { 'src/b.txt': 'new' }, other = (n) => ({ [`src/o${n}.txt`]: 'x' });

it('takes back the landing that broke the game, asks no hook of a person\'s, and what it tells the PR brings the change back', () => {
  const main = start();
  main.land(11, other(11));
  main.land(12, BAD);
  main.land(13, other(13));
  main.git('push', '-q', 'origin', 'HEAD:refs/heads/live'); // crafty.neondrop.gg has it too, since this very minute
  expect(main.suite().says).toMatch(/^#12 broke the game, reverted in/);
  main.checkout();
  expect(main.read('src/game.txt')).toBe('plays');
  expect(main.second().at(-1)).toBe(main.git('rev-parse', 'HEAD'));
  const [words] = main.told(12);
  main.git('revert', '--no-edit', /git revert (\w+)/.exec(words)[1]);
  expect(main.read('src/game.txt')).toBe('throws');
});

it('puts a break that came while the game was broken on its own landing, and none on the one that was taken back', () => {
  const main = start({ 'src/c.txt': 'old', 'tests/e2e/c.spec.js': 'c.txt old' });
  main.land(12, { ...BAD, 'tests/e2e/c.spec.js': null }); // its revert brings that spec back
  main.land(13, { ...MOVED, 'src/c.txt': 'new' });
  main.land(14, other(14));
  expect(main.suite().says).toMatch(/^#12 broke the game, reverted in/);
  expect(main.suite().says).toBe('#13 broke b, c: fix the game or the spec');
  expect([12, 13, 14].map((n) => main.told(n).length)).toEqual([1, 1, 0]);
});

it('names every landing it can be when a crash that somebody else mended hides which, and tells each all that it broke', () => {
  const main = start();
  main.land(11, other(11));
  main.land(12, { ...MOVED, 'tests/e2e/a.spec.js': 'throws' });
  main.land(13, { 'src/a.txt': 'new' });
  main.land(14, { 'tests/e2e/a.spec.js': 'a.txt old' });
  main.land(15, other(15));
  expect(main.suite().says).toBe('one of #12, #13, #14 broke a: fix the game or the spec; #12 broke b: fix the game or the spec');
  expect([11, 12, 13, 14, 15].map((n) => main.told(n).map((words) => /`(\w)\.spec\.js`/.exec(words)[1]).join())).toEqual(['', 'a,b', 'a', 'a', '']);
});

it('finds what came with the landing that mended the game while the guard was still looking', () => {
  const main = start();
  main.land(11, other(11));
  main.land(12, BAD);
  main.has('refs/heads/live');
  expect(main.suite({ meanwhile: () => main.land(13, { 'src/game.txt': 'plays', ...MOVED }) }).says).toMatch(/^#12 broke the game, not reverted, main is past it at \w+ \(a, b\)/);
  expect(main.second().at(-1), 'players do not wait for the hour of the mend').toBe(main.git('rev-parse', 'origin/main'));
  expect(main.suite().says).toBe('one of #12, #13 broke b: fix the game or the spec');
  expect([11, 12, 13].map((n) => main.told(n).length)).toEqual([0, 1, 1]);
});

it('tells the PR that broke a spec, whatever somebody else wrote there before it', () => {
  const main = start();
  main.land(11, MOVED);
  main.writes('a-stranger', 11, 'x\n- `b.spec.js` (plays): x\n\nPosted by the guard (`frontend/scripts/ci/guard.mjs`).');
  main.suite();
  main.suite();
  expect(main.told(11)).toHaveLength(1);
});

it('calls a crash that does not come again in the suite of the revert itself unsteady, and main good', () => {
  const main = start();
  main.land(12, BAD);
  main.suite();
  expect(main.suite({ once: { a: true } }).says).toBe('nothing broke; unsteady: a');
});

it('looks as far back as it has to: a new spec that is red at once, and one that passed more pushes ago than GitHub lists on a page', () => {
  const main = start();
  main.land(11, { ...MOVED, 'src/a.txt': 'later' });
  main.land(12, { 'tests/e2e/a.spec.js': 'a.txt later' });
  for (let n = 13; n < 17; n++) main.land(n, other(n));
  // The last commit on which all was well is six pushes back.
  // One of its machines ran into its time limit, so GitHub calls the run cancelled: what it found is known to the next all the same.
  const cut = main.suite({ cut: true }).says;
  expect(cut).toBe('1 of 2 pieces reported; #11 broke b: fix the game or the spec');
  expect(whole(cut)).toBe(false);
  main.land(17, { 'tests/e2e/c.spec.js': 'throws' });
  const { says, asked } = main.suite();
  expect(says).toMatch(/^#17 broke the game, reverted in \w+ \(c\); still failing: b$/);
  expect(asked).toBe(3); // on the head, and before it is taken back on the landing and on main: where there is no such spec yet nothing runs
});

it('finds the one that did it among any landings, or all it can be where a crash hides which, in few commits', () => {
  for (let n = 1; n <= 9; n++) for (let bad = 0; bad < n; bad++) for (let from = 0; from <= n; from++) for (let to = from; to < n; to++) {
    // What crashes from `from` until before `to` hides the break of `bad`, which fails from there on.
    const spec = { file: 'b', lo: 0, hi: n - 1 }, asked = [];
    search([spec], (i) => { asked.push(i); return { hidden: i >= from && i < to ? ['b'] : [], bad: i >= bad ? ['b'] : [] }; });
    const why = JSON.stringify({ n, bad, from, to, asked });
    // Whoever landed while it crashed, and the one that mended it: then it fails, and before it nobody knew.
    expect([spec.lo, spec.hi], why).toEqual(from < to && bad >= from && bad <= to ? [from, to] : [bad, bad]);
    expect(asked.length, why).toBeLessThanOrEqual(2 * Math.ceil(Math.log2(n + 1)));
  }
});

it('knows what was taken back, and what stood on it', () => {
  const pr = (n, more) => ({ before: `c${n}`, after: `d${n}`, pr: n, ...more }), hand = (n, more) => pr(n, { pr: null, ...more });
  // #2 came back once more after it was taken back. The last undoes one that is not in the line.
  const line = undone([pr(1), pr(2), hand(3), hand(4, { undoes: 'd3' }), hand(5, { undoes: '#2' }), pr(2), hand(6, { undoes: '#9' })]);
  expect(line.map((u) => u.gone ?? (u.sound ? 'sound' : ''))).toEqual(['', 4, 3, 'sound', 'sound', '', '']);
  expect([0, 1, 2, 3, 4, 5].map((i) => under(line, i).length)).toEqual([0, 1, 2, 1, 0, 0]);
});
