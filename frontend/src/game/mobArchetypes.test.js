import { describe, it, expect } from 'vitest';
import { archetypeFor, ARCHETYPES, DEFAULT_ARCHETYPE, senseFor, MARCHER_SENSE_M } from './mobArchetypes.js';
import { MOB_TYPES } from './mobTypes.js';
import { registerOreheart } from '../missions/caves/caves.ts';

registerOreheart();

describe('whom each kind notices', () => {
  it('a kind nobody designed takes the usual numbers, never none', () => {
    expect(archetypeFor('not-a-mob')).toEqual(DEFAULT_ARCHETYPE);
    expect(archetypeFor(undefined)).toEqual(DEFAULT_ARCHETYPE);
    for (const key of Object.keys(ARCHETYPES)) {
      expect(MOB_TYPES[key]?.passive, key).toBe(false);
      for (const v of Object.values(archetypeFor(key))) expect(v).toBeGreaterThan(0);
      expect(archetypeFor(key).leashMult, `${key} would let go inside its own notice`).toBeGreaterThanOrEqual(1);
    }
  });
});

describe('senseFor: a siege marcher keeps to the brazier', () => {
  it('a marcher senses the player only within MARCHER_SENSE_M, and keeps its leash', () => {
    const a = archetypeFor('zombie');
    expect(senseFor(a, true)).toEqual({ aggroRange: MARCHER_SENSE_M, leashMult: a.leashMult });
    expect(senseFor(a, true).aggroRange).toBeLessThan(a.aggroRange);
  });
  it('a mob routed from the light the player rose at senses nothing and drops any chase', () => {
    for (const t of ['zombie', 'skeleton', 'moss_brute']) {
      const a = archetypeFor(t);
      for (const m of [true, false]) {
        const { aggroRange, leashMult } = senseFor(a, m, true);
        expect(aggroRange, `${t} routed still senses the player`).toBe(0);
        expect(aggroRange * leashMult, `${t} routed keeps a chase`).toBe(0);
      }
    }
  });
  it('any other mob keeps its full sense', () => {
    for (const t of ['zombie', 'duskhound', 'skitterling', 'moss_brute']) {
      const a = archetypeFor(t);
      expect(senseFor(a, false)).toEqual({ aggroRange: a.aggroRange, leashMult: a.leashMult });
    }
  });
});
