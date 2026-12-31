import { describe, it, expect } from 'vitest';
import { makeTrailRing, pushTrailPoint, dropExpiredTrailPoints, TRAIL_LIFE_SEC, TRAIL_CAPACITY } from './ribbonRing.js';
import { fillRibbonIndices } from './ribbonIndices.js';

const V = (x, y, z) => ({ x, y, z });

describe('the light a blade leaves', () => {
  it('goes where the edge went, tip and hilt', () => {
    const r = makeTrailRing(4);
    pushTrailPoint(r, V(1, 2, 3), V(4, 5, 6), 0);
    pushTrailPoint(r, V(7, 8, 9), V(10, 11, 12), 1);
    pushTrailPoint(r, V(13, 14, 15), V(16, 17, 18), 2);
    expect(dropExpiredTrailPoints(r, 1, 1)).toBe(1);
    expect([[...r.tip.subarray(0, 6)], [...r.base.subarray(0, 6)]]).toEqual([[7, 8, 9, 13, 14, 15], [10, 11, 12, 16, 17, 18]]);
  });

  it('drops the OLDEST at capacity', () => {
    const r = makeTrailRing(3);
    for (let i = 0; i < 5; i++) pushTrailPoint(r, V(i, 0, 0), V(i, 0, 0), i);
    expect(r.count).toBe(3);
    expect(r.time[0], 'the ring kept the oldest points instead of the newest').toBe(2);
    expect(r.time[2]).toBe(4);
  });

  it('expires a PREFIX and keeps the rest, values intact', () => {
    const r = makeTrailRing(8);
    for (let i = 0; i < 5; i++) pushTrailPoint(r, V(i, 0, 0), V(0, 0, 0), i * 0.05);
    const dropped = dropExpiredTrailPoints(r, 0.25, TRAIL_LIFE_SEC);
    expect(dropped, 'nothing expired at all').toBeGreaterThan(0);
    expect(r.count).toBe(5 - dropped);
    // Whatever survived must be the NEWEST, and its data must have moved with it.
    expect(r.time[0]).toBeCloseTo((5 - r.count) * 0.05, 6);
    expect(r.tip[0]).toBeCloseTo(5 - r.count, 6);
  });

  it('begins anew after a pause, with nothing of the swing before', () => {
    const r = makeTrailRing(4);
    pushTrailPoint(r, V(1, 1, 1), V(1, 1, 1), 0);
    expect(dropExpiredTrailPoints(r, 99, TRAIL_LIFE_SEC)).toBe(1);
    pushTrailPoint(r, V(5, 5, 5), V(5, 5, 5), 99);
    expect([r.count, r.tip[0]]).toEqual([1, 5]);
  });

  it('holds enough for the declared life at 120 Hz', () => {
    expect(TRAIL_CAPACITY).toBeGreaterThan(TRAIL_LIFE_SEC * 120);
  });
});

describe('its ribbon', () => {
  it('two triangles between each pair of points and the next, wound the same way', () => {
    const out = new Uint16Array(39 * 6);
    expect([...out.subarray(0, fillRibbonIndices(out, 3))]).toEqual([0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4]);
  });
});
