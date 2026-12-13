import { describe, it, expect } from 'vitest';
import { lendsRoar, lendPatch, LEND_WAVE } from './hearthLend.js';
import { EMBER_MAX } from '../game/ember.js';

// THE HEARTH LENDS THE ROAR (W3-A task script, R1): the predicate's truth table over its four conditions (night 1, the
// roar learned, the Hearth lit with flame, the bar not full), all 16 rows counted, then the edges of each condition.
const ROW = {
  night: [2, 1],
  unlockedTalents: [{}, { wildheart_roar: 1 }],
  lit: [{ hearthLit: false, hearthFlame: 1 }, { hearthLit: true, hearthFlame: 1 }],
  ember: [EMBER_MAX, 40],
};

describe('lendsRoar: the truth table', () => {
  const rows = [];
  for (let n = 0; n < 2; n++) for (let r = 0; r < 2; r++) for (let l = 0; l < 2; l++) for (let e = 0; e < 2; e++) rows.push([n, r, l, e]);

  it('has 16 rows, and lends on exactly the one where all four hold', () => {
    expect(rows).toHaveLength(16);
    const lent = rows.filter(([n, r, l, e]) => lendsRoar({
      night: ROW.night[n], unlockedTalents: ROW.unlockedTalents[r], ...ROW.lit[l], ember: ROW.ember[e],
    }));
    expect(lent).toEqual([[1, 1, 1, 1]]);
  });

  it('each condition at its edge', () => {
    const all = { night: 1, unlockedTalents: { wildheart_roar: 1 }, hearthLit: true, hearthFlame: 1, ember: 40 };
    expect(lendsRoar(all)).toBe(true);
    expect(lendsRoar({ ...all, night: 0 }), 'the day before the first night').toBe(false);
    expect(lendsRoar({ ...all, night: 3 })).toBe(false);
    expect(lendsRoar({ ...all, unlockedTalents: { wildheart_roar: 0 } })).toBe(false);
    expect(lendsRoar({ ...all, unlockedTalents: undefined })).toBe(false);
    expect(lendsRoar({ ...all, hearthFlame: 0 }), 'lit, but the flame is out').toBe(false);
    expect(lendsRoar({ ...all, hearthLit: undefined }), 'a Hearth not known lit').toBe(false);
    expect(lendsRoar({ ...all, ember: EMBER_MAX - 1 })).toBe(true);
    expect(lendsRoar({ ...all, ember: 0 })).toBe(true);
  });

  it('the lend fills the bar, at wave 3', () => {
    expect(lendPatch()).toEqual({ ember: EMBER_MAX });
    expect(LEND_WAVE).toBe(3);
  });
});
