import { describe, it, expect } from 'vitest';
import { hasHostileEyes, mobFeatures } from '../../src/game/mobFeatures.js';

const DIMS = { bodyW: 1.6, bodyH: 2.0, bodyD: 1.0, headW: 0.9, headH: 0.8, headD: 0.9 };

describe('what tells the creatures apart', () => {
  it('those that walk upright have an arm at each side', () => {
    for (const t of ['zombie', 'skeleton', 'villager']) {
      const arms = mobFeatures(t, DIMS).filter((f) => Math.abs(f.pos[0]) > DIMS.bodyW / 2 && f.box[1] > DIMS.bodyH * 0.4);
      expect(arms.map((f) => Math.sign(f.pos[0])), t).toEqual([-1, 1]);
    }
  });

  it('the boxes follow the body, whatever its size, and a kind with none gets none', () => {
    const big = Object.fromEntries(Object.entries(DIMS).map(([k, v]) => [k, v * 2]));
    for (const t of ['moss_brute', 'cow', 'duskhound', 'emberhusk', 'skitterling']) {
      const small = mobFeatures(t, DIMS);
      expect(small.length, t).toBeGreaterThan(0);
      mobFeatures(t, big).forEach((f, i) => f.pos.forEach((v, a) => expect(v, t).toBeCloseTo(small[i].pos[a] * 2, 10)));
    }
    for (const t of ['pig', 'spider', 'nothing']) expect(mobFeatures(t, DIMS)).toEqual([]);
  });

  it('only a hostile stares with red eyes, and never one that follows the player', () => {
    const foe = { type: 'zombie' };
    expect(hasHostileEyes(foe, { passive: false })).toBe(true);
    expect(hasHostileEyes({ ...foe, isAlly: true }, { passive: false })).toBe(false);
    expect(hasHostileEyes({ ...foe, isCompanion: true }, { passive: false })).toBe(false);
    expect(hasHostileEyes({ type: 'cow' }, { passive: true })).toBe(false);
    expect(hasHostileEyes({ type: 'villager' }, { passive: false })).toBe(false);
  });
});
