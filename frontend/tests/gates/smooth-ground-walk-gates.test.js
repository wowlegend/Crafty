import { describe, it, expect, beforeAll } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import { supportedGround, MAX_SLOPE_CLIMB_RAD } from '../../src/game/grounding.js';
import { moveKinematic } from '../../src/game/kinematicMove.js';
import { GLUE_VELOCITY, applyGravity } from '../../src/game/locomotion.js';
import { BASE_CAPSULE } from '../../src/game/beasts.js';
import { CHUNK_SIZE } from '../../src/world/chunkLayout.js';

// SMOOTH LAND WALKS AT LEAST AS FREELY AS THE CUBES IT REPLACES (World W2 U4). The controller climbs a face up to 45
// degrees and steps 1.05 m; a cube's one-block step is a step, but a smooth hill as steep is a slope, and a slope past
// 45 degrees is a wall. So the same land is walked both ways: 5x5 chunks the terrain worker builds with the switch off
// and on, each a Rapier trimesh, and the player's capsule and controller made as player/Player.tsx makes them, driven on the
// 1/60 s step as the Player drives it (moveKinematic, gravity, the glue, supportedGround), from 25 starts in 8 directions
// for 2 s at 6 m/s. A walk stalls when it makes less than half its 12 m or falls through the ground. Smooth land must
// stall no more than the cubes. (Rapier's controller climbs these smooth slopes even with its climb angle at 30 degrees:
// measured, so the slope limit is not where smooth land could fail the player; a hole in the surface is.)
//
// Measured 2026-12-13, seed 12345: cubes 145 of 392 walks stalled (trees, water, two-block steps), smooth 55.

const DT = 1 / 60;
const SEED = 12345;
let worker;

beforeAll(async () => {
  await RAPIER.init();
  const posted = [];
  let handler;
  // Rapier's wasm glue reads `self` and traps on the stand-in the worker needs, so it is put back between calls.
  const had = globalThis.self;
  const stand = { postMessage: (m) => posted.push(m), set onmessage(fn) { handler = fn; }, get onmessage() { return handler; } };
  globalThis.self = stand;
  await import('../../src/world/terrain.worker.js');
  globalThis.self = had;
  worker = (ground) => {
    globalThis.self = stand;
    handler({ data: { type: 'init', payload: { seed: SEED, ground } } });
    handler({ data: { type: 'load_modifications', payload: { modifications: [] } } });
    const out = [];
    for (let cz = -4; cz <= 0; cz++) {
      for (let cx = 0; cx <= 4; cx++) {
        posted.length = 0;
        handler({ data: { type: 'generate', payload: { cx, cz } } });
        out.push(posted.filter((p) => p.type === 'chunk_mesh').at(-1).payload);
      }
    }
    globalThis.self = had;
    return out;
  };
});

/** The walks that stall on `meshes`, of all walked. */
function stalls(meshes) {
  const world = new RAPIER.World({ x: 0, y: -30, z: 0 });
  for (const m of meshes) {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(m.cx * CHUNK_SIZE, 0, m.cz * CHUNK_SIZE));
    world.createCollider(RAPIER.ColliderDesc.trimesh(m.positions, m.indices), body);
  }
  world.step();
  let stalled = 0, walked = 0;
  for (let sz = -60; sz <= -12; sz += 12) {
    for (let sx = 12; sx <= 60; sx += 12) {
      const x0 = sx + 0.3, z0 = sz + 0.3;
      const ground = world.castRay(new RAPIER.Ray({ x: x0, y: 200, z: z0 }, { x: 0, y: -1, z: 0 }), 300, true);
      if (!ground) continue;
      for (let d = 0; d < 8; d++) {
        const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x0, 200 - ground.timeOfImpact + 1, z0));
        const collider = world.createCollider(RAPIER.ColliderDesc.capsule(BASE_CAPSULE.halfHeight, BASE_CAPSULE.radius), body);
        const kcc = world.createCharacterController(0.05);
        kcc.enableAutostep(1.05, 0.2, true);
        kcc.enableSnapToGround(0.5);
        kcc.setMaxSlopeClimbAngle(MAX_SLOPE_CLIMB_RAD);
        const filter = (c) => { const p = c.parent(); return !p || p.handle !== body.handle; };
        const a = (d * Math.PI) / 4, ux = Math.cos(a), uz = Math.sin(a);
        let vy = 0, grounded = false;
        for (let f = 0; f < 120; f++) {
          world.step();
          vy = grounded ? GLUE_VELOCITY : applyGravity(vy, 1, DT);
          moveKinematic(body, kcc, collider, { x: ux * 6 * DT, y: vy * DT, z: uz * 6 * DT }, filter);
          grounded = supportedGround(kcc, world, body, collider, filter);
        }
        const t = body.translation();
        walked++;
        // A walk stalls when it makes less than half its way, or ends under the ground it set out on: a fall through.
        const under = world.castRay(new RAPIER.Ray({ x: t.x, y: 200, z: t.z }, { x: 0, y: -1, z: 0 }), 300, true);
        const fell = under && t.y < 200 - under.timeOfImpact - 1;
        if ((t.x - x0) * ux + (t.z - z0) * uz < 6 || fell) stalled++;
        world.removeCharacterController(kcc);
        world.removeRigidBody(body);
      }
    }
  }
  return { stalled, walked };
}

describe('smooth land under the player', () => {
  it('stalls no more walks than the cubes it replaces', () => {
    const cubes = stalls(worker('cubes'));
    const smooth = stalls(worker('smooth'));
    expect(smooth.walked, 'SETUP: every start found ground both ways').toBe(cubes.walked);
    expect(cubes.walked, 'SETUP: walks').toBeGreaterThan(150);
    expect(smooth.stalled, `smooth ${smooth.stalled} stalled, cubes ${cubes.stalled}, of ${cubes.walked}`).toBeLessThanOrEqual(cubes.stalled);
  });
});
