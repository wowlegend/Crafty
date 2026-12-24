import { describe, it, expect } from 'vitest';
import { makeWorldNoise } from '../../src/world/worldNoise.js';
import { DEFAULT_WORLD_SEED } from '../../src/world/worldSeed.js';
import { climateAt, computeHeight } from '../../src/world/heightAt.js';
import { wildness, HOME_CALM_INNER } from '../../src/world/wilds.ts';
import { pickBiome } from '../../src/world/biomeTable.js';
import { OCEAN_CONTINENT_THRESHOLD } from '../../src/world/oceanProfile.js';
import { landBeforeMissions } from '../../src/world/heightAt.js';
import { seaPlace } from '../../src/sea/seaColumn.js';

// REGIONS. A biome is a place to walk to, not a speckle a hundred metres wide: about a kilometre across in the wild lands,
// and round the Hearth a compass, snow behind the village and warm country toward the pirate cove. The old fields are
// written out here as the control.

const noise2D = makeWorldNoise(DEFAULT_WORLD_SEED).noise2D;
const before = (x, z) => ({
  moisture: noise2D(x * 0.005, z * 0.005) * 0.5 + 0.5,
  temperature: noise2D((x + 500) * 0.005, (z + 500) * 0.005) * 0.5 + 0.5,
});
const now = (x, z) => climateAt(noise2D, x, z);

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

describe('the land is regions, in the wild and at home', () => {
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

  it('home has snow on one side, warm country on the other toward the cove, and green between, in any world', () => {
    for (const seed of [DEFAULT_WORLD_SEED, 777, 4242, 99, 31337]) {
      const noise = makeWorldNoise(seed).noise2D, { x, z } = seaPlace(noise, landBeforeMissions(noise)), far = Math.hypot(x, z);
      const at = (metres, aside = 0) => climateAt(noise, (x * metres - z * aside) / far, (z * metres + x * aside) / far).temperature;
      expect(at(430), `seed ${seed}: the cove's side is not warm`).toBeGreaterThan(0.7);
      expect(at(-430), `seed ${seed}: the far side is not snow`).toBeLessThan(0.3);
      for (let a = -90; a <= 90; a += 15) for (let b = -90; b <= 90; b += 15) {
        expect(at(a, b), `seed ${seed}: no green at the Hearth`).toBeGreaterThan(0.42);
        expect(at(a, b), `seed ${seed}: no green at the Hearth`).toBeLessThan(0.68);
      }
    }
  });

  it('a home region spans hundreds of metres, where it spanned about a hundred', () => {
    const square = [-HOME_CALM_INNER, -HOME_CALM_INNER, 125, 8];
    const old = regions(before, ...square).span, span = regions(now, ...square).span;
    expect(old, 'CONTROL: the old fields already made regions').toBeLessThan(200);
    expect(span, `home regions span ${Math.round(span)} m, ${Math.round(old)} before`).toBeGreaterThan(280);
  });
});
