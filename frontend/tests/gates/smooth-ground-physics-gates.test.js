import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { CHUNK_SIZE } from '../../src/world/chunkLayout.js';
import { makeWorldNoise } from '../../src/world/worldNoise.js';
import { columnSurface } from '../../src/world/columnSurface.js';
import { mineTarget } from '../../src/world/buildTarget.js';
import { smoothHitCell, setSmoothGround } from '../../src/world/smoothHit.js';
import { placeAtHit } from '../../src/world/placeAtHit.js';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { createGroundIndex } from '../../src/world/groundIndex.js';
import { seedClimate } from '../../src/world/climate.js';
import { caveTook, homeCaves } from '../../src/world/caves/where.ts';

// MINING, PLACING AND MOB FLOORS ON SMOOTH GROUND (World W2 U4; brief docs/superpowers/plans/2026-12-13-world-w2-smooth-land-brief.md).
// The terrain worker builds a chunk with smooth land on; its mesh becomes a Rapier trimesh as Terrain.jsx makes it, and
// rays cast as the build ray casts them (castRayAndGetNormal, solid) meet the ground. The cell mineTarget names, the one
// the click mines and the outline frames, must be a ground cell, and the cell placeAtHit sends the worker must be air:
// on smooth ground a step of a hundredth past the hit can land in the air above the ground, or before it in the ground.
// And the ground index's walk down a column (game/mobFloor.js) must find the smooth ground under a tree's canopy.
//
// WHAT THIS DOES NOT CHECK: the build ray's own cast (world/buildRay.js; tests/e2e/the-cut.spec.js mines through a real
// click) and the worker's edit (smooth-ground-worker-gates digs and places through it).

const SEED = 12345;
const CX = 5, CZ = 2;
let mesh;
let world;
let groundCollider;
let noise2D;

beforeAll(async () => {
  setSmoothGround(true);
  await RAPIER.init();
  const posted = [];
  let handler;
  // The worker posts through `self`; Rapier's wasm glue reads `self` too and traps on the stand-in, so it is put back first.
  const had = globalThis.self;
  globalThis.self = { postMessage: (m) => posted.push(m), set onmessage(fn) { handler = fn; }, get onmessage() { return handler; } };
  await import('../../src/world/terrain.worker.js');
  handler({ data: { type: 'init', payload: { seed: SEED, ground: 'smooth' } } });
  handler({ data: { type: 'generate', payload: { cx: CX, cz: CZ } } });
  globalThis.self = had;
  mesh = posted.find((m) => m.type === 'chunk_mesh').payload;
  ({ noise2D } = makeWorldNoise(SEED));
  seedClimate(SEED);
  world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(CX * CHUNK_SIZE, 0, CZ * CHUNK_SIZE));
  groundCollider = world.createCollider(RAPIER.ColliderDesc.trimesh(mesh.positions, mesh.indices), body);
  // A standing tree is drawn as its model, so its cells collide as the chunk's second trimesh, as Terrain.jsx makes it.
  expect(mesh.treeShape, 'SETUP: the chunk grows a tree').toBeTruthy();
  world.createCollider(RAPIER.ColliderDesc.trimesh(mesh.treeShape.positions, mesh.treeShape.indices), body);
  world.step();
});
afterAll(() => setSmoothGround(false));

/** The natural top cell of world column (x, z). */
const topOf = (x, z) => columnSurface(noise2D, x, z).surfaceY;

/** Rays from an eye 1.6 m over the ground at each point, aimed at ground points a few metres off: the hits on the smooth
 *  surface, with their cells. */
function smoothHits() {
  const out = [];
  const ox = CX * CHUNK_SIZE, oz = CZ * CHUNK_SIZE;
  for (let ez = 4; ez <= 12; ez += 2) {
    for (let ex = 4; ex <= 12; ex += 2) {
      const eye = new THREE.Vector3(ox + ex + 0.3, columnSurface(noise2D, ox + ex, oz + ez).groundY + 2.1, oz + ez + 0.7);
      for (const [dx, dz] of [[3, 0], [-2, 2], [0, -3], [2.5, 2.5], [-3, -1], [1, 0.4]]) {
        const tx = eye.x + dx, tz = eye.z + dz;
        const target = new THREE.Vector3(tx, columnSurface(noise2D, Math.floor(tx), Math.floor(tz)).groundY + 0.5, tz);
        const direction = target.sub(eye).normalize();
        const hit = world.castRayAndGetNormal(new RAPIER.Ray(eye, direction), 8, true);
        if (!hit) continue;
        const t = hit.featureId;
        // featureId numbers the triangles of the collider hit; only the ground's own trimesh holds smooth ones.
        const smooth = t !== undefined && hit.collider.handle === groundCollider.handle && mesh.colors[mesh.indices[t * 3] * 3 + 2] === 1;
        if (!smooth) continue;
        const hitPoint = eye.clone().add(direction.clone().multiplyScalar(hit.timeOfImpact));
        out.push({ hitPoint, normal: { x: hit.normal.x, y: hit.normal.y, z: hit.normal.z }, direction: direction.clone().multiplyScalar(hit.timeOfImpact) });
      }
    }
  }
  return out;
}

describe('a click on smooth ground', () => {
  it('mines a ground cell, the one under the hit', () => {
    const hits = smoothHits();
    expect(hits.length, 'SETUP: rays that meet the smooth ground').toBeGreaterThan(100);
    const air = [];
    for (const h of hits) {
      const c = mineTarget(h.hitPoint, h.direction, { worldBlocks: new Map() }, h.normal);
      if (c.y > topOf(c.x, c.z)) air.push(`${c.x}_${c.y}_${c.z}`);
    }
    expect(air, 'cells named for a mine that hold no ground').toEqual([]);
  });

  it('places into the air over the ground, never into it', async () => {
    const hits = smoothHits();
    const into = [];
    for (const h of hits) {
      useGameStore.setState({
        selectedBlock: 'stone', buildingMode: 'single', worldBlocks: new Map(), playerRigidBodyRef: { current: null },
        consumeForPlacement: () => true, addNotification: () => {},
      });
      let sent = null;
      await placeAtHit({ ...h, direction: h.direction.clone().normalize() }, {
        editCells: (edit, done) => { sent = edit.cells; done([]); },
      });
      expect(sent, 'SETUP: the place reached the worker').toBeTruthy();
      for (const c of sent) if (c.y <= topOf(c.x, c.z)) into.push(`${c.x}_${c.y}_${c.z}`);
    }
    expect(into, 'cells sent to be filled that already hold ground').toEqual([]);
  });

  it('on a cube face the face rules still hold: the block hit is mined, the cell it looks into is placed', async () => {
    // A trunk's side, one cell over the ground: the trunk is mined, not the ground cell under it.
    const T = topOf(40, -40);
    const trunk = { hitPoint: new THREE.Vector3(40, T + 1.5, -39.5), normal: { x: -1, y: 0, z: 0 }, direction: new THREE.Vector3(1, 0, 0) };
    expect(mineTarget(trunk.hitPoint, trunk.direction, { worldBlocks: new Map() }, trunk.normal)).toEqual({ x: 40, y: T + 1, z: -40 });
    const hit = { hitPoint: new THREE.Vector3(10.4, 20, 10.6), normal: { x: 0, y: 1, z: 0 }, direction: new THREE.Vector3(0, -3, 0) };
    expect(mineTarget(hit.hitPoint, hit.direction, {}, hit.normal)).toEqual({ x: 10, y: 19, z: 10 });
    const side = { hitPoint: new THREE.Vector3(7, 20.9, 3.2), normal: { x: -1, y: 0, z: 0 }, direction: new THREE.Vector3(2, 0, 0) };
    expect(mineTarget(side.hitPoint, side.direction, {}, side.normal)).toEqual({ x: 7, y: 20, z: 3 });
    let sent = null;
    await placeAtHit({ ...side, direction: side.direction.clone().normalize() }, { editCells: (edit, done) => { sent = edit.cells; done([]); } });
    expect(sent.map(({ x, y, z }) => ({ x, y, z }))).toEqual([{ x: 6, y: 20, z: 3 }]);
  });

  it("the player's own edits outrank the column's natural top", () => {
    const x = 40, z = -40;
    const T = topOf(x, z);
    const n = { x: 0.1, y: 0.99, z: 0 };
    const high = { x: x + 0.5, y: T + 1.7, z: z + 0.5 }, low = { x: x + 0.5, y: T + 0.2, z: z + 0.5 };
    const edits = (...e) => new Map(e.map(([y, b]) => [`${x}_${y}_${z}`, b]));
    expect(smoothHitCell(high, n, -1, edits()).y, 'the air over the top steps down to it').toBe(T);
    expect(smoothHitCell(high, n, -1, edits([T, 0])).y, 'not to a top the player mined').toBe(T + 1);
    expect(smoothHitCell(high, n, -1, edits([T + 1, 14])).y, 'a block the player placed there is what is mined').toBe(T + 1);
    expect(smoothHitCell(low, n, 1, edits()).y, 'the top steps up to the air over it').toBe(T + 1);
    expect(smoothHitCell(low, n, 1, edits([T, 0])).y, 'a mined top is air to build in').toBe(T);
    expect(smoothHitCell(low, n, 1, edits([T + 1, 14])).y, 'not up into a block the player placed').toBe(T);
  });

  it("a block set on the floor of a cave's way in stands on it, though no edit says that the cave took the top away", () => {
    const { mouth } = homeCaves(noise2D)[0], cut = [];
    for (let x = Math.floor(mouth.x) - 14; x < mouth.x + 14; x++) for (let z = Math.floor(mouth.z) - 14; z < mouth.z + 14; z++) {
      const T = topOf(x, z);
      if (caveTook(noise2D, x, T, z) && !caveTook(noise2D, x, T - 1, z)) cut.push({ x, y: T, z });
    }
    expect(cut.length, 'SETUP: the way in is nowhere one block deep').toBeGreaterThan(3);
    for (const c of cut) expect(smoothHitCell({ x: c.x + 0.5, y: c.y + 0.2, z: c.z + 0.5 }, { x: 0.1, y: 0.99, z: 0 }, 1, new Map())).toEqual(c);
  });
});

/** The highest smooth surface over world (x, z), from the chunk's own triangles. */
function groundAt(x, z) {
  const { positions: p, indices: ix, colors: c } = mesh;
  const lx = x - CX * CHUNK_SIZE, lz = z - CZ * CHUNK_SIZE;
  let best = -Infinity;
  for (let t = 0; t < ix.length; t += 3) {
    if (c[ix[t] * 3 + 2] !== 1) continue;
    const a = ix[t] * 3, b = ix[t + 1] * 3, d0 = ix[t + 2] * 3;
    const d = (p[b + 2] - p[d0 + 2]) * (p[a] - p[d0]) + (p[d0] - p[b]) * (p[a + 2] - p[d0 + 2]);
    if (Math.abs(d) < 1e-12) continue;
    const l1 = ((p[b + 2] - p[d0 + 2]) * (lx - p[d0]) + (p[d0] - p[b]) * (lz - p[d0 + 2])) / d;
    const l2 = ((p[d0 + 2] - p[a + 2]) * (lx - p[d0]) + (p[a] - p[d0]) * (lz - p[d0 + 2])) / d;
    if (l1 < -1e-9 || l2 < -1e-9 || 1 - l1 - l2 < -1e-9) continue;
    best = Math.max(best, l1 * p[a + 1] + l2 * p[b + 1] + (1 - l1 - l2) * p[d0 + 1]);
  }
  return best;
}

/** The faces over world column (x, z) higher than `above`, from the sky down. */
function facesAbove(x, z, above) {
  const ray = new RAPIER.Ray({ x: x + 0.1, y: 255, z: z + 0.1 }, { x: 0, y: -1, z: 0 });
  const out = [];
  for (let y = 255; ;) {
    ray.origin.y = y;
    const hit = world.castRay(ray, 400, false);
    if (!hit || y - hit.timeOfImpact <= above) return out;
    out.push((y -= hit.timeOfImpact));
    y -= 0.01;
  }
}

describe('on cube ground the hit rules are the cubes\' own', () => {
  // The verbs take a hit inside a cell to mean that cell (the e2e harness places a roof by its cells' centres:
  // mob-floor.spec.js, ore-glow.spec.js). With smooth ground off nothing may read such a hit as smooth ground.
  it('a hit at a cell\'s centre places in that cell and names it for mining', async () => {
    setSmoothGround(false);
    try {
      const centre = { hitPoint: new THREE.Vector3(3.5, 80.5, -4.5), normal: { x: 0, y: 1, z: 0 }, direction: new THREE.Vector3(0, -1, 0) };
      expect(smoothHitCell(centre.hitPoint, centre.normal, 1, new Map()), 'cube ground read a hit as smooth').toBeNull();
      let sent = null;
      await placeAtHit(centre, { editCells: (edit, done) => { sent = edit.cells; done([]); } });
      expect(sent.map(({ x, y, z }) => ({ x, y, z }))).toEqual([{ x: 3, y: 80, z: -5 }]);
    } finally {
      setSmoothGround(true);
    }
  });
});

describe('a mob on smooth ground', () => {
  it('stands on the ground in the open and under a canopy, not on the canopy', () => {
    const index = createGroundIndex();
    index.setChunk(CX, CZ, mesh);
    const { topAt: top, floorAt: floor } = index;
    let open = 0, canopy = 0;
    const wrong = [];
    for (let z = 2; z < CHUNK_SIZE - 2; z++) {
      for (let x = 2; x < CHUNK_SIZE - 2; x++) {
        const wx = CX * CHUNK_SIZE + x, wz = CZ * CHUNK_SIZE + z;
        const g = groundAt(wx + 0.1, wz + 0.1);
        const t = top(wx, wz);
        // A canopy is a top and a bottom face with room under it; a lone face over the ground is a bush the mob is in.
        const over = facesAbove(wx, wz, g + 1.5);
        const under = over.length >= 2 && over.length % 2 === 0;
        if (Math.abs(t - g) < 1e-3) open++;
        else if (under) canopy++;
        else continue;
        const f = floor(wx, wz, g + 0.05);
        if (!(Math.abs(f - g) < 1e-3)) wrong.push(`${wx},${wz}: floor ${f}, ground ${g.toFixed(3)}${under ? ' (canopy)' : ''}`);
      }
    }
    expect(open, 'SETUP: open columns').toBeGreaterThan(80);
    expect(canopy, 'SETUP: columns under a canopy').toBeGreaterThan(3);
    expect(wrong).toEqual([]);
  });
});
