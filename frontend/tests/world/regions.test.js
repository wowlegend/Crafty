import { describe, it, expect } from 'vitest';
import { makeWorldNoise } from '../../src/world/worldNoise.js';
import { DEFAULT_WORLD_SEED } from '../../src/world/worldSeed.js';
import { climateFields, computeHeight, wildness, HOME_CALM_INNER, LAIR_SITE, LAIR_CALM_INNER } from '../../src/world/heightAt.js';
import { pickBiome } from '../../src/world/biomeTable.js';
import { OCEAN_CONTINENT_THRESHOLD } from '../../src/world/oceanProfile.js';

// REGIONS (World W2, REVIEW:world-w1:regions). Past the home valley a biome is a region about a kilometre across, not a
// 100 m speckle, with the biomes' shares as before; inside the valley and the lair's arena the climate is exactly what
// it was. The old fields are written out here, as the control and as the home valley's truth.
//
// Mutation-Proof: see the commit's trailer.

const noise2D = makeWorldNoise(DEFAULT_WORLD_SEED).noise2D;
const before = (x, z) => ({
  moisture: noise2D(x * 0.005, z * 0.005) * 0.5 + 0.5,
  temperature: noise2D((x + 500) * 0.005, (z + 500) * 0.005) * 0.5 + 0.5,
});
const now = (x, z) => climateFields(noise2D, x, z);

/** The biome regions of an n x n grid `step` metres apart from (x0, z0), land only, by `fields`: the area-weighted
 *  mean span (the square root of the mean region area, each region weighted by its area), and each biome's share. */
function regions(fields, x0, z0, n, step) {
  const grid = new Array(n * n);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const x = x0 + i * step, z = z0 + j * step;
      const { continent } = computeHeight(noise2D, x, z);
      if (continent < OCEAN_CONTINENT_THRESHOLD) { grid[i * n + j] = null; continue; }
      const { moisture, temperature } = fields(x, z);
      grid[i * n + j] = pickBiome(temperature, moisture, continent).name;
    }
  }
  const seen = new Uint8Array(n * n);
  const shares = {};
  let land = 0, weighted = 0;
  for (let k = 0; k < n * n; k++) {
    if (seen[k] || grid[k] === null) continue;
    let size = 0;
    const stack = [k];
    seen[k] = 1;
    while (stack.length) {
      const c = stack.pop();
      size++;
      const i = Math.floor(c / n), j = c % n;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ii = i + a, jj = j + b;
        if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
        const q = ii * n + jj;
        if (!seen[q] && grid[q] === grid[k]) { seen[q] = 1; stack.push(q); }
      }
    }
    land += size;
    weighted += size * size;
    shares[grid[k]] = (shares[grid[k]] || 0) + size;
  }
  for (const b of Object.keys(shares)) shares[b] /= land;
  return { span: Math.sqrt(weighted / land) * step, shares, land };
}

// A 6.4 km square of the wild lands east of the Hearth, every column past HOME_CALM_OUTER.
const WILD = { x0: 1200, z0: -3200, n: 400, step: 16 };

describe('the wild lands are regions; the home valley keeps its climate', () => {
  const was = regions(before, WILD.x0, WILD.z0, WILD.n, WILD.step);
  const is = regions(now, WILD.x0, WILD.z0, WILD.n, WILD.step);

  it('SETUP: the square is wild land, and mostly land', () => {
    expect(wildness(WILD.x0, 0)).toBe(1);
    expect(is.land, 'too little land in the square').toBeGreaterThan(WILD.n * WILD.n * 0.5);
  });

  it('a biome region spans about a kilometre (area-weighted), where it spanned about a hundred metres', () => {
    expect(was.span, 'CONTROL: the old fields already made regions').toBeLessThan(200);
    expect(is.span, `regions span ${Math.round(is.span)} m`).toBeGreaterThan(750);
  });

  it('every biome keeps its share of the land within three points', () => {
    for (const b of new Set([...Object.keys(was.shares), ...Object.keys(is.shares)])) {
      expect(Math.abs((is.shares[b] || 0) - (was.shares[b] || 0)), `${b}: ${was.shares[b]} -> ${is.shares[b]}`).toBeLessThan(0.03);
    }
  });

  it('every column of the home valley and the lair\'s arena has exactly the climate it had', () => {
    const changed = [];
    for (let x = -HOME_CALM_INNER; x <= HOME_CALM_INNER; x += 7) {
      for (let z = -HOME_CALM_INNER; z <= HOME_CALM_INNER; z += 7) {
        if (Math.hypot(x, z) > HOME_CALM_INNER) continue;
        const a = before(x, z), b = now(x, z);
        if (a.moisture !== b.moisture || a.temperature !== b.temperature) changed.push([x, z]);
      }
    }
    for (let a = 0; a < 360; a += 5) {
      for (const r of [0, LAIR_CALM_INNER / 2, LAIR_CALM_INNER]) {
        const x = LAIR_SITE.x + r * Math.cos((a * Math.PI) / 180), z = LAIR_SITE.z + r * Math.sin((a * Math.PI) / 180);
        const p = before(x, z), q = now(x, z);
        if (p.moisture !== q.moisture || p.temperature !== q.temperature) changed.push([x, z]);
      }
    }
    expect(changed.slice(0, 5), `${changed.length} calm columns changed climate`).toEqual([]);
  });
});
