import { describe, expect, it } from 'vitest';
import { AFFIXES, facesBlow, HARDEST, kindFor, MARKED_FROM_LEVEL, rollAffix, rollTrait, TRAIT_ON, TRAITS } from './traits.ts';
import { kindOf } from './mobMoves.ts';

const rolls = Array.from({ length: 60 }, (_, i) => i / 60);

describe('those who answer one routine', () => {
  it('come one new kind at a time, none on the first day, and only on the kinds that have the body for it', () => {
    let met = 0;
    for (let day = 0; day <= TRAITS.length + 1; day++) {
      const seen = new Set<string>();
      for (const type of ['zombie', 'emberhusk', 'spider', 'duskhound', 'skeleton', 'moss_brute', 'pig']) for (const w of rolls) {
        const t = rollTrait(type, day, 0, w);
        if (t) { seen.add(t); expect(TRAIT_ON[t]).toContain(type); }
      }
      expect(seen.size, `day ${day}`).toBe(Math.min(day, TRAITS.length));
      expect(seen.size - met, `day ${day}`).toBeLessThanOrEqual(1);
      met = seen.size;
    }
    expect(rollTrait('zombie', 9, 0.9, 0), 'everybody has one').toBeNull();
  });
  it('fight with their own kind\'s moves, so that each has a body that can make them', () => {
    for (const t of TRAITS) for (const type of TRAIT_ON[t]) {
      const moves = Object.keys(kindFor(type, t).moves);
      expect(moves.length, `${t} ${type}`).toBeGreaterThan(0);
      expect(Object.keys(kindOf(type).moves), `${t} ${type}`).toEqual(expect.arrayContaining(moves));
    }
  });
  it('hit on a friend\'s page as hard as on the page that runs them', () => {
    for (const t of TRAITS) for (const type of TRAIT_ON[t]) for (const m of Object.values(kindFor(type, t).moves)) expect(m.hurt ?? 1, `${t} ${type}`).toBeLessThanOrEqual(HARDEST);
  });
  it('a shield covers the front and not the back', () => {
    const e = { position: { x: 0, y: 0, z: 0 }, rotation: 0 } as never; // it looks along +z
    expect([facesBlow(e, { x: 0, z: 3 }), facesBlow(e, { x: 3, z: 0 }), facesBlow(e, { x: 0, z: -3 })]).toEqual([true, true, false]);
  });
  it('marked ones are rare, and not met before a player has learnt the plain ones', () => {
    expect(rolls.map((r) => rollAffix('zombie', MARKED_FROM_LEVEL - 1, r, r)).some(Boolean)).toBe(false);
    expect(rolls.filter((r) => rollAffix('zombie', MARKED_FROM_LEVEL, r, 0.5)).length / rolls.length).toBeLessThan(0.1);
    expect(new Set(rolls.map((w) => rollAffix('zombie', 9, 0, w))).size).toBe(AFFIXES.length);
  });
});
