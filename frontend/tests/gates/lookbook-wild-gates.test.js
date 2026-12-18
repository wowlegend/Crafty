import { describe, it, expect, beforeAll } from 'vitest';
import { WILD_PLACES, LOOKBOOK_PLACES, shotPlan } from '../../scripts/visual/_lookbook.mjs';
import { makeWorldNoise } from '../../src/world/worldNoise.js';
import { columnSurface } from '../../src/world/columnSurface.js';
import { seedClimate } from '../../src/world/climate.js';
import { wildness, RIVER_WATER_STRENGTH } from '../../src/world/heightAt.js';
import { SEA_LEVEL } from '../../src/world/oceanProfile.js';
import { greatLandmarkOf, isGreatLandmark, GREAT_CELL, NEAR_REACH, FAR_REACH, FAR_FADE } from '../../src/world/landmarkField.js';
import { landmarkAt } from '../../src/world/shrines.js';

// THE WILD SET (scripts/visual/_lookbook.mjs WILD_PLACES; registry REVIEW:world-w1:eye-frames). Each place is fixed
// ground on seed 12345, chosen for one thing. These hold each to it on the generator, so a world change that moves the
// river, the landmark or the hollow fails here rather than in a real-GPU frame of empty land.

const CHUNK = 16;
let col;
beforeAll(() => {
  seedClimate(12345);
  const { noise2D } = makeWorldNoise(12345);
  col = (x, z) => columnSurface(noise2D, x, z);
});
const place = (id) => WILD_PLACES.find((p) => p.id === id);
const isRiverWater = (c) => c.river.strength >= RIVER_WATER_STRENGTH && c.river.dist < c.river.halfWidth && c.surfaceY < SEA_LEVEL;

describe('the wild set: three places past the home valley, each showing what it is named for', () => {
  it('three places, four times each, named apart from the hero set', () => {
    expect(WILD_PLACES.map((p) => p.id)).toEqual(['wild-river', 'wild-vista', 'wild-hollow']);
    const files = shotPlan(WILD_PLACES).map((s) => s.file);
    expect(files).toHaveLength(12);
    const hero = new Set(shotPlan(LOOKBOOK_PLACES).map((s) => s.file));
    expect(files.filter((f) => hero.has(f))).toEqual([]);
  });

  it('every camera and every look point lies in the wild lands, and every camera stands clear of its ground and the sea', () => {
    for (const p of WILD_PLACES) {
      expect(wildness(p.position[0], p.position[2]), `${p.id} camera`).toBeGreaterThan(0.9);
      expect(wildness(p.lookAt[0], p.lookAt[2]), `${p.id} look point`).toBeGreaterThan(0.9);
      const ground = Math.max(SEA_LEVEL, col(p.position[0], p.position[2]).surfaceY);
      expect(p.position[1] - ground, `${p.id} camera height over its ground`).toBeGreaterThanOrEqual(8);
    }
  });

  it('wild-river looks down a river: its look point and most of its sight line are river water', () => {
    const p = place('wild-river');
    expect(isRiverWater(col(p.lookAt[0], p.lookAt[2])), 'the look point').toBe(true);
    let water = 0;
    const steps = 16;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const c = col(p.position[0] + (p.lookAt[0] - p.position[0]) * t, p.position[2] + (p.lookAt[2] - p.position[2]) * t);
      if (c.surfaceY < SEA_LEVEL && c.river.strength >= RIVER_WATER_STRENGTH) water++;
    }
    expect(water, 'columns of the sight line over river water').toBeGreaterThanOrEqual(steps - 2);
  });

  it('wild-vista looks at a great landmark from afar, inside the reach the far field draws it in full', () => {
    const p = place('wild-vista');
    const cx = Math.floor(p.lookAt[0] / CHUNK), cz = Math.floor(p.lookAt[2] / CHUNK);
    const site = landmarkAt(cx, cz);
    expect(site, 'a landmark in the look point\'s chunk').not.toBeNull();
    expect(isGreatLandmark(site)).toBe(true);
    expect(greatLandmarkOf(Math.floor(cx / GREAT_CELL), Math.floor(cz / GREAT_CELL))).toEqual(site);
    expect([site.worldX, site.worldZ]).toEqual([p.lookAt[0], p.lookAt[2]]);
    expect(p.lookAt[1] - site.surfaceY, 'aimed at the landmark, not its foot or the sky over it').toBeGreaterThanOrEqual(5);
    expect(p.lookAt[1] - site.surfaceY).toBeLessThanOrEqual(30);
    const d = Math.hypot(p.position[0] - site.worldX, p.position[2] - site.worldZ);
    expect(d, 'past the near field').toBeGreaterThan(NEAR_REACH * 4);
    expect(d, 'before the far field starts to fade it').toBeLessThan(FAR_REACH - FAR_FADE);
  });

  it('wild-hollow looks up a gully at its head wall: low ground under the camera, a wall 40 m and more over it ahead', () => {
    const p = place('wild-hollow');
    const floor = col(p.position[0], p.position[2]).surfaceY;
    const wall = col(p.lookAt[0], p.lookAt[2]).surfaceY;
    expect(wall - floor, 'the head wall over the floor').toBeGreaterThanOrEqual(40);
    expect(Math.hypot(p.lookAt[0] - p.position[0], p.lookAt[2] - p.position[2]), 'near enough to read the shading').toBeLessThan(150);
    // A hollow, not a slope: the ground rises on the sides too, so walls close round the floor on at least a third of
    // the compass within 45 m of the gully's middle.
    const mid = [(p.position[0] + p.lookAt[0]) / 2, (p.position[2] + p.lookAt[2]) / 2];
    const base = col(mid[0], mid[1]).surfaceY;
    let walled = 0;
    for (let a = 0; a < 12; a++) {
      const r = (a * Math.PI) / 6;
      if (col(mid[0] + 45 * Math.cos(r), mid[1] + 45 * Math.sin(r)).surfaceY - base >= 15) walled++;
    }
    expect(walled, 'bearings of 12 walled within 45 m').toBeGreaterThanOrEqual(4);
  });
});

