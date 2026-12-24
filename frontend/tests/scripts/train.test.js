// The train itself, in a repository of its own (_rehearsal.js), with minutes of a few milliseconds.
import { expect, it, onTestFinished } from 'vitest';
import { rehearsal } from './_rehearsal.js';

it('brings an evening\'s last landing to the second address once its hour is over, though nothing lands after it, and only once', () => {
  const main = rehearsal({ 'src/game.txt': 'old' });
  onTestFinished(main.close);
  main.checkout();
  main.git('push', '-q', 'origin', 'HEAD:refs/heads/live');
  main.land(11, { 'src/game.txt': 'new' });
  main.git('push', '-q', 'origin', 'HEAD:refs/live/asked'); // Vercel has it, and is owed nothing
  main.train(80);
  const given = main.second();
  expect(given.map((sha) => main.git('show', `${sha}:frontend/src/game.txt`))).toEqual(['old', 'new']);
  main.train(80);
  expect(main.second()).toEqual(given);
}, 90_000);
