import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import { makeMobFloorProbe, makeMobGroundProbe } from '../../src/world/mobFloorProbe.js';
import { createPlacedCellColliders, createEditSeq } from '../../src/world/placedCellColliders.js';
import { generateMesh } from '../../src/world/mesher.js';
import { CHUNK_VOLUME, voxelIndex } from '../../src/world/chunkLayout.js';

/**
 * THE MOB GROUND AND FLOOR PROBES SEE A CHUNK RE-MESHED SINCE THE LAST WORLD STEP (src/world/mobFloorProbe.js, registered by
 * Terrain.jsx as the store's getMobGroundLevel and getMobFloor).
 *
 * Rapier (rapier3d-compat 0.19.2) answers world.castRay from a broad-phase BVH that only a world step updates. When a roof
 * is built, its cells' stand-in cuboids are indexed at the next step; then the chunk re-meshes, React removes the old
 * trimesh and makes the new one, and until the following step the world's query has no ground under the roof and none
 * around it. The floor probe under the roof then met the cuboids' two faces alone and called the column a wall
 * (Infinity), and the top probe beside the roof met nothing (null). On CI's software renderer a frame, and so the window,
 * lasts seconds: tests/e2e/mob-floor.spec.js read both (registry REVIEW:e2e-flakes:mob-floor-roof-floor-infinity,
 * REVIEW:engine-bump:mob-floor-headings). In the game, any read between the commit and the next step (an event handler,
 * a worker reply) saw the same. With real Rapier, the real mesher and the real placed-cell registry, the build is driven
 * through exactly that order, and the probes are read in the window and after the step.
 */

beforeAll(async () => {
  await RAPIER.init();
});

const GROUND = 52; // the top face of the ground: solid blocks y 0..51
const ROOF = 56; // the roof's cells sit at y 56, so their top face is 57
// A 4 x 3 roof over the seam between chunks 0_0 and 1_0 (x 14..17, z 5..7), so both chunks re-mesh in one commit, as a roof
// over any chunk border does. A lone chunk rebuilt in place gets its old BVH leaf back and is found anyway; two rebuilt
// together swap leaves, and each new trimesh is looked for where the other one lies (world/placedCellColliders.js).
const ROOF_COLS = [];
for (let x = 14; x <= 17; x++) for (let z = 5; z <= 7; z++) ROOF_COLS.push([x, z]);

const chunkTrimesh = (world, cx, withRoof) => {
  const blocks = new Uint8Array(CHUNK_VOLUME);
  for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) for (let y = 0; y < GROUND; y++) blocks[voxelIndex(x, y, z)] = 1;
  if (withRoof) for (const [x, z] of ROOF_COLS) if (Math.floor(x / 16) === cx) blocks[voxelIndex(x & 15, ROOF, z)] = 1;
  const m = generateMesh(cx, 0, blocks, undefined);
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(cx * 16, 0, 0));
  return world.createCollider(RAPIER.ColliderDesc.trimesh(m.positions, m.indices), body);
};

let world, cells, floorAt, topAt;
beforeEach(() => {
  world = new RAPIER.World({ x: 0, y: -30, z: 0 });
  cells = createPlacedCellColliders(world, RAPIER, createEditSeq());
  const before = [0, 1].map((cx) => chunkTrimesh(world, cx, false));
  before.forEach((t, cx) => cells.landed(cx, 0, 0, t));
  world.step();
  cells.afterStep();
  floorAt = makeMobFloorProbe(RAPIER, world, () => cells.unindexed());
  topAt = makeMobGroundProbe(RAPIER, world, () => cells.unindexed(), () => undefined);
  // The roof is placed: its cuboids, indexed by the next step.
  let last = 0;
  for (const [x, z] of ROOF_COLS) last = cells.add(x, ROOF, z);
  world.step();
  cells.afterStep();
  // Both chunks re-mesh with the roof in them, in one commit: React removes both old trimeshes, makes both new ones, and the
  // meshes land.
  before.forEach((t) => world.removeCollider(t, true));
  [0, 1].map((cx) => chunkTrimesh(world, cx, true)).forEach((t, cx) => cells.landed(cx, 0, last, t));
});

const worldTop = (x, z) => {
  const hit = world.castRay(new RAPIER.Ray({ x: x + 0.1, y: 255, z: z + 0.1 }, { x: 0, y: -1, z: 0 }), 300, true);
  return hit ? 255 - hit.timeOfImpact : null;
};

describe('the mob probes in the window between a chunk re-mesh and the next world step', () => {
  it('the window is open: the world\'s own query has no ground beside the new roof', () => {
    expect([worldTop(10, 10), worldTop(20, 10)], 'SETUP: the world\'s query already sees both new trimeshes, so the case measures nothing').toContain(null);
  });

  it('under the new roof, the floor is the ground, not a wall', () => {
    for (const x of [14.4, 17.4]) {
      expect(floorAt(x, 6.4, GROUND), `the floor under the roof at x ${x} read as a wall (the roof cuboids alone)`).toBeCloseTo(GROUND, 3);
      expect(floorAt(x, 6.4, ROOF + 1), `standing on the roof at x ${x}, the floor is the roof`).toBeCloseTo(ROOF + 1, 3);
    }
  });

  it('the column top is the roof over it and the ground beside it', () => {
    for (const x of [14.4, 17.4]) expect(topAt(x, 6.4), `the top over the roof at x ${x}`).toBeCloseTo(ROOF + 1, 3);
    for (const [x, z] of [[10, 10], [20, 10], [13, 6], [18, 6]]) {
      expect(topAt(x, z), `the ground beside the roof at (${x}, ${z}) read as missing`).toBeCloseTo(GROUND, 3);
    }
  });

  it('after the step the probes answer the same, from the world\'s own query', () => {
    world.step();
    cells.afterStep();
    expect(cells.unindexed().length, 'SETUP: something is still listed after the step').toBe(0);
    expect([worldTop(10, 10), worldTop(20, 10)], 'SETUP: the world\'s query still has no ground after the step').toEqual([GROUND, GROUND]);
    for (const x of [14.4, 17.4]) {
      expect(floorAt(x, 6.4, GROUND)).toBeCloseTo(GROUND, 3);
      expect(topAt(x, 6.4)).toBeCloseTo(ROOF + 1, 3);
    }
    expect([topAt(10, 10), topAt(20, 10)]).toEqual([GROUND, GROUND]);
  });

  it('a trimesh removed again before the step (a second re-mesh) is skipped, and the probes do not throw', () => {
    const trimesh = cells.unindexed()[cells.unindexed().length - 1];
    expect(trimesh?.isValid(), 'SETUP: the new trimesh is not listed').toBe(true);
    world.removeCollider(trimesh, true);
    expect(() => [topAt(10, 10), topAt(20, 10)]).not.toThrow();
    expect(() => floorAt(14.4, 6.4, GROUND)).not.toThrow();
  });
});

describe('the column top and the player', () => {
  it('the player\'s own body is never the top, whatever its type, and anyone else\'s is', () => {
    world.step();
    cells.afterStep();
    // A kinematic capsule over (10, 10): EXCLUDE_DYNAMIC does not drop it, so only the probe's own exclusion can.
    const make = () => {
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(10.1, GROUND + 1, 10.1));
      world.createCollider(RAPIER.ColliderDesc.capsule(0.5, 0.4), body);
      return body;
    };
    const player = make();
    world.step();
    const top = makeMobGroundProbe(RAPIER, world, () => cells.unindexed(), () => player);
    expect(top(10, 10), 'the probe stopped on the player\'s own capsule').toBeCloseTo(GROUND, 3);
    const noPlayer = makeMobGroundProbe(RAPIER, world, () => cells.unindexed(), () => undefined);
    expect(noPlayer(10, 10), 'SETUP: the capsule is not over the column, so the case measures nothing').toBeGreaterThan(GROUND + 1);
  });
});
