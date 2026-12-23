import { describe, it, expect } from 'vitest';
import { cooldownFraction, makePointerClaim, chargeRingDeg, CHARGE_SWEEPS } from './touchHold.js';

describe('cooldownFraction', () => {
  it('is the share still to go, and null for what is ready or unknown', () => {
    expect(cooldownFraction({ ready: false, duration: 8, remaining: 2 })).toBe(0.25);
    expect(cooldownFraction({ ready: false, duration: 8, remaining: 20 })).toBe(1);
    for (const cd of [undefined, { ready: true, duration: 8, remaining: 2 }, { duration: 0, remaining: 2 }, { duration: 8, remaining: 0 }, { duration: 8, remaining: NaN }]) expect(cooldownFraction(cd)).toBeNull();
  });
});

describe('makePointerClaim — which finger owns a control', () => {
  it('the first claim wins; another pointer can neither claim nor free it; the owner frees it; clear forgets it', () => {
    const c = makePointerClaim();
    expect(c.free(3), 'freed with nothing claimed').toBe(false);
    expect(c.claim(3)).toBe(true);
    expect(c.claim(4)).toBe(false);
    expect(c.claim(3), 'a duplicate press re-claimed').toBe(false);
    expect(c.free(4)).toBe(false);
    expect(c.isHeld()).toBe(true);
    expect(c.free(3)).toBe(true);
    expect(c.isHeld()).toBe(false);
    expect(c.claim(4)).toBe(true);
    expect(c.clear()).toBe(true);
    expect(c.clear()).toBe(false);
    expect(c.free(4), 'clear left the owner able to free').toBe(false);
  });
});

describe('chargeRingDeg + CHARGE_SWEEPS — what a charge ring paints, with nothing allocated per frame', () => {
  it('a NUMBER: -1 when there is nothing to draw (null, undefined, NaN)', () => {
    expect(chargeRingDeg(null)).toBe(-1);
    expect(chargeRingDeg(undefined)).toBe(-1);
    expect(chargeRingDeg(NaN)).toBe(-1);
    // A primitive is what lets the painter's cache compare by value: a fresh object per frame never equals the last.
    expect(typeof chargeRingDeg(0.5)).toBe('number');
  });
  it('whole degrees of frac x 360 — distinct at 0.25 and 0.75, so a constant sweep cannot pass — clamped to [0, 360]', () => {
    expect(chargeRingDeg(0)).toBe(0);
    expect(chargeRingDeg(0.25)).toBe(90);
    expect(chargeRingDeg(0.75)).toBe(270);
    expect(chargeRingDeg(1)).toBe(360);
    expect(chargeRingDeg(0.499)).toBe(180); // 179.64, ROUNDED (not floored): a tick writes at most once per degree
    expect(chargeRingDeg(1.7)).toBe(360);
    expect(chargeRingDeg(-0.2)).toBe(0);
  });
  it('the sweep table is built once: 361 frozen entries, entry d sweeping d degrees', () => {
    expect(CHARGE_SWEEPS).toHaveLength(361);
    expect(Object.isFrozen(CHARGE_SWEEPS)).toBe(true);
    expect(CHARGE_SWEEPS[90]).toContain(') 90deg, transparent 90deg');
    expect(CHARGE_SWEEPS[270]).toContain(') 270deg, transparent 270deg');
    expect(CHARGE_SWEEPS[360]).toContain(') 360deg');
    expect(CHARGE_SWEEPS[chargeRingDeg(0.25)], 'the deg indexes a different sweep').toBe(CHARGE_SWEEPS[90]);
  });
});
