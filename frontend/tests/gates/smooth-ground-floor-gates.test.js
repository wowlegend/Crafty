import { describe, it, expect, beforeAll } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import { CHUNK_SIZE } from '../../src/world/chunkLayout.js';
import { createGroundIndex } from '../../src/world/groundIndex.js';
import { floorInColumn } from '../../src/game/mobFloor.js';
import { walkFaces } from '../_support/rapierGroundProbes.js';
import { isDungeonChunk, dungeonSiteNear, DUNGEON_FLOOR_Y } from '../../src/world/dungeonStamp.js';

// A mob's floor on smooth ground: where a cube meets natural ground its face and the smooth surface lie back to back, which once read a dungeon's room as a
// wall. The index and a Rapier world hold the same real chunks.

// The worker module assigns self.onmessage at import and posts through self.postMessage, so it runs behind a stand-in
// `self`, as in smooth-ground-worker-gates; the stand-in is taken away before Rapier steps, whose wasm glue reads a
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

/** The nearest room to the origin, as the e2e finds it. */
function nearestRoom() {
  for (let ring = 0; ring < 30; ring++) {
    for (let cx = -ring; cx <= ring; cx++) {
      for (let cz = -ring; cz <= ring; cz++) {
        if (Math.max(Math.abs(cx), Math.abs(cz)) === ring && isDungeonChunk(cx, cz)) return dungeonSiteNear(cx * 16 + 8, cz * 16 + 8);
      }
    }
  }
  return null;
}

/** The worker's meshes for the 3x3 chunks round (x, z) with `ground`: in a ground index, and in a Rapier world. */
function worldAround(x, z, ground) {
  send('init', { ground });
  send('load_modifications', { modifications: [] });
  posted.length = 0;
  const pcx = Math.floor(x / CHUNK_SIZE), pcz = Math.floor(z / CHUNK_SIZE);
  for (let cx = pcx - 1; cx <= pcx + 1; cx++) for (let cz = pcz - 1; cz <= pcz + 1; cz++) send('generate', { cx, cz });
  const latest = new Map();
  for (const m of posted) if (m.type === 'chunk_mesh') latest.set(`${m.payload.cx}_${m.payload.cz}`, m.payload);
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  const index = createGroundIndex();
  for (const m of latest.values()) {
    index.setChunk(m.cx, m.cz, m);
    if (!m.indices?.length) continue;
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(m.cx * CHUNK_SIZE, 0, m.cz * CHUNK_SIZE));
    world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(m.positions), new Uint32Array(m.indices)), body);
  }
  world.step();
  return { world, index };
}

/** The old walk: the same casts, their faces counted as alternating. */
function countingProbe(world) {
  const ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  const flags = RAPIER.QueryFilterFlags.ONLY_FIXED | RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
  const castDown = (y) => {
    ray.origin.y = y;
    const hit = world.castRay(ray, y + 512, false, flags);
    return hit ? y - hit.timeOfImpact : null;
  };
  return (x, z, feet) => {
    ray.origin.x = x + 0.1;
    ray.origin.z = z + 0.1;
    return floorInColumn(walkFaces(castDown, feet), feet);
  };
}

describe('the nearest dungeon room has a floor under smooth ground, read by the game\'s ground index', () => {
  const room = nearestRoom();
  it('SETUP: a room within 30 chunks', () => expect(room, 'no room near the origin').toBeTruthy());

  for (const ground of ['smooth', 'cubes']) {
    it(`${ground}: the floor beside the altar is the room's floor, from the feet and from above the room`, () => {
      const { world, index: { floorAt } } = worldAround(room.x, room.z, ground);
      const x = room.x + 3, z = room.z;
      expect(floorAt(x, z, DUNGEON_FLOOR_Y + 0.5), `no floor at ${DUNGEON_FLOOR_Y} beside the altar ${JSON.stringify(room)}`).toBeCloseTo(DUNGEON_FLOOR_Y, 3);
      expect(floorAt(x, z, DUNGEON_FLOOR_Y + 2), 'a mob standing in the room').toBeCloseTo(DUNGEON_FLOOR_Y, 3);
      expect(floorAt(room.x, room.z, DUNGEON_FLOOR_Y + 1.5), 'the altar').toBeCloseTo(DUNGEON_FLOOR_Y + 1, 3);
      world.free();
    });
  }

  it('CONTROL: counting the faces reads the smooth room as a wall', () => {
    const { world } = worldAround(room.x, room.z, 'smooth');
    expect(countingProbe(world)(room.x + 3, room.z, DUNGEON_FLOOR_Y + 0.5)).toBe(Infinity);
    world.free();
  });
});
