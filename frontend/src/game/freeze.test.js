import { it, expect } from 'vitest';
import { spellSlowFactor } from './freeze.js';

it('a chilled monster is slow until the cold wears off', () => {
  expect([{}, { spellSlowMult: 0.3, spellSlowUntil: 200 }, { spellSlowMult: 0.3, spellSlowUntil: 100 }].map((e) => spellSlowFactor(e, 100))).toEqual([1, 0.3, 1]);
});
