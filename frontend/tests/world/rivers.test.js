import { describe, it, expect, beforeAll } from 'vitest';
import { computeHeight, riverCut, RIVER_BED_Y, HOME_CALM_INNER, LAIR_CALM_INNER, LAIR_SITE, RIVER_SEA_LEVEL } from '../../src/world/heightAt.js';
import { columnSurface } from '../../src/world/columnSurface.js';
import { makeWorldNoise } from '../../src/world/worldNoise.js';
import { SEA_LEVEL, OCEAN_CONTINENT_THRESHOLD } from '../../src/world/oceanProfile.js';
import { seedClimate } from '../../src/world/climate.js';

// RIVERS (World W2; registry REVIEW:world-w1:rivers; world/heightAt.js riverAt). Measured on seed 12345 over a 4.8 km
// square of wild land at 8 m: rivers hold about 3% of its land as water, four fifths of that water is one body with the
// sea, a river is swimmable down its middle, and the home valley and the lair's arena are not touched.

const { noise2D } = makeWorldNoise(12345);
const X0 = 1200, Z0 = -3200, N = 600, STEP = 8;
const DRY = 0, SEA = 1, RIVER = 2, OTHER = 3;

/** The square, read once: what each column is, and what the river does there. */
const grid = new Uint8Array(N * N), strength = new Float32Array(N * N), across = new Float32Array(N * N);
beforeAll(() => {
  seedClimate(12345);
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const c = columnSurface(noise2D, X0 + j * STEP, Z0 + i * STEP);
      strength[i * N + j] = c.river.strength;
      across[i * N + j] = c.river.dist / c.river.halfWidth; // 0 down its middle, 1 at its edge
      grid[i * N + j] = c.surfaceY >= SEA_LEVEL ? DRY : c.continent < OCEAN_CONTINENT_THRESHOLD ? SEA : c.river.strength > 0 ? RIVER : OTHER;
    }
  }
});

/** Water bodies (4-neighbour, on the grid): for each, how many river cells it holds and whether it holds any sea. */
function waterBodies() {
  const seen = new Uint8Array(N * N), bodies = [];
  for (let s = 0; s < N * N; s++) {
    if (grid[s] === DRY || seen[s]) continue;
    const stack = [s]; seen[s] = 1;
    let river = 0, sea = false;
    while (stack.length) {
      const p = stack.pop(), i = (p / N) | 0, j = p % N;
      if (grid[p] === RIVER) river++;
      if (grid[p] === SEA) sea = true;
      for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
        if (a < 0 || b < 0 || a >= N || b >= N) continue;
        const k = a * N + b;
        if (grid[k] !== DRY && !seen[k]) { seen[k] = 1; stack.push(k); }
      }
    }
    bodies.push({ river, sea });
  }
  return bodies;
}

describe('rivers in the wild lands, seed 12345', () => {
  it('the height formula types the sea level it carves to as the ocean profile has it', () => {
    expect(RIVER_SEA_LEVEL).toBe(SEA_LEVEL);
  });

  it('rivers hold between 1.5% and 6% of the land as water', () => {
    let land = 0, river = 0;
    for (let k = 0; k < N * N; k++) {
      if (grid[k] !== SEA) land++;
      if (grid[k] === RIVER) river++;
    }
    expect(land / (N * N), 'SETUP: the square is mostly land').toBeGreaterThan(0.5);
    expect(river / land).toBeGreaterThan(0.015);
    expect(river / land).toBeLessThan(0.06);
  });

  it('most river water is one body with the sea: a river runs to the coast', () => {
    const bodies = waterBodies();
    const river = bodies.reduce((a, b) => a + b.river, 0);
    const joined = bodies.filter((b) => b.sea).reduce((a, b) => a + b.river, 0);
    expect(bodies.some((b) => b.sea), 'SETUP: the square holds sea').toBe(true);
    expect(joined / river).toBeGreaterThan(0.7);
  });

  it('down its middle a river is at least two cells deep, so a player swims in it', () => {
    let middles = 0, shallow = 0;
    for (let i = 0; i < N; i += 2) {
      for (let j = 0; j < N; j += 2) {
        if (strength[i * N + j] < 1 || across[i * N + j] > 0.5) continue;
        const c = columnSurface(noise2D, X0 + j * STEP, Z0 + i * STEP);
        if (c.continent < OCEAN_CONTINENT_THRESHOLD) continue;
        middles++;
        if (SEA_LEVEL - c.surfaceY < 2) shallow++;
      }
    }
    expect(middles, 'SETUP: the square has river middles at full strength').toBeGreaterThan(50);
    expect(shallow).toBe(0);
  });

  it('a valley ends where the land meets it, never in a wall where the river stops being read', () => {
    // Where one column of a pair is read as near a river and its neighbour a metre on is not, the read column must be
    // cut by nothing at the land's height there: before the valley was held inside the river's reach, a gorge cut 100 m
    // into a range ended at that line in a sheer face as tall as what it had cut away.
    let edges = 0, walls = 0, worst = 0;
    for (let i = 0; i < N; i += 2) {
      for (let j = 0; j < N; j += 2) {
        const x = X0 + j * STEP, z = Z0 + i * STEP;
        const c = computeHeight(noise2D, x, z);
        for (const n of [computeHeight(noise2D, x + 1, z), computeHeight(noise2D, x, z + 1)]) {
          if ((c.river.strength > 0) === (n.river.strength > 0)) continue;
          edges++;
          const [read, past] = c.river.strength > 0 ? [c, n] : [n, c];
          // Metres the river would take from the land at the edge: the face it would leave.
          const face = riverCut(read.river, past.baseHeight) * Math.max(0, past.baseHeight - RIVER_BED_Y);
          worst = Math.max(worst, face);
          if (face > 0.5) walls++;
        }
      }
    }
    expect(edges, 'SETUP: the square holds the edges of river valleys').toBeGreaterThan(200);
    expect(walls, `tallest face at an edge ${worst.toFixed(2)} m`).toBe(0);
  });

  it('no column of the home valley or the lair arena is carved', () => {
    let checked = 0;
    for (let x = -HOME_CALM_INNER; x <= HOME_CALM_INNER; x += 4) {
      for (let z = -HOME_CALM_INNER; z <= HOME_CALM_INNER; z += 4) {
        if (Math.hypot(x, z) > HOME_CALM_INNER) continue;
        expect(computeHeight(noise2D, x, z).river.strength, `(${x}, ${z})`).toBe(0);
        checked++;
      }
    }
    for (let x = -LAIR_CALM_INNER; x <= LAIR_CALM_INNER; x += 4) {
      for (let z = -LAIR_CALM_INNER; z <= LAIR_CALM_INNER; z += 4) {
        if (Math.hypot(x, z) > LAIR_CALM_INNER) continue;
        expect(computeHeight(noise2D, LAIR_SITE.x + x, LAIR_SITE.z + z).river.strength, `lair (${x}, ${z})`).toBe(0);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(50000);
  });
});

