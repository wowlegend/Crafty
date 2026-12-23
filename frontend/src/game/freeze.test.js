import { describe, it, expect } from 'vitest';
import { spellSlowFactor } from './freeze.js';

describe('a slow stamped on a monster', () => {
  it('spellSlowFactor: 1 when there is no active freeze, the mult while active, 1 after expiry', () => {
    expect(spellSlowFactor(null, 100)).toBe(1);
    expect(spellSlowFactor({}, 100)).toBe(1);
    expect(spellSlowFactor({ spellSlowMult: 0.3, spellSlowUntil: 200 }, 100)).toBeCloseTo(0.3, 5);
    expect(spellSlowFactor({ spellSlowMult: 0.3, spellSlowUntil: 200 }, 200)).toBe(1); // expired
    expect(spellSlowFactor({ spellSlowMult: 5, spellSlowUntil: 200 }, 100)).toBe(1); // malformed mult ignored
  });
});
