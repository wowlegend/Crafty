// F throws, T strikes, and neither goes while the game is not being played.
import { it, expect } from 'vitest';
import { routeExpressVerb } from '../../src/input/expressVerbs.js';

const LIVE = { active: true, isAlive: true };

it('F throws, T strikes, and no other key does either', () => {
  expect(['KeyF', 'KeyT', 'KeyG', 'Digit1', 'Space'].map((code) => routeExpressVerb(code, LIVE))).toEqual(['cast', 'melee', null, null, null]);
});

it('nor do they for the dead, or behind a panel', () => {
  for (const code of ['KeyF', 'KeyT']) for (const off of [{ isAlive: false }, { active: false }]) expect(routeExpressVerb(code, { ...LIVE, ...off })).toBeNull();
});
