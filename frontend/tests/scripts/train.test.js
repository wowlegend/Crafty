// The train itself, in a repository of its own (_rehearsal.js), with minutes of a few milliseconds.
import { expect, it, onTestFinished } from 'vitest';
import { rehearsal } from './_rehearsal.js';

/** A main that both addresses serve. */
function served(files) {
  const main = rehearsal(files);
  onTestFinished(main.close);
  main.has('refs/heads/live');
  main.has('refs/live/asked');
  return main;
}
const given = (main) => main.second().map((sha) => main.git('show', `${sha}:frontend/src/game.txt`));

it('brings an evening\'s last landing to crafty.neondrop.gg once its hour is over, though nothing lands after it, and only once', () => {
  const main = served({ 'src/game.txt': 'old' });
  main.land(11, { 'src/game.txt': 'new' });
  main.has('refs/live/asked'); // Vercel has it, and is owed nothing
  main.train(80);
  expect(given(main)).toEqual(['old', 'new']);
  main.train(80);
  expect(given(main)).toEqual(['old', 'new']);
}, 90_000);

it('gives crafty.neondrop.gg no game known to be broken, whatever Vercel is given', () => {
  const main = served({ 'src/game.txt': 'plays', 'tests/e2e/a.spec.js': 'game.txt plays' });
  main.land(11, { 'src/game.txt': 'throws', '../.github/workflows/x.yml': 'on: push' }); // the guard may not take a workflow back
  expect(main.suite().says).toMatch(/^#11 broke the game.*not reverted/);
  main.train(80);
  expect(given(main)).toEqual(['plays']);
}, 90_000);

it('tries again when crafty.neondrop.gg had a bad moment, and waits beside a pull request that lands by hand', () => {
  const main = served({ 'src/game.txt': 'old' });
  main.land(11, { 'src/game.txt': 'new' });
  main.has('refs/live/asked');
  main.refuseOnce('refs/heads/live');
  main.byHand(5);
  main.train(80);
  expect(given(main)).toEqual(['old', 'new']);
}, 90_000);
