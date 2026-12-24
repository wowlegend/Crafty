import { describe, it, expect } from 'vitest';
import { hitKnockback, flinchTilt } from './mobHitFx.js';

describe('hitKnockback', () => {
  it('knocks the mob AWAY from the player (unit dir * 2), y=0', () => {
    // mob east of player -> knockback +x
    const r = hitKnockback({ x: 5, y: 1, z: 0 }, { x: 0, y: 1, z: 0 });
    expect(r.knockback[0]).toBeCloseTo(2, 6);   // +x * 2
    expect(r.knockback[1]).toBe(0);
    expect(r.knockback[2]).toBeCloseTo(0, 6);
    expect(r.hitDir[0]).toBeCloseTo(1, 6);      // unit +x
  });
  it('normalizes a diagonal (magnitude 2 knockback regardless of distance)', () => {
    const r = hitKnockback({ x: 30, y: 0, z: 40 }, { x: 0, y: 0, z: 0 }); // dist 50
    expect(Math.hypot(r.knockback[0], r.knockback[2])).toBeCloseTo(2, 6);
    expect(Math.hypot(r.hitDir[0], r.hitDir[2])).toBeCloseTo(1, 6);
  });
});

describe('flinchTilt (the directional reel)', () => {
  it('zero hit direction -> no tilt', () => {
    const t = flinchTilt(0, 0, 0, 1);
    expect(t.pitch).toBeCloseTo(0); expect(t.roll).toBeCloseTo(0);
  });
  it('facing 0: a hit along world +Z pitches, no roll', () => {
    const t = flinchTilt(0, 1, 0, 1);
    expect(t.pitch).toBeCloseTo(0.22); expect(t.roll).toBeCloseTo(0);
  });
  it('facing 0: a hit along world +X rolls, no pitch', () => {
    const t = flinchTilt(1, 0, 0, 1);
    expect(t.pitch).toBeCloseTo(0); expect(t.roll).toBeCloseTo(-0.22);
  });
  it('is facing-relative: a side hit while turned 90deg rolls, not pitches', () => {
    const t = flinchTilt(0, 1, Math.PI / 2, 1); // world +Z hit, facing +90deg = local side
    expect(t.pitch).toBeCloseTo(0); expect(Math.abs(t.roll)).toBeCloseTo(0.22);
  });
});
