// mobMovement.test.js — the chase multiplier, as the ONE reader the worker and the combat stance share.
// (tests/gates/mob-movement-gates.test.js covers movementGoal and is left alone.)
import { describe, it, expect } from 'vitest';
import { chaseSpeedMult, holdsStandoff, MOB_STANDOFF_M } from './mobMovement.ts';
import { archetypeFor } from './mobArchetypes.ts';
import { MOB_TYPES } from './mobTypes.ts';

describe('chaseSpeedMult', () => {
  it('chaseSpeedMult is the worker\'s chase multiplier: 1.0 calm, 2.0 aggro spider, 1.5 any other aggro', () => {
    expect(chaseSpeedMult('zombie', false)).toBe(1.0);
    expect(chaseSpeedMult('spider', false)).toBe(1.0);
    expect(chaseSpeedMult('spider', true)).toBe(2.0);
    const others = ['zombie', 'skeleton', 'skitterling', 'duskhound', 'moss_brute', 'emberhusk'];
    for (const t of others) expect(chaseSpeedMult(t, true), t).toBe(1.5);
    expect(others.length, 'empty denominator').toBe(6);
  });
});

describe('holdsStandoff: a chaser stops at arm\'s length', () => {
  it('stands within MOB_STANDOFF_M of the player across the ground, and steps beyond it', () => {
    expect(holdsStandoff(0.1, 0.1, false)).toBe(true);
    expect(holdsStandoff(MOB_STANDOFF_M * 0.9, 0, false)).toBe(true);
    expect(holdsStandoff(MOB_STANDOFF_M + 0.1, 0, false)).toBe(false);
  });
  it('a charge runs through the player\'s point', () => {
    expect(holdsStandoff(0.1, 0, true)).toBe(false);
  });
  it('the standoff is inside every type\'s melee reach, so a mob at it still lands its blow', () => {
    for (const t of Object.keys(MOB_TYPES)) expect(archetypeFor(t).meleeRange).toBeGreaterThan(MOB_STANDOFF_M);
  });
});
