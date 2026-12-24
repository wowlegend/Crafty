import { describe, it, expect } from 'vitest';
import { turnAwayFromCalm, calmExit, CALM_OUT_M, CALM_RELEASE_M } from './hearthCalm.js';
import { KINDLE_CALM_M } from '../systems/spawnMob.js';
import { HEARTH_BRAZIER } from '../world/homeAnchor.js';

const mob = (dx, extra = {}) => ({
  type: 'skeleton', health: 10, natural: true,
  position: { x: HEARTH_BRAZIER.x + dx, y: 55, z: HEARTH_BRAZIER.z }, ...extra,
});
const DAY_LIT = { hearthLit: true, hearthFlame: 1, isDay: true };
const NIGHT_LIT = { hearthLit: true, hearthFlame: 1, isDay: false };

describe('the Hearth\'s calm turns the day\'s hostiles away (W3-A)', () => {
  it('turns a natural hostile inside the calm on nobody and walks it out along its own bearing', () => {
    const e = mob(15);
    expect(turnAwayFromCalm([e], DAY_LIT)).toBe(1);
    expect(e.routed).toBe(true);
    expect([e.marchX, e.marchZ]).toEqual([HEARTH_BRAZIER.x + CALM_OUT_M, HEARTH_BRAZIER.z]);
    expect(calmExit(HEARTH_BRAZIER.x, HEARTH_BRAZIER.z - 5).z).toBeCloseTo(HEARTH_BRAZIER.z - CALM_OUT_M);
  });

  it('holds while the Hearth is cold too, and not at night or when doused', () => {
    expect(turnAwayFromCalm([mob(15)], { hearthLit: false })).toBe(1);
    expect(turnAwayFromCalm([mob(15)], NIGHT_LIT)).toBe(0);
    expect(turnAwayFromCalm([mob(15)], { ...DAY_LIT, hearthFlame: 0 })).toBe(0);
  });

  it('leaves the night\'s own, passives, the dying and anything past the edge alone', () => {
    const siege = mob(10, { natural: undefined, siegeRole: 'member' });
    const pig = mob(10, { type: 'pig', passive: true });
    const dead = mob(10, { health: 0 });
    const far = mob(KINDLE_CALM_M + 1);
    expect(turnAwayFromCalm([siege, pig, dead, far], DAY_LIT)).toBe(0);
    for (const e of [siege, pig, dead, far]) expect(e.routed).toBeUndefined();
  });

  it('one that was struck stands and fights, on its way out too, and is turned away again once it is left alone', () => {
    const e = mob(15);
    turnAwayFromCalm([e], DAY_LIT);
    e.lastHit = performance.now();
    expect(turnAwayFromCalm([e], DAY_LIT), 'it walks off while it is cut down').toBe(0);
    expect([e.routed, e.marchX]).toEqual([undefined, undefined]);
    e.lastHit = performance.now() - 60000;
    expect(turnAwayFromCalm([e], DAY_LIT)).toBe(1);
  });

  it('lets a turned hostile go past the release edge, or at dusk, and not between the edges', () => {
    const e = mob(15);
    turnAwayFromCalm([e], DAY_LIT);
    e.position.x = HEARTH_BRAZIER.x + KINDLE_CALM_M + 1;
    turnAwayFromCalm([e], DAY_LIT);
    expect(e.routed, 'between the calm and the release edge it keeps walking').toBe(true);
    e.position.x = HEARTH_BRAZIER.x + CALM_RELEASE_M;
    turnAwayFromCalm([e], DAY_LIT);
    expect([e.routed, e.marchX, e.calmed]).toEqual([undefined, undefined, undefined]);
    const late = mob(15);
    turnAwayFromCalm([late], DAY_LIT);
    turnAwayFromCalm([late], NIGHT_LIT);
    expect(late.routed, 'dusk lets it go').toBeUndefined();
  });
});
