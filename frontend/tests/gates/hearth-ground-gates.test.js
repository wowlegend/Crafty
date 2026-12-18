import { describe, it, expect, beforeAll } from 'vitest';
import { CHUNK_SIZE } from '../../src/world/chunkLayout.js';
import { HEARTH_RADIUS, HEARTH_Y, HEARTH_CLEAR, hearthDistance } from '../../src/world/homeAnchor.js';
import { TREE_STRIDE } from '../../src/world/treeKinds.js';
import { STEP_UP } from '../../src/game/localPath.js';
import { bladeTransform, BLADE_HEIGHT } from '../../src/game/grassVariation.js';

// THE HEARTH'S GROUND IS WALKED ONTO FROM EVERY SIDE (registry REVIEW:first-night:marchers-stall-se). On smooth land the
// pad used to sit on the natural grade with a ring of raised cube steps round it, and the outer step stood 1.3 to 1.6 m
// over the ground beside it on the west, past a mob's STEP_UP: the siege's marchers wedged against it. Two trees grew in
// that ring too. Here the worker builds the home chunks with smooth ground, and every column from the pad's edge out to
// 14 m on each side is read as the highest surface its mesh draws (smooth ground, cube steps, the pad's stone): no two
// neighbours along a walk may differ by more than STEP_UP, the pad's edge meets the ground flush, and no tree stands
// within HEARTH_CLEAR of the pad. The surface takes cubes for air and bends down to meet the pad's stone and the
// buildings' terraces, so a grass blade by them is left out rather than stood in the air over the bend, also where the
// stone is across a chunk's edge.

const REACH = 14;
const PAD_TOP = HEARTH_Y + 1;

let meshes, inner;
beforeAll(async () => {
  const posted = [];
  let handler;
  globalThis.self = { postMessage: (m) => posted.push(m), set onmessage(fn) { handler = fn; }, get onmessage() { return handler; } };
  await import('../../src/world/terrain.worker.js');
  const send = (type, payload) => handler({ data: { type, payload } });
  send('init', { seed: 12345, ground: 'smooth' });
  send('load_modifications', { modifications: [] });
  const lo = Math.floor(-(HEARTH_RADIUS + REACH + 1) / CHUNK_SIZE), hi = Math.floor((HEARTH_RADIUS + REACH + 1) / CHUNK_SIZE);
  for (let cz = lo - 1; cz <= hi + 1; cz++) for (let cx = lo - 1; cx <= hi + 1; cx++) send('generate', { cx, cz });
  // A chunk is meshed again when a neighbour arrives; the last mesh posted is the one drawn.
  inner = (cx, cz) => cx >= lo && cx <= hi && cz >= lo && cz <= hi;
  meshes = new Map();
  for (const m of posted) if (m.type === 'chunk_mesh') meshes.set(`${m.payload.cx}_${m.payload.cz}`, m.payload);
}, 120_000);

/**
 * The highest surface drawn over world (x, z): any triangle (a walker's ground), or `smoothOnly`. Surface nets puts a
 * chunk's last vertices half a cell inside its edge, so a point within half a cell of an edge may be under the mesh of
 * the chunk across it: every chunk within half a cell is read.
 */
function topAt(x, z, smoothOnly = false) {
  let best = -Infinity;
  for (const cx of new Set([Math.floor((x - 0.5) / CHUNK_SIZE), Math.floor((x + 0.5) / CHUNK_SIZE)])) {
    for (const cz of new Set([Math.floor((z - 0.5) / CHUNK_SIZE), Math.floor((z + 0.5) / CHUNK_SIZE)])) {
      best = Math.max(best, chunkTopAt(cx, cz, x, z, smoothOnly));
    }
  }
  return best;
}

function chunkTopAt(cx, cz, x, z, smoothOnly) {
  const m = meshes.get(`${cx}_${cz}`);
  expect(m, `SETUP: chunk (${cx}, ${cz}) meshed`).toBeTruthy();
  const lx = x - cx * CHUNK_SIZE, lz = z - cz * CHUNK_SIZE;
  const { positions: p, indices: ix, colors } = m;
  let best = -Infinity;
  for (let t = 0; t < ix.length; t += 3) {
    if (smoothOnly && colors[ix[t] * 3 + 2] !== 1) continue;
    const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3;
    if (Math.max(p[a], p[b], p[c]) < lx || Math.min(p[a], p[b], p[c]) > lx) continue;
    if (Math.max(p[a + 2], p[b + 2], p[c + 2]) < lz || Math.min(p[a + 2], p[b + 2], p[c + 2]) > lz) continue;
    const d = (p[b + 2] - p[c + 2]) * (p[a] - p[c]) + (p[c] - p[b]) * (p[a + 2] - p[c + 2]);
    if (Math.abs(d) < 1e-12) continue;
    const l1 = ((p[b + 2] - p[c + 2]) * (lx - p[c]) + (p[c] - p[b]) * (lz - p[c + 2])) / d;
    const l2 = ((p[c + 2] - p[a + 2]) * (lx - p[c]) + (p[a] - p[c]) * (lz - p[c + 2])) / d;
    if (l1 < -1e-9 || l2 < -1e-9 || 1 - l1 - l2 < -1e-9) continue;
    best = Math.max(best, l1 * p[a + 1] + l2 * p[b + 1] + (1 - l1 - l2) * p[c + 1]);
  }
  return best;
}

/** Every walk straight out from the pad: one per column of each side, from the pad's last column to REACH past it. */
function walks() {
  const out = [];
  for (let along = -HEARTH_RADIUS; along <= HEARTH_RADIUS; along++) {
    for (const [ax, az, sx, sz] of [[1, 0, 0, 1], [-1, 0, 0, 1], [0, 1, 1, 0], [0, -1, 1, 0]]) {
      const walk = [];
      for (let k = 0; k <= REACH; k++) {
        const r = HEARTH_RADIUS + k;
        walk.push([ax * r + sx * along + 0.5, az * r + sz * along + 0.5]);
      }
      out.push(walk);
    }
  }
  return out;
}

describe("the Hearth's ground", () => {
  it('meets the pad flush and climbs or falls by under STEP_UP a column on every walk out from it', () => {
    let worst = 0, where = '', steps = 0, flush = 0;
    for (const walk of walks()) {
      const tops = walk.map(([x, z]) => topAt(x, z));
      expect(tops[0], `SETUP: the pad's own column at (${walk[0]})`).toBeCloseTo(PAD_TOP, 3);
      flush = Math.max(flush, Math.abs(tops[1] - PAD_TOP));
      for (let k = 1; k < tops.length; k++) {
        expect(Number.isFinite(tops[k]), `SETUP: ground drawn at (${walk[k]})`).toBe(true);
        const step = Math.abs(tops[k] - tops[k - 1]);
        steps++;
        if (step > worst) { worst = step; where = `(${walk[k - 1]}) to (${walk[k]})`; }
      }
    }
    expect(steps, 'SETUP: every walk read').toBe(15 * 4 * REACH);
    expect(worst, `steepest step ${where}`).toBeLessThanOrEqual(STEP_UP);
    // Beside the pad the ground's own height is the pad's top, but the surface takes the pad's stone for air and bends
    // down to meet it, a third of a metre at the column's centre: a kerb, not a step. The old apron's top there was a
    // whole cell under the pad's.
    expect(flush, 'the ground beside the pad stands off its top').toBeLessThan(0.5);
  });

  it('grows no tree within HEARTH_CLEAR of the pad', () => {
    let trees = 0;
    const near = [];
    for (const m of meshes.values()) {
      for (let t = 0; t < m.trees.length; t += TREE_STRIDE) {
        const x = m.trees[t] - 0.5, z = m.trees[t + 2] - 0.5;
        trees++;
        if (hearthDistance(x, z) <= HEARTH_CLEAR) near.push([x, z]);
      }
    }
    expect(trees, 'SETUP: the home chunks grow trees').toBeGreaterThan(5);
    expect(near).toEqual([]);
  });

  it('stands every grass blade on the ground where it is drawn, the blades by the stone left out', () => {
    let feet = 0, worst = 0, where = '';
    for (const m of meshes.values()) {
      if (!inner(m.cx, m.cz)) continue;
      for (const [x, y, z] of m.grassTops) {
        const { px, py, pz, scale } = bladeTransform(x, y, z);
        const off = Math.abs(py - (BLADE_HEIGHT / 2) * scale - topAt(px, pz, true));
        feet++;
        if (off > worst) { worst = off; where = `(${x}, ${z})`; }
      }
    }
    expect(feet, 'SETUP: blades to stand').toBeGreaterThan(100);
    // On the eased ground and across a chunk's edge the blend parts from the surface by up to an eighth of a metre; a
    // blade over the bend by the stone stood 0.4 to 0.8 m off it.
    expect(worst, `blade at ${where}`).toBeLessThan(0.2);
  });
});
