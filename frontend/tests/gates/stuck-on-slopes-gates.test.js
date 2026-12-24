import { beforeAll, describe, expect, it } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import { MAX_SLOPE_CLIMB_RAD, groundUnder } from '../../src/game/grounding.js';
import { CONTROLLER_OFFSET, moveKinematic } from '../../src/game/kinematicMove.js';
import { GLUE_VELOCITY, applyGravity } from '../../src/game/locomotion.js';
import { BASE_CAPSULE } from '../../src/game/beasts.js';
import { makeStuckWatch, stuckInRock } from '../../src/game/stuckInRock.js';
import { CHUNK_SIZE, chunkOf } from '../../src/world/chunkLayout.js';
import { surfaceBlockAt } from '../../src/world/climate.js';
import { loadTerrainWorker, workerVerbIo } from '../_support/terrainWorker.js';

// Nobody who stands or walks on smooth ground is taken for one stuck in the rock (game/stuckInRock.ts): the terrain
// worker's own land on several seeds, its slopes, its snow and holes dug in it, under the player's own capsule and
// controller. The rescue moves the player and stops their fall, so one that fires on a slope is a stutter for as long as
// they stand there. That it still frees who is in the rock is tests/integration/stuck-in-rock-rapier.test.js's.

const DT = 1 / 60;
let io;
beforeAll(async () => {
  await RAPIER.init();
  await loadTerrainWorker();
  io = workerVerbIo({ onBroken: () => {} });
});

/** 3 by 3 chunks of `seed` round (x, z), with holes dug three deep every `holes` metres, as Rapier has them in play. Made once. */
const made = new Map();
function land(...of) {
  const key = JSON.stringify(of);
  if (!made.has(key)) made.set(key, make(...of));
  return made.get(key);
}
function make(seed, { x, z }, holes = 0) {
  io.post({ type: 'init', payload: { seed, ground: 'smooth' } });
  io.received.length = 0;
  const pcx = chunkOf(x), pcz = chunkOf(z), x0 = (pcx - 1) * CHUNK_SIZE, z0 = (pcz - 1) * CHUNK_SIZE, size = 3 * CHUNK_SIZE;
  for (let cx = pcx - 1; cx <= pcx + 1; cx++) for (let cz = pcz - 1; cz <= pcz + 1; cz++) io.post({ type: 'generate', payload: { cx, cz } });
  const dug = [];
  if (holes) for (let hx = x0 + 4; hx < x0 + size - 2; hx += holes) for (let hz = z0 + 4; hz < z0 + size - 2; hz += holes) {
    const top = surfaceBlockAt(hx, hz).surfaceY;
    for (let y = top; y > top - 3; y--) dug.push([hx, y, hz, 0]);
  }
  if (holes) io.post({ type: 'friend_edits', payload: { cells: dug } }); // all in one, so each chunk is drawn again once
  const latest = new Map(io.received.filter((m) => m.type === 'chunk_mesh' && m.payload.indices.length).map((m) => [`${m.payload.cx}_${m.payload.cz}`, m.payload]));
  const world = new RAPIER.World({ x: 0, y: -30, z: 0 });
  for (const m of latest.values()) {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(m.cx * CHUNK_SIZE, 0, m.cz * CHUNK_SIZE));
    world.createCollider(RAPIER.ColliderDesc.trimesh(m.positions, m.indices), body);
  }
  world.step();
  return { world, x0, z0, size };
}

/** Players set down all over it who come to rest, take a few steps and stand still: how many, and whom the rescue moved. */
function rescued({ world, x0, z0, size }, every = 3.17) {
  const top = (x, z, body) => { const hit = world.castRay(new RAPIER.Ray({ x, y: 255, z }, { x: 0, y: -1, z: 0 }), 300, true, undefined, undefined, undefined, body); return hit ? 255 - hit.timeOfImpact : null; };
  const moved = [];
  let stood = 0;
  for (let i = 0; (i + 1) * every < size - 6; i++) for (let k = 0; (k + 1) * every < size - 6; k++) {
    const x = x0 + 3 + i * every, z = z0 + 3 + k * every, ground = top(x, z);
    if (ground === null) continue;
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, ground + 4, z));
    const collider = world.createCollider(RAPIER.ColliderDesc.capsule(BASE_CAPSULE.halfHeight, BASE_CAPSULE.radius), body);
    const kcc = world.createCharacterController(CONTROLLER_OFFSET);
    kcc.enableAutostep(1.05, 0.2, true);
    kcc.enableSnapToGround(0.5);
    kcc.setMaxSlopeClimbAngle(MAX_SLOPE_CLIMB_RAD);
    const filter = (c) => c.parent()?.handle !== body.handle;
    const watch = makeStuckWatch(), way = ((i * 7 + k * 3) % 8) * (Math.PI / 4);
    let vy = 0, grounded = false;
    stood++;
    for (let f = 0; f < 110; f++) {
      world.step();
      vy = grounded ? GLUE_VELOCITY : applyGravity(vy, 1, DT);
      const go = f >= 40 && f < 65 ? 6 * DT : 0;
      moveKinematic(body, kcc, collider, { x: Math.cos(way) * go, y: vy * DT, z: Math.sin(way) * go }, filter);
      grounded = groundUnder(kcc, world, body, collider, filter) !== null;
      const spot = stuckInRock(watch, world, RAPIER, body, DT, (a, b) => top(a + 0.1, b + 0.1, body), []);
      if (spot) { const p = body.translation(); moved.push([p.x, p.y, p.z, spot.by]); break; }
    }
    world.removeCharacterController(kcc);
    world.removeRigidBody(body);
  }
  return { stood, moved };
}

describe('on smooth ground nobody is rescued from where they stand', () => {
  for (const [seed, at, holes] of [[7, { x: 0, z: -24 }], [7, { x: 0, z: 24 }], [12345, { x: 60, z: -60 }], [42, { x: 90, z: 40 }], [12345, { x: 60, z: -60 }, 5]]) {
    it(`seed ${seed} round ${at.x}, ${at.z}${holes ? ', full of holes' : ''}`, () => {
      const { stood, moved } = rescued(land(seed, at, holes));
      expect(stood).toBeGreaterThan(100);
      expect(moved).toEqual([]);
    });
  }

  it('and whoever is in the ground of a slope still is, onto its top', () => {
    const { world, x0, z0, size } = land(7, { x: 0, z: -24 });
    const groundAt = (x, z, body) => { const hit = world.castRay(new RAPIER.Ray({ x, y: 255, z }, { x: 0, y: -1, z: 0 }), 300, true, undefined, undefined, undefined, body); return 255 - hit.timeOfImpact; };
    for (let i = 0; i < 40; i++) {
      const x = x0 + 5 + ((i * 7.31) % (size - 10)), z = z0 + 5 + ((i * 11.7) % (size - 10)), ground = groundAt(x, z);
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, ground - 0.2 - (i % 4), z));
      world.createCollider(RAPIER.ColliderDesc.capsule(BASE_CAPSULE.halfHeight, BASE_CAPSULE.radius), body);
      world.step();
      const watch = makeStuckWatch();
      let spot = null;
      for (let f = 0; f < 60 && !spot; f++) spot = stuckInRock(watch, world, RAPIER, body, DT, (a, b) => groundAt(a + 0.1, b + 0.1, body), []);
      expect(spot, `sunk ${(0.2 + (i % 4)).toFixed(1)} m under ${x.toFixed(1)}, ${z.toFixed(1)}`).not.toBeNull();
      expect(spot.y - 0.9, 'stood in the ground still').toBeGreaterThan(groundAt(spot.x, spot.z, body) - 0.05);
      world.removeRigidBody(body);
    }
  });
});
