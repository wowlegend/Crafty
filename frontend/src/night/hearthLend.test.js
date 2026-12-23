import { describe, it, expect } from 'vitest';
import { lendsRoar, lendPatch, LEND_WAVE } from './hearthLend.js';
import { EMBER_MAX } from '../game/ember.js';

describe('the Hearth lends its fire', () => {
  it('on night 1, while it burns, to a fire that is not full', () => {
    const all = { night: 1, hearthLit: true, hearthFlame: 1, ember: 40 };
    expect(lendsRoar(all)).toBe(true);
    expect(lendsRoar({ ...all, ember: EMBER_MAX - 1 })).toBe(true);
    for (const [why, not] of [['the day before', { night: 0 }], ['a later night', { night: 3 }], ['the flame is out', { hearthFlame: 0 }], ['not known lit', { hearthLit: undefined }], ['full already', { ember: EMBER_MAX }]]) {
      expect(lendsRoar({ ...all, ...not }), why).toBe(false);
    }
  });

  it('the lend fills the bar, at wave 3', () => {
    expect(lendPatch()).toEqual({ ember: EMBER_MAX });
    expect(LEND_WAVE).toBe(3);
  });
});
