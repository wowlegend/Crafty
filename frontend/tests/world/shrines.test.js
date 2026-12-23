import { describe, it, expect } from 'vitest';
import { nearestLandmark, nearestShrine, landmarkAt } from '../../src/world/shrines.js';
import { isLandmarkChunk } from '../../src/world/landmarks.js';

// S8a: the pure deterministic nearest-landmark (shrine) finder. The HUD compass marker, the reward-chest
// siting, and the "reach nearest shrine" quest all consume it. Capture-safe (deterministic hash only).
describe('nearestLandmark — deterministic nearest shrine to the player', () => {
  it('returns null when no landmark chunk is within the search radius', () => {
    expect(nearestLandmark(8, 8, 0)).toBeNull();
  });
  it('finds a landmark and reports its world center + type + planar distance', () => {
    const r = nearestLandmark(0, 0, 12);
    expect(r).not.toBeNull(); // radius 12 (~25x25 chunks) at ~1.4% -> a hit is near-certain
    expect(isLandmarkChunk(r.cx, r.cz)).toBe(true);
    expect(r.worldX).toBe(r.cx * 16 + 8);
    expect(r.worldZ).toBe(r.cz * 16 + 8);
    expect(r.type === 0 || r.type === 1).toBe(true);
    expect(r.dist).toBeGreaterThanOrEqual(0);
  });
  it('is deterministic (same player cell -> same shrine)', () => {
    expect(nearestLandmark(40, 40, 12)).toEqual(nearestLandmark(40, 40, 12));
  });
  it('returns the CLOSEST landmark (brute-scan agreement)', () => {
    const r = nearestLandmark(0, 0, 12);
    expect(r).not.toBeNull();
    let min = Infinity;
    for (let dz = -12; dz <= 12; dz++) for (let dx = -12; dx <= 12; dx++) {
      const cx = dx, cz = dz;
      if (!landmarkAt(cx, cz)) continue; // a landmark that stands on land (a hashed chunk in the sea holds none)
      const d = Math.hypot((cx * 16 + 8) - 0, (cz * 16 + 8) - 0);
      if (d < min) min = d;
    }
    expect(r.dist).toBeCloseTo(min, 5);
  });
});

describe('nearestLandmark skips what it is told to (a relit shrine, W3-B)', () => {
  it('passes over the nearest by its key and finds the next one out', () => {
    const first = nearestLandmark(0, 0, 16);
    expect(first, 'SETUP: no landmark within 16 chunks').toBeTruthy();
    const key = `${first.cx}_${first.cz}`;
    const next = nearestLandmark(0, 0, 16, (k) => k === key);
    expect(next, 'SETUP: only one landmark within 16 chunks').toBeTruthy();
    expect(`${next.cx}_${next.cz}`).not.toBe(key);
    expect(next.dist).toBeGreaterThanOrEqual(first.dist);
    expect(nearestLandmark(0, 0, 16, () => false)).toEqual(first);
  });
});

describe('nearestShrine: where the compass, the map, the beam and the objective send the player', () => {
  it('from home it is the shrine that can be lit, past the stone arch that stands nearer', () => {
    expect(nearestLandmark(0, 0, 16), 'SETUP: no arch stands nearer than the first shrine any more').toMatchObject({ type: 1 });
    expect(nearestShrine(0, 0)).toMatchObject({ worldX: 40, worldZ: -104, type: 0 });
  });
  it('with that one lit it is the next one still dark, never an arch', () => {
    expect(nearestShrine(40, -104, 16, (k) => k === '2_-7')).toMatchObject({ worldX: 104, worldZ: -72, type: 0 });
    for (let x = -800; x <= 800; x += 160) for (let z = -800; z <= 800; z += 160) expect(nearestShrine(x, z)?.type ?? 0, `from (${x}, ${z})`).toBe(0);
  });
});
