import { describe, it, expect, beforeAll } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import { CHUNK_SIZE } from '../../src/world/chunkLayout.ts';
import { cellSolid } from '../../src/game/formFit.js';

// A CELL INSIDE SMOOTH GROUND READS SOLID (World W2 U5). The load fit and the stuck-in-rock watch ask whether a cell is
// solid ground from the trimeshes alone (game/formFit.js cellSolid). Counting the faces a ray up the cell crosses was
// right for the cube ground, whose every chunk mesh is closed; on smooth ground a cube's foot sinks into the ground, a
// cube face and a smooth face lie back to back on one plane, and the smooth field draws no face under its lowest ground.
// Under the Hearth the count read the rock as open, the load stood the player in it, and the e2e quest-text zombie was
// staged on a floor the player stood under (e2e quest-text on 4c4cc305).
//
// The real case: the worker's own chunks round the Hearth, smooth and cubes, as Rapier trimeshes placed where Terrain.jsx
// places them. The cube ground, read by the old count (closed meshes, where it is right), is the truth: the voxels are
// the same under both grounds. Beside it a CONTROL that the count misreads the smooth ground there, so the scenario is
// one that needs the fix.
//
// Mutation-Proof: see the commit's trailer.

// The worker module assigns self.onmessage at import and posts through self.postMessage, so it runs behind a stand-in
// `self`, as in smooth-ground-floor-gates; the stand-in is taken away before Rapier steps, whose wasm glue reads a
// global `self` and fails ("unreachable") on this one.
const posted = [];
let handler;
const standIn = { postMessage: (m) => posted.push(m), set onmessage(fn) { handler = fn; }, get onmessage() { return handler; } };
function send(type, payload) {
  globalThis.self = standIn;
  try { handler({ data: { type, payload } }); } finally { delete globalThis.self; }
}
beforeAll(async () => {
  await RAPIER.init({});
  globalThis.self = standIn;
  try { await import('../../src/world/terrain.worker.js'); } finally { delete globalThis.self; }
});

/** A Rapier world holding the worker's meshes for the 3x3 chunks round (x, z) with `ground`, as Terrain.jsx places them. */
function worldAround(x, z, ground) {
  send('init', { ground });
  send('load_modifications', { modifications: [] });
  posted.length = 0;
  const pcx = Math.floor(x / CHUNK_SIZE), pcz = Math.floor(z / CHUNK_SIZE);
  for (let cx = pcx - 1; cx <= pcx + 1; cx++) for (let cz = pcz - 1; cz <= pcz + 1; cz++) send('generate', { cx, cz });
  const latest = new Map();
  for (const m of posted) if (m.type === 'chunk_mesh') latest.set(`${m.payload.cx}_${m.payload.cz}`, m.payload);
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  for (const m of latest.values()) {
    if (!m.indices?.length) continue;
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(m.cx * CHUNK_SIZE, 0, m.cz * CHUNK_SIZE));
    world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(m.positions), new Uint32Array(m.indices)), body);
  }
  world.step();
  return world;
}

/** The old read: the faces a ray up the cell's middle crosses, counted; odd is solid. */
function countedSolid(world, x, y, z) {
  const ray = new RAPIER.Ray({ x: x + 0.5, y: y + 0.5, z: z + 0.5 }, { x: 0, y: 1, z: 0 });
  const terrain = (c) => c.shapeType() === RAPIER.ShapeType.TriMesh;
  let crossings = 0;
  for (let i = 0; i < 256; i++) {
    const hit = world.castRay(ray, 512, false, undefined, undefined, undefined, undefined, terrain);
    if (!hit) break;
    crossings++;
    ray.origin = { x: ray.origin.x, y: ray.origin.y + hit.timeOfImpact + 1e-3, z: ray.origin.z };
  }
  return crossings % 2 === 1;
}

// The Hearth's chunk and the ring round it; the smooth surface lies anywhere from its top cell's middle to the middle of
// the cell above, and a cube's foot sinks into it, so the cells within NEAR of a column's top may read either way.
const HEARTH = { x: 3, z: 6 };
const NEAR = 2;
const X0 = -16, X1 = 32, Y1 = 70;

/** For every column of the area: its cube-ground top and the cells, more than NEAR from it, where `read` on `world`
 *  disagrees with the cube ground's count. */
function misreads(truthWorld, world, read) {
  const out = [];
  let deep = 0;
  for (let x = X0; x < X1; x++) {
    for (let z = X0; z < X1; z++) {
      const truth = [];
      let top = -1;
      for (let y = 0; y < Y1; y++) {
        truth.push(countedSolid(truthWorld, x, y, z));
        if (truth[y]) top = y;
      }
      for (let y = 0; y < Y1; y++) {
        if (Math.abs(y - top) <= NEAR) continue;
        deep++;
        if (read(world, x, y, z) !== truth[y]) out.push([x, y, z, top, truth[y]]);
      }
    }
  }
  return { out, deep };
}

describe('cellSolid reads smooth ground as the voxels hold it, round the Hearth', () => {
  let smooth, cubes;
  beforeAll(() => {
    cubes = worldAround(HEARTH.x, HEARTH.z, 'cubes');
    smooth = worldAround(HEARTH.x, HEARTH.z, 'smooth');
  });

  it('the Hearth\'s own column is solid from the bottom of the world to its top, on both grounds', () => {
    for (const [name, world] of [['cubes', cubes], ['smooth', smooth]]) {
      const open = [];
      for (let y = 0; y < 52; y++) if (!cellSolid(world, RAPIER, HEARTH.x, y, HEARTH.z)) open.push(y);
      expect(open, `${name}: cells of the Hearth's column read open`).toEqual([]);
      expect(cellSolid(world, RAPIER, HEARTH.x, 53, HEARTH.z), `${name}: the air over the Hearth reads solid`).toBe(false);
    }
  });

  it('every cell more than two from its column\'s top reads as on cube ground', () => {
    const { out, deep } = misreads(cubes, smooth, (w, x, y, z) => cellSolid(w, RAPIER, x, y, z));
    expect(deep, 'SETUP: too few cells read').toBeGreaterThan(100000);
    expect(out.slice(0, 10), `${out.length} of ${deep} cells misread ([x, y, z, column top, truth])`).toEqual([]);
  });

  it('on cube ground it reads as the count does, cell for cell', () => {
    const { out } = misreads(cubes, cubes, (w, x, y, z) => cellSolid(w, RAPIER, x, y, z));
    expect(out.slice(0, 10), `${out.length} cube-ground cells read unlike the count`).toEqual([]);
  });

  it('CONTROL: the count misreads the smooth ground round the Hearth, its own column included', () => {
    const { out } = misreads(cubes, smooth, countedSolid);
    expect(out.length, 'the count reads the smooth ground right: this scenario shows nothing').toBeGreaterThan(1000);
    expect(countedSolid(smooth, HEARTH.x, 20, HEARTH.z), 'the count reads the Hearth\'s rock right').toBe(false);
  });
});
