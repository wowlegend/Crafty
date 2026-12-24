import { describe, expect, it } from 'vitest';
import { aboard, atWheel, floorAt, NEST, PLACES, walkDeck, type Footing } from './deck.ts';
import { DECK, HELM, MAST, RAIL, STERN_Z } from './shipShape.js';
import { SOLIDS } from './shipRig.js';

/** Her deck is walked, not swept: whoever is aboard stays aboard but by the gangway or over the rail, and reaches every deck. */
const at = (x: number, y: number, z: number): Footing => ({ x, y, z, grounded: true });
/** Walk toward (x, z) for `secs`, falling as the walk does. */
function walk(p: Footing, x: number, z: number, secs = 6) {
  for (let i = 0; i < secs * 60; i++) {
    const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
    if (d < 0.1) return true;
    if (!walkDeck(p, { x: (dx / d) * 0.09, y: -0.12, z: (dz / d) * 0.09 })) return false;
  }
  return true;
}

describe('her deck', () => {
  it('goes from the wheel down the steps to the waist and up to the bow, and back', () => {
    const p = at(PLACES[0].x, DECK.quarter, PLACES[0].z);
    for (const [x, z] of [[1.7, 4.3], [1.7, 1], [1.2, -1.4], [0, -3.2], [0, -5.2]]) expect(walk(p, x, z), `to ${x}, ${z}`).toBe(true);
    expect(p.y).toBeCloseTo(DECK.fore, 1);
    for (const [x, z] of [[0, -3.2], [1.2, -1.4], [1.7, 1], [1.7, 4.3], [0, HELM.z]]) expect(walk(p, x, z), `back to ${x}, ${z}`).toBe(true);
    expect(p.y).toBeCloseTo(DECK.quarter, 1);
    expect(atWheel(p)).toBe(true);
  });

  it('her rails hold a walker in, whichever way they lean on them', () => {
    for (const [x, y, z] of [[0, DECK.quarter, 6], [0, DECK.waist, -1.5], [0.6, DECK.fore, -5]]) for (let a = 0; a < 6.28; a += 0.4) {
      const p = at(x, y, z);
      if (z === -1.5 && Math.abs(Math.cos(a)) > 0.5) continue; // the gangway is there
      expect(walk(p, x + Math.cos(a) * 20, z + Math.sin(a) * 20, 0.75), `from ${z} at ${a.toFixed(1)}`).toBe(true);
      expect(aboard(p)).toBe(true);
      expect(p.z).toBeLessThan(STERN_Z);
    }
  });

  it('the gangway is the way off, and a jump clears the rail', () => {
    const mid = (RAIL.gapZ[0] + RAIL.gapZ[1]) / 2;
    expect(walk(at(0.8, DECK.waist, mid), 12, mid, 3)).toBe(false);
    const p = at(1.5, DECK.quarter + 1.3, 6);
    let on = true;
    for (let i = 0; i < 60 && on; i++) on = walkDeck(p, { x: 0.09, y: 0, z: 0 });
    expect(on).toBe(false);
  });

  it('nobody stands inside the mast, and the nest has a floor', () => {
    const p = at(0, DECK.waist, 0.5);
    walk(p, MAST.x, MAST.z - 3, 2);
    expect(Math.hypot(p.x - MAST.x, p.z - MAST.z)).toBeGreaterThan(0.4);
    expect(floorAt(MAST.x + 0.5, MAST.z, NEST.y + 0.2)).toBe(NEST.y);
  });

  it('whoever comes down close beside the mast, or steps off a barrel and stops, walks away from it', () => {
    const barrel = SOLIDS[0]!;
    for (const [x, nz, into, why] of [[MAST.x + 0.6, MAST.z, -1, 'the mast'], [barrel.x[0] - 0.2, (barrel.z[0] + barrel.z[1]) / 2, 1, 'the barrel']] as const) {
      const p = at(x, DECK.waist, nz);
      walk(p, x + into, nz, 0.5);
      expect(Math.abs(p.x - x), `not through ${why}`).toBeLessThan(0.02);
      const away = [0, 1, 2, 3].map((k) => { const q = at(x, DECK.waist, nz); walk(q, x + Math.cos(k * 1.57) * 2, nz + Math.sin(k * 1.57) * 2, 1); return Math.hypot(q.x - x, q.z - nz); });
      expect(Math.max(...away), `held fast by ${why}`).toBeGreaterThan(0.5);
    }
  });
});
