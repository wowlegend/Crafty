import { describe, it, expect, beforeAll } from 'vitest';
import { CHUNK_SIZE } from '../../src/world/chunkLayout.js';
import { HEARTH_RADIUS, HEARTH_Y, HEARTH_CLEAR, HUB_PAD, hearthDistance } from '../../src/world/homeAnchor.js';
import { TREE_STRIDE } from '../../src/world/treeKinds.js';
import { STEP_UP } from '../../src/game/localPath.js';
import { ORIGIN_STRIDE, HIDDEN_LAYER } from '../../src/world/meadow.js';
import { columnFaces, floorInColumn, spawnGroundAt, SPAWN_SOLID_DEPTH } from '../../src/game/mobFloor.js';
import { HUB_BUILDINGS } from '../../src/world/hubLayout.js';

// THE HEARTH'S GROUND IS WALKED ONTO FROM EVERY SIDE (registry REVIEW:first-night:marchers-stall-se). On smooth land the
// pad used to sit on the natural grade with a ring of raised cube steps round it, and the outer step stood 1.3 to 1.6 m
// over the ground beside it on the west, past a mob's STEP_UP: the siege's marchers wedged against it. Two trees grew in
// that ring too. Here the worker builds the home chunks with smooth ground, and every column from the pad's edge out to
// 14 m on each side is read as the highest surface its mesh draws (smooth ground, cube steps, the pad's stone): no two
// neighbours along a walk may differ by more than STEP_UP, the pad's edge meets the ground flush, and no tree stands
// within HEARTH_CLEAR of the pad. A mob walks onto the pad from every bearing, the surface read between the columns too:
// there the ground sagged into a trough up to three metres deep beside the stone, a wall to the mob, while every column's
// centre read flush (world/smoothMesher.js CUBE_FIELD). A meadow clump by the pad's stone and the buildings'
// terraces stands on the ground, never in the stone, also where the stone is across a chunk's edge. The pad
// and the terraces stand on stone deep enough that a column walked down from the sky reads them as ground, as a spawn
// asks (game/mobFloor.js spawnGroundAt).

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

/**
 * Every face drawn over world (x, z), with whether a ray cast down meets its front: the chunk meshes wind every face
 * toward the air, and Rapier tells a trimesh's front from its back the same way (world/mobFloorProbe.js enteringSolid).
 */
function facesAt(x, z) {
  const out = [];
  for (const cx of new Set([Math.floor((x - 0.5) / CHUNK_SIZE), Math.floor((x + 0.5) / CHUNK_SIZE)])) {
    for (const cz of new Set([Math.floor((z - 0.5) / CHUNK_SIZE), Math.floor((z + 0.5) / CHUNK_SIZE)])) {
      const m = meshes.get(`${cx}_${cz}`);
      const lx = x - cx * CHUNK_SIZE, lz = z - cz * CHUNK_SIZE;
      const { positions: p, indices: ix } = m;
      for (let t = 0; t < ix.length; t += 3) {
        const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3;
        const d = (p[b + 2] - p[c + 2]) * (p[a] - p[c]) + (p[c] - p[b]) * (p[a + 2] - p[c + 2]);
        if (Math.abs(d) < 1e-12) continue;
        const l1 = ((p[b + 2] - p[c + 2]) * (lx - p[c]) + (p[c] - p[b]) * (lz - p[c + 2])) / d;
        const l2 = ((p[c + 2] - p[a + 2]) * (lx - p[c]) + (p[a] - p[c]) * (lz - p[c + 2])) / d;
        if (l1 < -1e-9 || l2 < -1e-9 || 1 - l1 - l2 < -1e-9) continue;
        const up = (p[b + 2] - p[a + 2]) * (p[c] - p[a]) - (p[b] - p[a]) * (p[c + 2] - p[a + 2]);
        out.push({ y: l1 * p[a + 1] + l2 * p[b + 1] + (1 - l1 - l2) * p[c + 1], entering: up > 0 });
      }
    }
  }
  return out;
}

/** The two ground probes the game binds to Rapier (world/mobFloorProbe.js), read off the drawn faces instead. */
function columnTop(x, z) {
  const f = facesAt(x, z);
  return f.length ? Math.max(...f.map((h) => h.y)) : null;
}
function floorAt(x, z, feet, clearance, reach) {
  const f = facesAt(x, z);
  const castDown = (y) => {
    let best = null;
    for (const h of f) if (h.y < y && (!best || h.y > best.y)) best = h;
    return best;
  };
  return floorInColumn(columnFaces(castDown, feet), feet, clearance, reach);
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
    // Beside the pad the ground eases to half a cell under the pad's top (world/heightAt.js hearthGrade), and reads a
    // third of a metre under it at the column's centre: a kerb, not a step. The old apron's top there was a whole cell
    // under the pad's.
    expect(flush, 'the ground beside the pad stands off its top').toBeLessThan(0.5);
  });

  it('lets a mob walk onto the pad from every bearing, as the ground snap allows it', () => {
    // The walk game/localPath.js settleOnGround makes: the floor under the probe point (x + 0.1, z + 0.1), refused when
    // it lies more than STEP_UP over the feet in a column the mob has not stood in, or when the column has no floor.
    const walls = [];
    const BEARINGS = 64, FROM = HEARTH_RADIUS + 5, STEP = 0.1;
    for (let k = 0; k < BEARINGS; k++) {
      const a = (k / BEARINGS) * Math.PI * 2;
      const sx = Math.cos(a) * FROM, sz = Math.sin(a) * FROM;
      let x = sx, z = sz, feet = columnTop(x + 0.1, z + 0.1);
      expect(Number.isFinite(feet), `SETUP: ground at bearing ${k}`).toBe(true);
      const n = Math.round(FROM / STEP);
      for (let i = 1; i <= n; i++) {
        const nx = sx * (1 - i / n), nz = sz * (1 - i / n);
        const next = floorAt(nx + 0.1, nz + 0.1, feet);
        const same = Math.floor(nx + 0.1) === Math.floor(x + 0.1) && Math.floor(nz + 0.1) === Math.floor(z + 0.1);
        if (next === null || next === Infinity || (!same && next - feet > STEP_UP)) {
          walls.push(`bearing ${k}: at (${x.toFixed(2)}, ${z.toFixed(2)}) feet ${feet.toFixed(2)}, next ${next}`);
          break;
        }
        x = nx; z = nz; feet = next;
      }
    }
    expect(walls).toEqual([]);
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

  it('stands every meadow clump on the ground where it is drawn, none in the stone', () => {
    let feet = 0, worst = 0, where = '';
    for (const m of meshes.values()) {
      if (!inner(m.cx, m.cz)) continue;
      const o = m.meadow.origins;
      for (let i = 0; i < o.length; i += ORIGIN_STRIDE) {
        if (o[i + 3] >= HIDDEN_LAYER) continue;
        // The highest surface of any kind: a clump under the pad's or a terrace's stone reads as far off as one in the air.
        const off = Math.abs(o[i + 1] - topAt(o[i], o[i + 2]));
        feet++;
        if (off > worst) { worst = off; where = `(${o[i].toFixed(2)}, ${o[i + 2].toFixed(2)}) y ${o[i + 1].toFixed(2)} smooth ${topAt(o[i], o[i + 2], true).toFixed(2)} layer ${o[i + 3]}`; }
      }
    }
    expect(feet, 'SETUP: clumps to stand').toBeGreaterThan(1000);
    // On the eased ground and across a chunk's edge a clump stands on its chunk's own triangles or the blend; a grass
    // blade over the bend by the stone once stood 0.4 to 0.8 m off it.
    expect(worst, `clump at ${where}`).toBeLessThan(0.2);
  });

  it('reads every column of the pad and the terraces as ground, and their inner columns as ground a mob may spawn on', () => {
    expect(facesAt(0.6, 0.6).find((h) => h.y === columnTop(0.6, 0.6))?.entering, "SETUP: the pad's top is met from the air").toBe(true);
    const squares = [[0, 0, HEARTH_RADIUS], ...HUB_BUILDINGS.map((b) => [b.pos[0], b.pos[1], HUB_PAD])];
    const shallow = [], refused = [];
    let read = 0;
    for (const [sx, sz, half] of squares) {
      for (let x = sx - half; x <= sx + half; x++) {
        for (let z = sz - half; z <= sz + half; z++) {
          read++;
          const px = x + 0.1, pz = z + 0.1;
          // As game/mobFloor.js groundTop asks: one floor query SPAWN_SOLID_DEPTH under the top answers the top.
          const under = floorAt(px, pz, PAD_TOP - SPAWN_SOLID_DEPTH - 0.1, 0, SPAWN_SOLID_DEPTH + 1);
          if (Math.abs(columnTop(px, pz) - PAD_TOP) > 1e-6 || Math.abs(under - PAD_TOP) > 1e-6) shallow.push([x, z]);
          // A spawn reads the four neighbours too; at a square's rim they are the land outside it, caves and all.
          if (Math.max(Math.abs(x - sx), Math.abs(z - sz)) === half) continue;
          const y = spawnGroundAt(floorAt, columnTop, px, pz);
          if (y === null || Math.abs(y - PAD_TOP) > 1e-6) refused.push([x, z]);
        }
      }
    }
    expect(read, 'SETUP: the pad and every terrace').toBe(15 * 15 + HUB_BUILDINGS.length * 7 * 7);
    expect(shallow, 'stone too shallow to read as ground').toEqual([]);
    expect(refused, 'refused to a spawn').toEqual([]);
  });
});
