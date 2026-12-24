import { describe, it, expect, vi, afterEach } from 'vitest';
import { solveMeleeDamage, mitigateDamage } from '../combat/damage';

// These cases pin a roll through Math.random; the game draws from its seeded streams (src/game/simRandom.js),
// so route those streams back to Math.random here.
vi.mock('../game/simRandom.js', () => ({ simStream: () => () => Math.random(), simSeed: () => 0, pinSimRolls: () => {} }));

// S3-M2 T0: the damage path's FIRST characterization (the de-monolith charter rule:
// characterize before anything around it moves). Values pinned from the live formulas.
afterEach(() => vi.restoreAllMocks());

describe('solveMeleeDamage', () => {
  it('base formula at no-crit: weapon + STR*1.5', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.999); // never crit
    const r = solveMeleeDamage({ strength: 10, agility: 10 }, 5);
    expect(r).toEqual({ damage: 20, isCrit: false }); // 5 + 15
  });
  it('crit doubles; chance = 5% + AGI*0.5%, capped 75%', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.0); // always crit
    const r = solveMeleeDamage({ strength: 10, agility: 10 }, 5);
    expect(r).toEqual({ damage: 40, isCrit: true });
    // the cap: AGI 1000 -> raw 5.05 but capped at 0.75 — a roll of 0.76 must NOT crit
    vi.spyOn(Math, 'random').mockReturnValue(0.76);
    expect(solveMeleeDamage({ strength: 10, agility: 1000 }, 5).isCrit).toBe(false);
  });
  it('defaults: stats 10/10, weapon 5', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.999);
    expect(solveMeleeDamage({}).damage).toBe(20);
  });
});

describe('mitigateDamage', () => {
  it('armor/(armor+100) reduction, floor 1', () => {
    expect(mitigateDamage({ armor: 0 }, 50)).toBe(50);
    expect(mitigateDamage({ armor: 100 }, 50)).toBe(25);  // 50% DR
    expect(mitigateDamage({ armor: 300 }, 100)).toBe(25); // 75% DR
    expect(mitigateDamage({ armor: 10000 }, 2)).toBe(1);  // the floor
  });
});
