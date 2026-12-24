import { describe, it, expect, beforeAll } from 'vitest';
import { computeHeight, riverCut, RIVER_BED_Y, HOME_CALM_INNER, LAIR_CALM_INNER, LAIR_SITE, RIVER_SEA_LEVEL, RIVER_WATER_STRENGTH } from '../../src/world/heightAt.js';
import { columnSurface } from '../../src/world/columnSurface.js';
import { makeWorldNoise } from '../../src/world/worldNoise.js';
import { SEA_LEVEL, OCEAN_CONTINENT_THRESHOLD } from '../../src/world/oceanProfile.js';
import { farRiver, HORIZON_OUTER, HORIZON_SECTORS } from '../../src/world/farField.ts';
import { waterVisibleNear, OCEAN_SAMPLE_RADIUS } from '../../src/world/oceanVisibility.js';
import { surfaceBlockAt, riverWaterWithin, seedClimate } from '../../src/world/climate.js';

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

describe('a river is seen where its voxels are not read', () => {
  /** Columns on a river's centre line at full strength, from the grid. */
  function centres(max) {
    const out = [];
    for (let i = 0; i < N && out.length < max; i += 3) {
      for (let j = 0; j < N && out.length < max; j += 3) {
        if (strength[i * N + j] < 1 || across[i * N + j] > 0.5) continue;
        const x = X0 + j * STEP, z = Z0 + i * STEP;
        const c = columnSurface(noise2D, x, z);
        if (c.continent >= OCEAN_CONTINENT_THRESHOLD && c.river.dist < 3) out.push([x, z]);
      }
    }
    return out;
  }

  it('the horizon ring draws water at every vertex within half its spacing of a river, so a river is an unbroken line', () => {
    const reach = (Math.PI * 2 * HORIZON_OUTER) / HORIZON_SECTORS / 2;
    const pts = centres(200);
    expect(pts.length, 'SETUP: river centres found').toBeGreaterThan(100);
    let drawn = 0, drawnAtZero = 0, total = 0;
    for (const [x, z] of pts) {
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2, d = reach * 0.8;
        const s = surfaceBlockAt(x + Math.cos(a) * d, z + Math.sin(a) * d);
        total++;
        if (s.isWater || farRiver(s.river, reach)) drawn++;
        if (s.isWater || farRiver(s.river, 0)) drawnAtZero++;
      }
    }
    expect(drawn / total).toBeGreaterThan(0.9);
    expect(drawnAtZero / total, 'CONTROL: the vertices drawn by the river\'s own width alone').toBeLessThan(0.6);
  });

  it('the ocean plane shows from every side of a river it can reach', () => {
    const sample = (x, z) => surfaceBlockAt(x, z).surfaceY;
    let n = 0;
    const dry = [];
    for (const [x, z] of centres(200)) {
      for (const d of [60, 75, 88]) {
        for (const a of [0.3, 1.9, 4.4]) {
          const cx = x + Math.cos(a) * d, cz = z + Math.sin(a) * d;
          n++;
          if (!waterVisibleNear(cx, cz, sample, riverWaterWithin, OCEAN_SAMPLE_RADIUS)) dry.push([cx, cz]);
        }
      }
    }
    expect(n, 'SETUP: river centres found').toBeGreaterThan(900);
    expect(dry, `of ${n} spots 60 to 88 m from a river`).toEqual([]);
  });

  it('a gully too weak to hold water is not drawn as water', () => {
    let dry = 0, drawn = 0;
    for (let i = 0; i < N; i += 2) {
      for (let j = 0; j < N; j += 2) {
        if (strength[i * N + j] <= 0 || across[i * N + j] > 1) continue;
        const s = surfaceBlockAt(X0 + j * STEP, Z0 + i * STEP);
        if (s.river.strength <= 0 || s.river.strength >= RIVER_WATER_STRENGTH || s.river.dist > s.river.halfWidth) continue;
        dry++;
        if (farRiver(s.river, 0)) drawn++;
      }
    }
    expect(dry, 'SETUP: gully columns found').toBeGreaterThan(10);
    expect(drawn).toBe(0);
  });
});
