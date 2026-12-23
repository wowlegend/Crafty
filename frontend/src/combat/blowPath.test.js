// Who can hit whom, on ground read by the game's own index (world/groundIndex.js) from placed cells.
import { describe, expect, it } from 'vitest';
import { createGroundIndex } from '../world/groundIndex.js';
import { G, builtLand, hut } from '../../tests/_support/builtLand.js';
import { blowLands } from './blowPath.ts';

const land = (cells, heightOf) => builtLand(cells, heightOf).floorAt;
/** The answer from a to b, each [x, z, feet over G], which must be the answer from b to a. */
const hits = (floorAt, [ax, az, ay = 0], [bx, bz, by = 0]) => {
  const there = blowLands(floorAt, { x: ax, z: az }, G + ay, { x: bx, z: bz }, G + by);
  expect(blowLands(floorAt, { x: bx, z: bz }, G + by, { x: ax, z: az }, G + ay), 'it reads one way from here and another from there').toBe(there);
  return there;
};

describe('a wall stops a blow', () => {
  it('a sealed room keeps out everything about it, from every spot in it', () => {
    for (const build of [{ high: 2 }, { high: 3 }, { high: 2, roof: true }, { high: 2, corners: false }]) {
      const floorAt = land(hut(build));
      let asked = 0;
      for (const px of [-0.9, 0.1, 0.5, 1.6]) for (const pz of [-0.9, 0.5, 1.3]) {
        for (let a = 0; a < 48; a++) {
          const x = 0.5 + Math.cos((a / 48) * Math.PI * 2) * 4.4, z = 0.5 + Math.sin((a / 48) * Math.PI * 2) * 4.4;
          asked++;
          expect(hits(floorAt, [px, pz], [x, z]), `${JSON.stringify(build)}: ${px}, ${pz} and ${x.toFixed(1)}, ${z.toFixed(1)}`).toBe(false);
        }
      }
      expect(asked).toBeGreaterThan(500);
    }
  });
  it('and the roof keeps out what stands on it', () => {
    expect(hits(land(hut({ roof: true })), [0.5, 0.5], [0.9, 0.6, 3])).toBe(false);
    expect(hits(land(hut()), [0.5, 0.5], [2.5, 0.5, 2]), 'on top of an open wall it looks down at you').toBe(true);
  });
  it('through its doorway, or a window at the shoulder, a blow lands', () => {
    expect(hits(land(hut({ open: (x, z) => x === 2 && z === 0 })), [0.6, 0.4], [3.4, 0.7])).toBe(true);
    const window = hut({ high: 3 }).filter(([x, y, z]) => !(x === 2 && z === 0 && y === 1));
    expect(hits(land(window), [0.6, 0.4], [3.4, 0.6])).toBe(true);
    expect(hits(land(window), [0.6, 0.4], [3.4, 2.6]), 'past the window').toBe(false);
  });
});

describe('and nothing else does', () => {
  it('on open ground, over a fence, a step, a ledge, a slope or a trench', () => {
    expect(hits(land(), [0.5, 0.5], [2.9, 0.1])).toBe(true);
    const fence = Array.from({ length: 13 }, (_, i) => [2, 0, i - 6]);
    expect(hits(land(fence), [1.6, 0.5], [3.3, 0.5]), 'a fence').toBe(true);
    const terrace = land([], (x) => (x >= 2 ? 1 : 0));
    for (const x of [0.2, 1.1, 1.6]) expect(hits(terrace, [x, 0.5], [2.6, 0.5, 1]), `a step from ${x}`).toBe(true);
    const ledge = land([], (x) => (x >= 2 ? 3 : 0));
    expect(hits(ledge, [0.7, 0.5], [2.2, 0.5, 3]), 'a ledge').toBe(true);
    const slope = land([], (x) => x);
    for (let x = -4; x < 4; x++) expect(hits(slope, [x + 0.5, 0.5, x], [x + 2.5, 0.9, x + 2]), `a slope at ${x}`).toBe(true);
    expect(hits(land([], (x) => (x === 2 ? -3 : 0)), [1.5, 0.5], [3.4, 0.5]), 'a trench').toBe(true);
  });
  it('a body half out from behind a corner is hit, and one behind it is not', () => {
    const wall = [];
    for (let x = -8; x <= 0; x++) for (let y = 0; y < 3; y++) wall.push([x, y, 0]);
    const floorAt = land(wall); // it ends at x = 1
    expect(hits(floorAt, [0.8, -0.8], [0.9, 1.8])).toBe(true);
    expect(hits(floorAt, [0.2, -0.8], [0.3, 1.8])).toBe(false);
  });
  it('and one at a body that has lost its place is answered at all', () => {
    expect(blowLands(land(), { x: NaN, z: 0 }, G, { x: 1, z: 0 }, G)).toBe(true);
  });
  it('with no land under it to ask, a blow lands', () => {
    expect(blowLands(null, { x: 0, z: 0 }, 0, { x: 1, z: 0 }, 0)).toBe(true);
    expect(hits(createGroundIndex().floorAt, [0, 0], [2, 0])).toBe(true);
  });
});
