// The guard played whole, one full suite after the other, in a repository of its own (_rehearsal.js).
import { expect, it, onTestFinished } from 'vitest';
import { rehearsal } from './_rehearsal.js';

const GAME = { 'src/game.txt': 'plays', 'src/a.txt': 'old', 'src/b.txt': 'old', 'tests/e2e/a.spec.js': 'a.txt old', 'tests/e2e/b.spec.js': 'b.txt old' };
const start = () => { const main = rehearsal(GAME); onTestFinished(main.close); return main; };
const BAD = { 'src/game.txt': 'throws' }, MOVED = { 'src/b.txt': 'new' }, other = (n) => ({ [`src/o${n}.txt`]: 'x' });

it('takes back the landing that broke the game, asks no hook of a person\'s, and what it tells the PR brings the change back', () => {
  const main = start();
  main.land(11, other(11));
  main.land(12, BAD);
  main.land(13, other(13));
  expect(main.suite().says).toMatch(/^#12 broke the game, reverted in/);
  main.checkout();
  expect(main.read('src/game.txt')).toBe('plays');
  const [words] = main.told(12);
  main.git('revert', '--no-edit', /git revert (\w+)/.exec(words)[1]);
  expect(main.read('src/game.txt')).toBe('throws');
});
