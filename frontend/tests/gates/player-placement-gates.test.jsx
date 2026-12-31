// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import PRE_CUT from '../fixtures/pre-cut-save.json';

const h = vi.hoisted(() => ({ frame: null, camera: null, body: null, world: null }));
vi.mock('@react-three/fiber', () => ({
  useFrame: (cb) => { h.frame = cb; },
  useThree: (sel) => (sel ? sel({ camera: h.camera }) : { camera: h.camera }),
}));
vi.mock('@react-three/rapier', async () => {
  const R = await import('react');
  return {
    RigidBody: R.forwardRef(function RigidBody(_props, ref) {
      R.useImperativeHandle(ref, () => h.body);
      return null;
    }),
    CapsuleCollider: () => null,
    useRapier: () => ({ rapier: RAPIER, world: h.world }),
  };
});
vi.mock('../../src/render/playerRender', () => ({ StableMagicHands: () => null }));
vi.mock('../../src/render/ViewmodelLayer.jsx', () => ({ ViewmodelLayer: ({ children }) => <>{children}</> }));
vi.mock('../../src/render/BeastAvatar', () => ({ BeastAvatar: () => null }));
vi.mock('../../src/world/SquadAISystem.jsx', () => ({ SquadAISystem: () => null }));
vi.mock('../../src/world/ElementZoneSystem.jsx', () => ({ ElementZoneSystem: () => null }));

const { Player } = await import('../../src/player/Player.tsx');
const { useGameStore } = await import('../../src/store/useGameStore.jsx');
const { buildSaveData, savePosition } = await import('../../src/game/saveSchema.js');
const { BASE_CAPSULE, BEAST_FORMS } = await import('../../src/game/beasts.js');
const { spawnTargetY, SPAWN_FREEZE_Y, SPAWN_PROBE_MAX_SEC, SPAWN_FALLBACK_Y, RESUME_PROBE_MAX_SEC } = await import('../../src/game/spawnPlacement.js');
const { EYE_HEIGHT_M } = await import('../../src/combat/swingOrigin.js');
const { setIntent, setActive, resetInput } = await import('../../src/input/inputState.js');
const { generateMesh } = await import('../../src/world/mesher.js');
const { CHUNK_SIZE, CHUNK_VOLUME, voxelIndex } = await import('../../src/world/chunkLayout.js');
const { genCell, deepestSolid, eyeCell, solidAt, LAND_TOP, DEEP_SEABED, FIELD_CAVE, AIR } = await import('../_support/blockWorld.js');
const { createPlacedCellColliders, createEditSeq } = await import('../../src/world/placedCellColliders.js');
const { GameMethods } = await import('../../src/GameMethods');
const { LOAD_FIT_SPAN } = await import('../../src/game/formFit.js');

const TOL = 0.05 / 10; // the controller keeps a body 0.05 m clear of what it sees: a tenth of that into a cell is no rounding
const DT = 1 / 60; // @react-three/rapier's fixed step
const hz = 120; // half the frames take no world step: where a placement can go wrong

beforeAll(async () => {
  await RAPIER.init();
});

// The chunks: x -16 to 15, z -16 to 31, and the shore and deep ocean at x 16 to 31, z 0 to 15. Their
// voxels are what the capsule is read against.
const KEYS = [...[-1, 0].flatMap((cx) => [-1, 0, 1].map((cz) => `${cx}_${cz}`)), '1_0'];
const grid = new Map();
const meshes = new Map();
for (const key of KEYS) {
  const [cx, cz] = key.split('_').map(Number);
  const b = new Uint8Array(CHUNK_VOLUME);
  for (let lx = 0; lx < CHUNK_SIZE; lx++) for (let lz = 0; lz < CHUNK_SIZE; lz++)
    for (let y = 0; y < 40; y++) b[voxelIndex(lx, y, lz)] = genCell(cx * CHUNK_SIZE + lx, y, cz * CHUNK_SIZE + lz);
  grid.set(key, b);
  meshes.set(key, generateMesh(cx, cz, b, undefined));
}

let t = 0, acc = 0, steps = 0, cells = null;
const chunks = new Map();
function mountChunk(key, voxels) {
  const [cx, cz] = key.split('_').map(Number);
  if (chunks.has(key)) h.world.removeRigidBody(chunks.get(key).body);
  const body = h.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(cx * CHUNK_SIZE, 0, cz * CHUNK_SIZE));
  const m = voxels ? generateMesh(cx, cz, voxels, undefined) : meshes.get(key);
  const collider = h.world.createCollider(RAPIER.ColliderDesc.trimesh(m.positions, m.indices), body);
  chunks.set(key, { body, collider });
  cells.landed(cx, cz, 0, collider);
}
function unmountChunk(key) {
  const [cx, cz] = key.split('_').map(Number);
  h.world.removeRigidBody(chunks.get(key).body);
  chunks.delete(key);
  cells.dropChunk(cx, cz);
}
/** Terrain.jsx getMobGroundLevel: a ray straight down from y = 255 at (x + 0.1, z + 0.1), the player's body excluded. */
function groundProbe(x, z) {
  const hit = h.world.castRay(new RAPIER.Ray({ x: x + 0.1, y: 255, z: z + 0.1 }, { x: 0, y: -1, z: 0 }), 300, true, undefined, undefined, undefined, h.body);
  return hit ? 255 - hit.timeOfImpact : null;
}
/** One display frame at `hz`: @react-three/rapier's stepper (the 1/60 s accumulator), then the Player's frame. Returns
 *  the world steps it took. */
function frame(hz) {
  const before = steps;
  acc += 1 / hz;
  while (acc >= DT - 1e-9) { h.world.step(); cells.afterStep(); steps++; acc -= DT; }
  t += 1 / hz;
  h.frame({ camera: h.camera, clock: { getElapsedTime: () => t, elapsedTime: t } }, 1 / hz);
  return steps - before;
}
/** Frames until the stepper's accumulator is empty (the frame just took a step), then `phase` more: the two phases put
 *  what follows on frames of opposite step parity at 120 Hz. */
function align(hz, phase) {
  for (let i = 0; i < 4 && acc > 1e-9; i++) frame(hz);
  for (let i = 0; i < phase; i++) frame(hz);
}
/** What the capsule reaches into this frame: the deepest into any solid cell, and whether the eye is in one. */
function reading() {
  return { depth: deepestSolid(grid, h.body).depth, eyeIn: solidAt(grid, ...eyeCell(h.body)) };
}
const at = () => { const p = h.body.translation(); return { x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2) }; };

const initial = useGameStore.getInitialState();
beforeEach(() => {
  useGameStore.setState(initial, true);
  h.world = new RAPIER.World({ x: 0, y: -30, z: 0 });
  cells = createPlacedCellColliders(h.world, RAPIER, createEditSeq());
  GameMethods.placedCells = cells;
  chunks.clear();
  for (const key of KEYS) mountChunk(key);
  h.body = h.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 40, 0));
  h.world.createCollider(RAPIER.ColliderDesc.capsule(BASE_CAPSULE.halfHeight, BASE_CAPSULE.radius), h.body);
  h.camera = new THREE.PerspectiveCamera(75, 1, 0.1, 500);
  t = 0; acc = 0; steps = 0;
  useGameStore.setState({
    isAlive: true, getMobGroundLevel: groundProbe, addNotification: () => {}, terrainWorker: { postMessage: () => {} },
    worldBlocks: new Map(), chests: new Map(),
  });
});
afterEach(() => {
  cleanup();
  resetInput();
  vi.restoreAllMocks();
  delete GameMethods.placedCells;
  useGameStore.setState(initial, true);
});

/** Mount the Player and run it until it stands on the origin's ground. */
function standPlayer(hz) {
  render(<Player isWorldBuilt />);
  expect(h.frame, 'the Player registered no frame callback').toBeTypeOf('function');
  for (let i = 0; i < 40; i++) frame(hz);
  expect(h.body.translation().y, `SETUP: the Player did not stand the player on the origin's ground ${JSON.stringify(at())}`).toBeCloseTo(LAND_TOP + 0.95, 1);
}
/** A first fall out of the world, which stands the player back where they were: the next one, soon after, takes them home. */
function fellBefore(hz) {
  const p = { ...h.body.translation() };
  h.body.setTranslation({ x: p.x, y: -2, z: p.z }, true);
  for (let i = 0; i < 20; i++) frame(hz);
  expect(h.body.translation().y, 'SETUP: a first fall out of the world did not stand the player back').toBeCloseTo(p.y, 1);
}
/** The World Manager's Load: the store's loadWorldData with the save made at `position`, then the frames its world wipe
 *  takes (worldReloading, cleared as Terrain.jsx clears it once the wipe has committed). */
function load(position, hz, wipeFrames = 4) {
  useGameStore.getState().loadWorldData(buildSaveData(useGameStore.getState(), { position }));
  expect(useGameStore.getState().resumeSpawn, 'SETUP: the load set no resume spot').toEqual(position);
  for (let i = 0; i < wipeFrames; i++) frame(hz);
  useGameStore.setState({ worldReloading: false });
}
/** Play `n` frames from a placement: whether the frame after it took no world step, and the deepest reading. */
function playFrom(hz, placedOn, n) {
  let noStepAfter = null;
  const worst = { depth: 0, eyeIn: false, at: null };
  for (let i = 0; i < n; i++) {
    const took = frame(hz);
    if (i === 0) noStepAfter = took === 0;
    const r = reading();
    if (r.depth > worst.depth || (r.eyeIn && !worst.eyeIn)) Object.assign(worst, { depth: +Math.max(r.depth, worst.depth).toFixed(3), eyeIn: worst.eyeIn || r.eyeIn, at: at() });
  }
  return { placedOn, noStepAfter, worst, end: at() };
}

describe('the Player\'s loop places the body where its next sweep starts from', () => {
  it('a save from the old Save button at the tunnel\'s mouth, (-4, 32, -8), is fitted clear and stays clear on either frame phase', () => {
    standPlayer(hz);
    const saved = { x: -4, y: 32, z: -8 };
    const rows = [];
    for (const phase of [0, 1]) {
      align(hz, phase);
      load(saved, hz);
      let placedOn = null;
      for (let i = 0; i < 20 && placedOn === null; i++) {
        frame(hz);
        if (!useGameStore.getState().resumeSpawn) placedOn = i;
      }
      expect(placedOn, `SETUP: the load never released the player (phase ${phase}) ${JSON.stringify(at())}`).not.toBeNull();
      rows.push({ phase, ...playFrom(hz, placedOn, 30) });
    }
    expect(rows.map((r) => r.noStepAfter), `SETUP: neither phase released the player on a frame followed by one with no world step ${JSON.stringify(rows)}`).toContain(true);
    for (const r of rows) {
      expect(r.worst.depth, `the capsule reached into solid after the release (phase ${r.phase}) ${JSON.stringify(r)}`).toBeLessThanOrEqual(TOL);
      expect(r.worst.eyeIn, `the eye was in solid after the release (phase ${r.phase}) ${JSON.stringify(r)}`).toBe(false);
      expect(Math.hypot(r.end.x - saved.x, r.end.z - saved.z), `the player was not stood near the save (phase ${r.phase}) ${JSON.stringify(r)}`).toBeLessThan(0.75);
    }
  });

  // The old Save button wrote the camera, two thirds of a metre over the body's middle, rounded to whole metres: into a wall, a ceiling or the ground.
  it.each([
    ['the oldest save there is, metres into the ground here', PRE_CUT.player_data.position, LAND_TOP],
    ['beside a cliff, rounded into its face', { x: -8, y: 32, z: -5 }, LAND_TOP],
    ['in the two-high tunnel, rounded into its west wall and its ceiling', { x: -6, y: 32, z: -9 }, LAND_TOP],
    ['in the two-high tunnel, rounded into its east wall and its ceiling', { x: -4, y: 32, z: -9 }, LAND_TOP],
    ['under the overhang, rounded up into its slab', { x: -10, y: 32, z: 9 }, LAND_TOP],
    ['on the deep seabed', { x: 28.5, y: DEEP_SEABED + 0.95, z: 3.5 }, DEEP_SEABED],
    // An old build wrote the middle of the form the player wore. The comet's is lower than their own, and the hawk stands closer to a wall.
    ['as the comet, so with their own feet in the ground', { x: 4.5, y: LAND_TOP + BEAST_FORMS.fire.halfHeight + BEAST_FORMS.fire.radius + 0.05, z: 3.5 }, LAND_TOP],
    ['as the hawk, pressed to a cliff they do not fit so close to', { x: -8.3, y: LAND_TOP + BEAST_FORMS.lightning.halfHeight + BEAST_FORMS.lightning.radius + 0.05, z: -5 + BEAST_FORMS.lightning.radius + 0.05 }, LAND_TOP],
  ])('a save made %s stands the player clear, near where it was made and on that floor', (_where, saved, floor) => {
    standPlayer(hz);
    load(saved, hz);
    for (let i = 0; i < 20 && useGameStore.getState().resumeSpawn; i++) frame(hz);
    expect(useGameStore.getState().resumeSpawn, 'SETUP: the load never let the player go').toBeNull();
    const r = playFrom(hz, 0, 60);
    expect(r.worst.depth, JSON.stringify(r)).toBeLessThanOrEqual(TOL);
    expect(r.worst.eyeIn, JSON.stringify(r)).toBe(false);
    expect(Math.hypot(r.end.x - saved.x, r.end.z - saved.z), JSON.stringify(r)).toBeLessThan(0.75);
    expect(r.end.y, JSON.stringify(r)).toBeCloseTo(floor + 0.95, 1);
  });

  it('a fall through the world at terminal speed respawns the player on the origin\'s ground, not in it, on either frame phase', () => {
    standPlayer(hz);
    const rows = [];
    for (const phase of [0, 1]) {
      fellBefore(hz);
      align(hz, phase);
      const p = h.body.translation();
      h.body.setTranslation({ x: p.x, y: 200, z: p.z }, true);
      // The fall's speed: the frame's own move, read from the target each frame's move is added to (nextTranslation), not from
      // translation(), which at 120 Hz moves only on the frames that step, two frames' fall at a time.
      let fall = 0;
      for (let i = 0; i < 200; i++) {
        const y0 = h.body.nextTranslation().y;
        frame(hz);
        fall = Math.max(fall, (y0 - h.body.nextTranslation().y) * hz);
      }
      expect(fall, 'SETUP: the fall never reached terminal speed').toBeGreaterThan(45);
      expect(fall, 'SETUP: the fall read faster than terminal speed: the reading is not the speed').toBeLessThan(50.5);
      expect(h.body.translation().y, 'SETUP: the fall reached the ground').toBeGreaterThan(LAND_TOP + 20);
      // Through the world: the body under it, as a fall at that speed where no ground has streamed in leaves it.
      const q = h.body.translation();
      h.body.setTranslation({ x: q.x, y: -2, z: q.z }, true);
      let placedOn = null;
      for (let i = 0; i < 20 && placedOn === null; i++) {
        frame(hz);
        const b = h.body.translation();
        if (Math.abs(b.y - spawnTargetY(LAND_TOP)) < 1e-3 && b.x === 0 && b.z === 0) placedOn = i;
      }
      expect(placedOn, `SETUP: the void guard never respawned the player at the origin ${JSON.stringify(at())}`).not.toBeNull();
      rows.push({ phase, ...playFrom(hz, placedOn, 30) });
    }
    expect(rows.map((r) => r.noStepAfter), `SETUP: neither phase spawned the player on a frame followed by one with no world step ${JSON.stringify(rows)}`).toContain(true);
    for (const r of rows) {
      expect(r.worst.depth, `the respawn left the capsule in the origin's ground (phase ${r.phase}) ${JSON.stringify(r)}`).toBeLessThanOrEqual(TOL);
      expect(r.end.y, `the player does not stand on the origin's ground (phase ${r.phase}) ${JSON.stringify(r)}`).toBeCloseTo(LAND_TOP + 0.95, 1);
    }
  });

  it(`a load's hold waits while a chunk the fit reads across a border is not back, then stands the player on the saved column's top`, () => {
    standPlayer(hz);
    // A save in the ground 0.05 m from the border at z = 16, the chunk across it (-1_0) not streamed back yet.
    unmountChunk('-1_0');
    const saved = { x: -8.5, y: 21, z: 16.05 };
    load(saved, hz, 2);
    expect(groundProbe(saved.x, saved.z), 'SETUP: the saved column has not answered').toBeCloseTo(LAND_TOP, 3);
    for (let i = 0; i < 20; i++) {
      frame(hz);
      expect(useGameStore.getState().resumeSpawn, `the hold let the player go on frame ${i} with chunk -1_0 not back ${JSON.stringify(at())}`).toEqual(saved);
    }
    align(hz, 0);
    expect(useGameStore.getState().resumeSpawn, `the hold let the player go with chunk -1_0 not back ${JSON.stringify(at())}`).toEqual(saved);
    mountChunk('-1_0');
    let placedOn = null, stepsOnLanding = null;
    for (let i = 0; i < 5 && placedOn === null; i++) {
      const took = frame(hz);
      if (i === 0) stepsOnLanding = took;
      if (!useGameStore.getState().resumeSpawn) placedOn = i;
    }
    expect(placedOn, `the hold did not let the player go once chunk -1_0 was back ${JSON.stringify(at())}`).not.toBeNull();
    if (hz > 60) expect(stepsOnLanding, 'SETUP: the frame after chunk -1_0 came back took a world step').toBe(0);
    const r = playFrom(hz, placedOn, 30);
    expect(r.worst.depth, `the capsule reached into solid after the release ${JSON.stringify(r)}`).toBeLessThanOrEqual(TOL);
    expect(r.end.y, `the player does not stand on the saved column's top ${JSON.stringify(r)}`).toBeCloseTo(LAND_TOP + 0.95, 1);
  });

  it(`a load's hold waits for the chunk across a border the fit's wider search reads, 1.18 m off, then stands the player clear`, () => {
    standPlayer(hz);
    const stone = genCell(-9, LAND_TOP - 1, 17);
    const k1 = '-1_1', k0 = '-1_0';
    const was1 = grid.get(k1), was0 = grid.get(k0);
    const b1 = was1.slice(), b0 = was0.slice();
    // The eye-height blocks over the save and either side (x -10 to -8, z 17), and a wall two high across the border (z 15).
    for (const x of [-10, -9, -8]) b1[voxelIndex(x + CHUNK_SIZE, LAND_TOP + 1, 17 - CHUNK_SIZE)] = stone;
    for (const x of [-10, -9, -8]) for (const y of [LAND_TOP, LAND_TOP + 1]) b0[voxelIndex(x + CHUNK_SIZE, y, 15)] = stone;
    grid.set(k1, b1);
    grid.set(k0, b0);
    try {
      mountChunk(k1, b1);
      mountChunk(k0, b0);
      const saved = { x: -8.5, y: LAND_TOP + 0.95, z: 17.18 };
      expect([groundProbe(-8.5, 17.18), groundProbe(-8.5, 16.2), groundProbe(-8.5, 15.2)], 'SETUP: the block over the save, the land beside it and the wall across the border')
        .toEqual([LAND_TOP + 2, LAND_TOP, LAND_TOP + 2].map((v) => expect.closeTo(v, 3)));
      unmountChunk(k0);
      load(saved, hz, 2);
      for (let i = 0; i < 20; i++) {
        frame(hz);
        expect(useGameStore.getState().resumeSpawn, `the hold let the player go on frame ${i} with chunk -1_0, which the wider search reads, not back ${JSON.stringify({ at: at(), ...reading() })}`).toEqual(saved);
      }
      mountChunk(k0, b0);
      let placedOn = null;
      for (let i = 0; i < 5 && placedOn === null; i++) {
        frame(hz);
        if (!useGameStore.getState().resumeSpawn) placedOn = i;
      }
      expect(placedOn, `the hold did not let the player go once chunk -1_0 was back ${JSON.stringify(at())}`).not.toBeNull();
      const r = playFrom(hz, placedOn, 30);
      expect(r.worst.depth, `the capsule reached into solid after the release ${JSON.stringify(r)}`).toBeLessThanOrEqual(TOL);
      expect(r.worst.eyeIn, `the eye was in solid after the release ${JSON.stringify(r)}`).toBe(false);
      expect(r.end.y, `the player was not stood on the land beside the blocks ${JSON.stringify(r)}`).toBeCloseTo(LAND_TOP + 0.95, 1);
    } finally {
      grid.set(k1, was1);
      grid.set(k0, was0);
    }
  });

  it('a load on a roof waits for the roof, which comes seconds after the land; one saved in the air does not wait', () => {
    const hz = 60, roof = LAND_TOP + 9, saved = { x: -8.5, y: roof + 0.95, z: 17.01, stood: true };
    standPlayer(hz);
    expect(savePosition(useGameStore.getState()), 'SETUP: who stands on the land is not saved as standing').toMatchObject({ stood: true });
    load(saved, hz, 2);
    for (let i = 0; i < 3 * hz; i++) frame(hz);
    expect(at(), 'the player fell before the roof had come').toEqual({ x: saved.x, y: +saved.y.toFixed(2), z: saved.z });
    h.world.createCollider(RAPIER.ColliderDesc.cuboid(3, 0.25, 3).setTranslation(saved.x, roof - 0.25, saved.z));
    for (let i = 0; i < hz; i++) frame(hz);
    expect(useGameStore.getState().resumeSpawn, 'the hold did not let the player go once the roof was there').toBeNull();
    expect(at().y, 'the player does not stand on the roof they left from').toBeCloseTo(roof + 0.95, 1);

    load({ x: 4.5, y: LAND_TOP + 9, z: 8.5 }, hz, 2);
    for (let i = 0; i < 2 * hz; i++) frame(hz);
    expect(at().y, 'a player saved in a glide hung in the air').toBeCloseTo(LAND_TOP + 0.95, 1);
  });

  it('a load whose column never streams in is held the same time at 60, 90 and 120 Hz, longer than the origin spawn\'s wait, then gives up for the origin', () => {
    const held = {};
    for (const hz of [60, 90, 120]) {
      cleanup();
      standPlayer(hz);
      const saved = { x: 200.5, y: 40, z: 200.5 };
      load(saved, hz, 2);
      expect(groundProbe(saved.x, saved.z), 'SETUP: the saved column answers').toBeNull();
      let frames = 0;
      while (useGameStore.getState().resumeSpawn && frames < 60 * hz) { frame(hz); frames++; }
      expect(useGameStore.getState().resumeSpawn, `SETUP: the hold never gave up at ${hz} Hz`).toBeNull();
      held[hz] = +(frames / hz).toFixed(3);
      // The hold ends on the frame whose step reaches its bound, counted from the load's first frame (the two the wipe
      // holds count too): not a frame later, which the Player handing the decision no step made.
      expect(2 + frames, `the hold gave up on frame ${2 + frames} of the load at ${hz} Hz`).toBe(Math.round(RESUME_PROBE_MAX_SEC * hz));
      for (let i = 0; i < 2 * hz && !(h.body.translation().y < LAND_TOP + 2); i++) frame(hz);
      expect(at(), `the player was not sent to the origin spawn at ${hz} Hz once the hold gave up`).toMatchObject({ x: 0, z: 0 });
    }
    expect(Math.abs(held[60] - held[120]), `the hold's length depends on the frame rate ${JSON.stringify(held)}`).toBeLessThanOrEqual(2 / 60);
    expect(held[120], `the hold at 120 Hz is no longer than the origin spawn's wait (${SPAWN_PROBE_MAX_SEC} s) ${JSON.stringify(held)}`).toBeGreaterThan(SPAWN_PROBE_MAX_SEC);
  });
});

function digColumns(cols) {
  const undo = [];
  for (const key of new Set(cols.map(([x, z]) => `${Math.floor(x / CHUNK_SIZE)}_${Math.floor(z / CHUNK_SIZE)}`))) {
    const [cx, cz] = key.split('_').map(Number);
    const was = grid.get(key);
    const b = was.slice();
    for (const [x, z] of cols) {
      if (Math.floor(x / CHUNK_SIZE) !== cx || Math.floor(z / CHUNK_SIZE) !== cz) continue;
      for (let y = 0; y < 40; y++) b[voxelIndex(x - cx * CHUNK_SIZE, y, z - cz * CHUNK_SIZE)] = 0;
    }
    grid.set(key, b);
    undo.push(() => grid.set(key, was));
    mountChunk(key, b);
  }
  return () => undo.forEach((u) => u());
}

/** The columns of a square `n` wide from (x0, z0). */
const square = (x0, z0, n) => Array.from({ length: n * n }, (_, i) => [x0 + (i % n), z0 + Math.floor(i / n)]);

const SHAFTS = [
  { shaft: 'one column wide, the save in it', cols: [[-4, 3]], saved: { x: -3.5, y: 20, z: 3.5 }, beside: 1 },
  { shaft: 'two wide at a chunk corner (x 0, z 16), the save at its middle', cols: square(-1, 15, 2), saved: { x: 0, y: 20, z: 16 }, beside: Math.hypot(1.5, 0.5) },
  { shaft: 'one wide under a corner of the fit\'s square, the save on the ground beside it', cols: [[Math.floor(-3.5 - LOAD_FIT_SPAN), Math.floor(3.5 - LOAD_FIT_SPAN)]], saved: { x: -3.5, y: LAND_TOP + 0.95, z: 3.5 }, beside: 0 },
];
describe('a load whose saved column, or a column the fit reads, was dug out of the world stands the player on the nearest ground once its chunks answer', () => {
  for (const { shaft, cols, saved, beside } of SHAFTS) {
    it(`a shaft through the world ${shaft}: the load is let go within half a second, on the nearest ground`, () => {
      standPlayer(hz);
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const undo = digColumns(cols);
      try {
        for (const [x, z] of cols) expect(groundProbe(x, z), `SETUP: the dug column (${x}, ${z}) still answers`).toBeNull();
        const ring = [...new Set(cols.flatMap(([x, z]) => [[x - 1, z], [x + 1, z], [x, z - 1], [x, z + 1]].map(String)))]
          .map((k) => k.split(',').map(Number)).filter(([x, z]) => !cols.some(([a, b]) => a === x && b === z));
        for (const [x, z] of ring) {
          expect(groundProbe(x, z), `SETUP: the column (${x}, ${z}) beside the shaft does not answer the land`).toBeCloseTo(LAND_TOP, 3);
        }
        load(saved, hz, 2);
        let placedOn = null;
        for (let i = 0; i < 12 * hz && placedOn === null; i++) {
          frame(hz);
          if (!useGameStore.getState().resumeSpawn) placedOn = i;
        }
        const held = placedOn === null ? null : +((placedOn + 1) / hz).toFixed(3);
        const r = { held, ...playFrom(hz, placedOn, hz), voids: voidWarnings(warn), ring: ring.length };
        expect(placedOn, `SETUP: the hold never let the player go ${JSON.stringify(r)}`).not.toBeNull();
        expect(held, `the hold waited for a column with nothing in it ${JSON.stringify(r)}`).toBeLessThanOrEqual(0.5);
        expect(r.voids, `the player fell out of the world after the load ${JSON.stringify(r)}`).toBe(0);
        expect(Math.hypot(r.end.x - saved.x, r.end.z - saved.z), `the player was not stood on the nearest ground ${JSON.stringify(r)}`).toBeLessThan(beside + 0.5);
        expect(r.end.y, `the player does not stand on the land beside the shaft ${JSON.stringify(r)}`).toBeCloseTo(LAND_TOP + 0.95, 1);
        expect(r.worst.depth, `the capsule reached into solid after the release ${JSON.stringify(r)}`).toBeLessThanOrEqual(TOL);
        expect(r.worst.eyeIn, `the eye was in solid after the release ${JSON.stringify(r)}`).toBe(false);
      } finally {
        undo();
      }
    });
  }
});

/** Whether the void guard said it fired (player/place.ts warns once a reset). */
const voidWarnings = (warn) => warn.mock.calls.filter((c) => /fell out of the world/.test(String(c[0]))).length;
const HOLD = { x: 0, y: SPAWN_FREEZE_Y, z: 0 };
const HOLD_EYE = [0, SPAWN_FREEZE_Y + EYE_HEIGHT_M, 0];
/** Where the body, its collider and the camera are, to 4 places (+ 0: a -0 is not toEqual's 0). */
const r4 = (v) => +v.toFixed(4) + 0;
const spot = (p) => ({ x: r4(p.x), y: r4(p.y), z: r4(p.z) });
function placement() {
  return { body: spot(h.body.translation()), collider: spot(h.body.collider(0).translation()), eye: h.camera.position.toArray().map(r4) };
}

/** The player dug the spawn corner's four columns (x and z -1 and 0) out of the world: their chunks re-meshed, as a
 *  React commit re-mounts them. */
function digSpawnCorner() {
  for (const key of ['-1_-1', '0_-1', '-1_0', '0_0']) {
    const [cx, cz] = key.split('_').map(Number);
    const b = grid.get(key).slice();
    for (const [x, z] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) {
      if (Math.floor(x / CHUNK_SIZE) !== cx || Math.floor(z / CHUNK_SIZE) !== cz) continue;
      for (let y = 0; y < 40; y++) b[voxelIndex(x - cx * CHUNK_SIZE, y, z - cz * CHUNK_SIZE)] = 0;
    }
    mountChunk(key, b);
  }
}

describe('the respawn over a spawn corner dug out of the world stands on the nearest ground, and does not loop', () => {
  it(`with the corner's four columns dug through y 0, a minute idle resets the player at most once`, () => {
    standPlayer(hz);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    digSpawnCorner();
    for (const [x, z] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) {
      expect(groundProbe(x, z), `SETUP: the corner column (${x}, ${z}) still answers after the dig`).toBeNull();
    }
    for (let i = 0; i < 60 * hz; i++) frame(hz);
    const end = at();
    const r = { resets: voidWarnings(warn), end };
    expect(r.resets, `SETUP: the dig did not drop the player out of the world ${JSON.stringify(r)}`).toBeGreaterThan(0);
    expect(r.resets, `the respawn over the dug corner looped ${JSON.stringify(r)}`).toBeLessThanOrEqual(1);
    expect(end.y, `the player does not stand on the land after the minute ${JSON.stringify(r)}`).toBeCloseTo(LAND_TOP + 0.95, 1);
    expect(Math.hypot(end.x, end.z), `the player stands far from the spawn corner ${JSON.stringify(r)}`).toBeLessThan(3);
  });
});

/** Column (x, z) one cell higher than the land: the cell at LAND_TOP is ground in the voxels deepestSolid reads, and
 *  digSpawnCorner, which meshes from those voxels, builds it into the chunk's trimesh. Returns the undo for the voxels. */
function raiseColumn(x, z) {
  const cx = Math.floor(x / CHUNK_SIZE), cz = Math.floor(z / CHUNK_SIZE), key = `${cx}_${cz}`;
  const was = grid.get(key);
  const b = was.slice();
  b[voxelIndex(x - cx * CHUNK_SIZE, LAND_TOP, z - cz * CHUNK_SIZE)] = genCell(x, LAND_TOP - 1, z);
  grid.set(key, b);
  return () => grid.set(key, was);
}

describe('the respawn over the dug corner stands the body\'s own capsule clear of every column it reaches', () => {
  it(`in the bull form, beside a column a block higher, the respawn does not stand the capsule in it`, () => {
    const bull = BEAST_FORMS.ice;
    standPlayer(hz);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    act(() => { useGameStore.setState({ beastFormActive: true, activeBeastForm: 'ice' }); });
    for (let i = 0; i < 4; i++) frame(hz);
    expect(h.body.collider(0).radius(), 'SETUP: the bull form did not swap in').toBeCloseTo(bull.radius, 6);
    const undo = raiseColumn(-3, -1);
    try {
      digSpawnCorner();
      expect(groundProbe(-3, -1), 'SETUP: the raised column does not stand a block over the land').toBeCloseTo(LAND_TOP + 1, 4);
      let placed = null, worst = { depth: 0, cell: null };
      for (let i = 0; i < 12 * hz && !(placed && i > placed.frame + hz); i++) {
        frame(hz);
        if (!placed && voidWarnings(warn) > 0 && h.body.translation().y < SPAWN_FREEZE_Y - 1) {
          placed = { frame: i, at: at(), radius: +h.body.collider(0).radius().toFixed(2) };
        }
        if (placed) {
          const d = deepestSolid(grid, h.body);
          if (d.depth > worst.depth) worst = { depth: +d.depth.toFixed(3), cell: d.cell, at: at() };
        }
      }
      const r = { placed, worst, resets: voidWarnings(warn), end: at() };
      expect(placed, `SETUP: the respawn never stood the player down ${JSON.stringify(r)}`).not.toBeNull();
      expect(placed.radius, `SETUP: the bull form had ended when the wait ran out ${JSON.stringify(r)}`).toBe(bull.radius);
      expect(worst.depth, `the respawn stood the bull's capsule in a column it reaches ${JSON.stringify(r)}`).toBeLessThanOrEqual(TOL);
      expect(r.resets, `the respawn beside the dug corner looped ${JSON.stringify(r)}`).toBe(1);
    } finally {
      undo();
    }
  });
});

/** Chunks meshed again from the voxels in `grid`, as a React commit re-mounts them. */
function remesh(keys) {
  for (const key of keys) mountChunk(key, grid.get(key));
}

describe('a capsule reaching sideways into rock, its centre and lowest point clear, is out of it within a second', () => {
  for (const [where, x0] of [['inside one chunk', 5], ['across a chunk border', 0]]) {
    it(`${where}: the capsule 0.1 m into a column beside it is out within 1 s`, () => {
      standPlayer(hz);
      const z = 8, key = `${Math.floor(x0 / CHUNK_SIZE)}_0`;
      const was = grid.get(key);
      const b = was.slice();
      for (const y of [LAND_TOP, LAND_TOP + 1]) b[voxelIndex(x0 - Math.floor(x0 / CHUNK_SIZE) * CHUNK_SIZE, y, z)] = genCell(x0, LAND_TOP - 1, z);
      grid.set(key, b);
      try {
        remesh([key]);
        const start = { x: x0 - BASE_CAPSULE.radius + 0.1, y: LAND_TOP + 0.95, z: z + 0.5 };
        h.body.setTranslation(start, true);
        h.world.propagateModifiedBodyPositionsToColliders();
        const first = reading();
        const centreCell = [Math.floor(start.x), Math.floor(start.y), Math.floor(start.z)];
        const lowCell = [Math.floor(start.x), Math.floor(start.y - 0.9 + 0.02), Math.floor(start.z)];
        expect(first.depth, `SETUP: the capsule is not 0.1 m into the column ${JSON.stringify(first)}`).toBeCloseTo(0.1, 2);
        expect([solidAt(grid, ...centreCell), solidAt(grid, ...lowCell)], 'SETUP: the centre or the lowest point is in the rock').toEqual([false, false]);
        let outAt = null, worst = 0;
        for (let i = 0; i < hz; i++) {
          frame(hz);
          const d = reading().depth;
          if (outAt === null && d <= TOL) outAt = +((i + 1) / hz).toFixed(3);
          if (outAt !== null) worst = Math.max(worst, d);
        }
        const r = { outAt, worst: +worst.toFixed(3), end: at(), start };
        expect(outAt, `the capsule stayed in the column for the whole second ${JSON.stringify(r)}`).not.toBeNull();
        expect(r.worst, `the capsule went back into the column after it was out ${JSON.stringify(r)}`).toBeLessThanOrEqual(TOL);
        expect(Math.hypot(r.end.x - start.x, r.end.z - start.z), `the body was moved far from where it stood ${JSON.stringify(r)}`).toBeLessThan(0.5);
      } finally {
        grid.set(key, was);
      }
    });
  }
});

function solidOnLine(a, b, reach = 0) {
  const A = [a.x, a.y, a.z], B = [b.x, b.y, b.z], grow = [0, reach, 0];
  const lo = A.map((v, k) => Math.floor(Math.min(v, B[k]) - grow[k])), hi = A.map((v, k) => Math.floor(Math.max(v, B[k]) + grow[k]));
  const crossed = [];
  for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) {
    if (!solidAt(grid, x, y, z)) continue;
    let t0 = 0, t1 = 1;
    [x, y, z].forEach((c, k) => {
      const d = B[k] - A[k], c0 = c - grow[k], c1 = c + 1 + grow[k];
      if (d === 0) { if (A[k] < c0 || A[k] > c1) t1 = -1; return; }
      const u = (c0 - A[k]) / d, v = (c1 - A[k]) / d;
      t0 = Math.max(t0, Math.min(u, v));
      t1 = Math.min(t1, Math.max(u, v));
    });
    if (t0 <= t1 + 1e-9) crossed.push(`${x},${y},${z}`);
  }
  return crossed;
}

describe('a block in the eye\'s cell under a roof stands the player clear in the open beside it, never up through the roof', () => {
  it(`the body in the cave tunnel with a block in its eye's cell is stood clear in the tunnel within a second`, () => {
    standPlayer(hz);
    const x = -6, z = -10, key = '-1_-1';
    const was = grid.get(key);
    const b = was.slice();
    b[voxelIndex(x + CHUNK_SIZE, LAND_TOP + 1, z + CHUNK_SIZE)] = genCell(x, LAND_TOP - 1, z);
    grid.set(key, b);
    try {
      remesh([key]);
      const start = { x: x + 0.5, y: LAND_TOP + 0.95, z: z + 0.5 };
      h.body.setTranslation(start, true);
      h.world.propagateModifiedBodyPositionsToColliders();
      expect(solidAt(grid, ...eyeCell(h.body)), 'SETUP: the eye is not in the block').toBe(true);
      expect([solidAt(grid, x, LAND_TOP, z), solidAt(grid, x, LAND_TOP + 2, z), solidAt(grid, x + 1, LAND_TOP + 1, z)],
        'SETUP: the centre\'s cell is solid, the roof over the block is not, or the tunnel beside the block is not open').toEqual([false, true, false]);
      let outAt = null;
      for (let i = 0; i < hz && outAt === null; i++) {
        frame(hz);
        const r = reading();
        if (r.depth <= TOL && !r.eyeIn) outAt = +((i + 1) / hz).toFixed(3);
      }
      for (let i = 0; i < hz / 2; i++) frame(hz);
      const end = h.body.translation();
      const r = { outAt, start, end: at(), crossed: solidOnLine(start, end), ...reading() };
      expect(outAt, `the block in the eye's cell held the player for the whole second ${JSON.stringify(r)}`).not.toBeNull();
      expect(r.crossed, `the player was moved through solid rock ${JSON.stringify(r)}`).toEqual([]);
      expect(end.y + BASE_CAPSULE.halfHeight + BASE_CAPSULE.radius, `the player is not under the tunnel's roof ${JSON.stringify(r)}`).toBeLessThan(LAND_TOP + 2);
      expect([r.depth <= TOL, r.eyeIn], `the player went back into the block ${JSON.stringify(r)}`).toEqual([true, false]);
    } finally {
      grid.set(key, was);
    }
  });

});

const BOXES = [
  { box: 'a pillar on each side', holed: false, starts: [[0.7, 0.5], [0.65, 0.65]] },
  { box: 'the +x pillar holed at the floor', holed: true, starts: [[0.5, 0.5], [0.7, 0.5]] },
];
describe('a block in the eye\'s cell with a pillar on each side: the player is never moved through a pillar', () => {
  for (const { box, holed, starts } of BOXES) for (const [ox, oz] of starts) {
    it(`${box}, from (x + ${ox}, z + ${oz}): the player boxed in is stood on the column's top through the block, never through a pillar`, () => {
      standPlayer(hz);
      const x = -5, z = 8, key = '-1_0';
      const was = grid.get(key);
      const b = was.slice();
      const stone = genCell(x, LAND_TOP - 1, z);
      b[voxelIndex(x + CHUNK_SIZE, LAND_TOP + 1, z)] = stone;
      const pillars = [[x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]];
      for (const [px, pz] of pillars) for (let y = LAND_TOP; y < LAND_TOP + 3; y++) b[voxelIndex(px + CHUNK_SIZE, y, pz)] = stone;
      if (holed) b[voxelIndex(x + 1 + CHUNK_SIZE, LAND_TOP, z)] = AIR;
      grid.set(key, b);
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        remesh([key]);
        const start = { x: x + ox, y: LAND_TOP + 0.95, z: z + oz };
        h.body.setTranslation(start, true);
        h.world.propagateModifiedBodyPositionsToColliders();
        expect(solidAt(grid, ...eyeCell(h.body)), 'SETUP: the eye is not in the block').toBe(true);
        expect([solidAt(grid, x + 1, LAND_TOP, z), solidAt(grid, x + 1, LAND_TOP + 1, z)], 'SETUP: the +x pillar\'s foot is not as the case says').toEqual([!holed, true]);
        for (let i = 0; i < hz; i++) frame(hz);
        const end = h.body.translation();
        const said = warn.mock.calls.map((c) => String(c[0])).filter((m) => /in the rock/.test(m));
        const r = { start, end: at(), crossed: solidOnLine(start, end, BASE_CAPSULE.halfHeight + BASE_CAPSULE.radius), said, ...reading() };
        expect(said.length, `SETUP: the stuck-in-rock watch never moved the player ${JSON.stringify(r)}`).toBeGreaterThan(0);
        expect(r.crossed.filter((c) => pillars.some(([px, pz]) => c.startsWith(`${px},`) && c.endsWith(`,${pz}`))), `the player was moved through a pillar ${JSON.stringify(r)}`).toEqual([]);
        expect(r.crossed, `the player was moved through more than the block in the eye's cell ${JSON.stringify(r)}`).toEqual([`${x},${LAND_TOP + 1},${z}`]);
        expect(said[0], `the warning does not say the player went up through the rock ${JSON.stringify(r)}`).toMatch(/column's top, through the rock/);
        expect([r.depth <= TOL, r.eyeIn], `the player is in solid after the move ${JSON.stringify(r)}`).toEqual([true, false]);
      } finally {
        grid.set(key, was);
      }
    });
  }
});

describe('the void guard fires under the world, never in it, and it and the respawn go back to the spawn one way', () => {
  it('a player on the deepest seabed (world/oceanProfile.js DEEP_FLOOR) stands and walks there, and is not reset to the origin', () => {
    const hz = 60;
    standPlayer(hz);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    // Sunk through the deep ocean onto its seabed, as a player who walks off the shore's foot sinks: water has no collider.
    h.body.setTranslation({ x: 28.5, y: DEEP_SEABED + 4, z: 3.5 }, true);
    for (let i = 0; i < 60; i++) frame(hz);
    const stood = at();
    expect(Math.hypot(stood.x - 28.5, stood.z - 3.5), `the player on the deep seabed was moved off it ${JSON.stringify(stood)}`).toBeLessThan(0.1);
    expect(stood.y, `the player does not stand on the deep seabed ${JSON.stringify(stood)}`).toBeCloseTo(DEEP_SEABED + 0.95, 1);
    // A second's walk north along the seabed: the camera looks +z, and the walk takes the camera's heading.
    h.camera.rotation.set(0, Math.PI, 0);
    setActive(true);
    setIntent('moveF', true);
    let lowest = Infinity;
    for (let i = 0; i < 60; i++) { frame(hz); lowest = Math.min(lowest, h.body.translation().y); }
    setIntent('moveF', false);
    const walked = at();
    expect(walked.z - stood.z, `SETUP: the walk did not take the player along the seabed ${JSON.stringify(walked)}`).toBeGreaterThan(2);
    expect(Math.abs(walked.x - 28.5), `the walk left the seabed's column line ${JSON.stringify(walked)}`).toBeLessThan(0.1);
    expect(walked.y, `the player does not stand on the deep seabed after the walk ${JSON.stringify(walked)}`).toBeCloseTo(DEEP_SEABED + 0.95, 1);
    expect(lowest, 'the player sank under the deep seabed on the walk').toBeGreaterThan(DEEP_SEABED + 0.9);
    expect(voidWarnings(warn), 'the void guard fired on the deep seabed').toBe(0);
  });

  it('a player clipped into the ground over the cave under the field is stood on their column\'s top where they clipped, not left on the cave\'s ceiling', () => {
    const hz = 60;
    standPlayer(hz);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    // In the rock over the cave under the field, as a clip through the floor leaves the body: a chunk's trimesh is hollow,
    // and the body falls through the rock towards the back of the cave's ceiling at y 5.
    const clip = { x: -8.5, y: 15, z: 20.5 };
    expect(FIELD_CAVE.ceiling, 'SETUP: the field\'s cave ceiling is not between the void line and the clip').toBeLessThan(clip.y);
    h.body.setTranslation(clip, true);
    let lowest = Infinity;
    for (let i = 0; i < 90; i++) { frame(hz); lowest = Math.min(lowest, h.body.translation().y); }
    const end = at();
    const r = { clip, lowest: +lowest.toFixed(2), end, ...reading(), voids: voidWarnings(warn) };
    expect(Math.hypot(end.x - clip.x, end.z - clip.z), `the player was moved away from where they clipped ${JSON.stringify(r)}`).toBeLessThan(0.5);
    expect(end.y, `the player does not stand on their column's top ${JSON.stringify(r)}`).toBeCloseTo(LAND_TOP + 0.95, 1);
    expect(r.depth, `the capsule reaches into the ground ${JSON.stringify(r)}`).toBeLessThanOrEqual(TOL);
    expect(r.voids, `the void guard reset the player to the origin ${JSON.stringify(r)}`).toBe(0);
  });

  it('a player on the world\'s bottom face, inside its last cells, is reset by the void guard and stood on the origin\'s ground', () => {
    const hz = 60;
    standPlayer(hz);
    fellBefore(hz);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    // Under the cave's floor, in the cells at y 0 and 1: the centre is under the void line, the feet on the bottom face.
    h.body.setTranslation({ x: -8.5, y: 0.95, z: 20.5 }, true);
    let resetOn = null;
    for (let i = 0; i < 90 && resetOn === null; i++) {
      frame(hz);
      if (voidWarnings(warn)) resetOn = i;
    }
    expect(resetOn, `the player on the world's bottom face was never reset ${JSON.stringify(at())}`).not.toBeNull();
    for (let i = 0; i < 20; i++) frame(hz);
    const end = spot(h.body.translation());
    expect([end.x, end.z], `the reset did not stand the player at the origin ${JSON.stringify(end)}`).toEqual([0, 0]);
    expect(end.y, `the reset did not stand the player on the origin's ground ${JSON.stringify(end)}`).toBeCloseTo(LAND_TOP + 0.95, 1);
  });

  it('the void guard\'s reset puts the camera at the origin\'s hold and the collider with the body, on its own frame', () => {
    standPlayer(hz);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    fellBefore(hz);
    // Under the world at the far side of the field, the camera with the body as the follow-cam leaves it.
    h.body.setTranslation({ x: -8.5, y: -2, z: 20.5 }, true);
    h.camera.position.set(-8.5, -2 + EYE_HEIGHT_M, 20.5);
    frame(hz);
    const p = placement();
    expect(p.body, `SETUP: the void guard did not reset the body to the origin's hold ${JSON.stringify(p)}`).toEqual(HOLD);
    expect(p.eye, `the camera stayed at the fall site, where chunk streaming follows it ${JSON.stringify(p)}`).toEqual(HOLD_EYE);
    expect(p.collider, `the collider stayed at the fall site until the next world step ${JSON.stringify(p)}`).toEqual(HOLD);
  });

  it('whoever falls out of the world is stood back where they last stood, once there is ground again', () => {
    let streamed = true;
    useGameStore.setState({ getMobGroundLevel: (x, z) => (streamed ? groundProbe(x, z) : null) });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    standPlayer(hz);
    const there = { x: 9.5, y: LAND_TOP + 0.95, z: 9.5 };
    h.body.setTranslation(there, true);
    for (let i = 0; i < hz; i++) frame(hz);
    const stood = at();
    streamed = false;
    h.body.setTranslation({ x: 11, y: -2, z: 12 }, true);
    for (let i = 0; i < 30; i++) frame(hz);
    expect(Math.hypot(at().x - stood.x, at().y - stood.y, at().z - stood.z), 'held there till the ground answers').toBeLessThan(0.15);
    streamed = true;
    for (let i = 0; i < hz; i++) frame(hz);
    expect([Math.hypot(at().x - stood.x, at().z - stood.z) < 0.1, Math.abs(at().y - stood.y) < 0.1], JSON.stringify([at(), stood])).toEqual([true, true]);
  });

  it('after a void reset the spawn waits its whole bound for the origin\'s ground, however long the first spawn waited', () => {
    const hz = 60;
    let streamed = false;
    useGameStore.setState({ getMobGroundLevel: (x, z) => (streamed ? groundProbe(x, z) : null) });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    render(<Player isWorldBuilt />);
    // The first spawn waits all but two frames of its bound for the origin's chunks (a slow stream at boot).
    for (let i = 0; i < Math.round(SPAWN_PROBE_MAX_SEC * hz) - 2; i++) frame(hz);
    expect(spot(h.body.translation()), 'SETUP: the first spawn did not wait at the origin\'s hold').toEqual(HOLD);
    streamed = true;
    for (let i = 0; i < 10; i++) frame(hz);
    expect(at().y, 'SETUP: the first spawn did not stand the player on the origin\'s ground').toBeCloseTo(LAND_TOP + 0.95, 1);
    fellBefore(hz);
    // A fall through the world far away: the origin's chunks gone, as the streamer culls them behind a far camera.
    streamed = false;
    h.body.setTranslation({ x: -8.5, y: -2, z: 20.5 }, true);
    let held = 0;
    for (let i = 0; i < 100; i++) {
      frame(hz);
      if (Math.abs(h.body.translation().y - SPAWN_FREEZE_Y) < 1e-3) held++;
    }
    expect(held, `the reset held the player ${held} of 100 frames, then dropped them over no ground`).toBe(100);
    streamed = true;
    for (let i = 0; i < 10; i++) frame(hz);
    expect(at().y, 'the player was not stood on the origin\'s ground once it streamed in').toBeCloseTo(LAND_TOP + 0.95, 1);
  });

  it(`the respawn waits at the origin's hold until the corner's ground answers, 3.2 s on, and is not dropped blind`, () => {
    let streamedAt = 0;
    useGameStore.setState({ getMobGroundLevel: (x, z) => (t >= streamedAt ? groundProbe(x, z) : null) });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    standPlayer(hz);
    act(() => { useGameStore.setState({ isAlive: false }); });
    for (let i = 0; i < 10; i++) frame(hz);
    streamedAt = t + 3.2;
    act(() => { useGameStore.setState({ isAlive: true }); });
    let leftHoldAt = null;
    // every frame on which the probe still answers nothing (the frame clock passes streamedAt on the next one)
    while (t + 1 / hz < streamedAt - 1e-9) {
      frame(hz);
      if (leftHoldAt === null && Math.abs(h.body.translation().y - SPAWN_FREEZE_Y) > 1e-3) leftHoldAt = +(t - (streamedAt - 3.2)).toFixed(2);
    }
    expect(leftHoldAt, `the player left the origin's hold ${leftHoldAt} s after the respawn, before the corner's ground answered ${JSON.stringify(at())}`).toBeNull();
    for (let i = 0; i < 0.5 * hz; i++) frame(hz);
    expect(at().y, 'the player was not stood on the origin\'s ground once it answered').toBeCloseTo(LAND_TOP + 0.95, 1);
    expect(deepestSolid(grid, h.body).depth, 'the respawn left the capsule in the origin\'s ground').toBeLessThanOrEqual(TOL);
  });

  it('the respawn after a death leaves the body, its collider and the camera where the void guard\'s reset does', () => {
    standPlayer(hz);
    // Across the field from the origin, so the respawn has somewhere to move the camera from.
    h.body.setTranslation({ x: -8.5, y: LAND_TOP + 0.95, z: 20.5 }, true);
    for (let i = 0; i < 10; i++) frame(hz);
    act(() => { useGameStore.setState({ isAlive: false }); });
    for (let i = 0; i < 10; i++) frame(hz);
    act(() => { useGameStore.setState({ isAlive: true }); });
    const p = placement();
    expect(p.body, `SETUP: the respawn did not put the body at the origin's hold ${JSON.stringify(p)}`).toEqual(HOLD);
    expect(p.eye, `the respawn left the camera off the origin's hold ${JSON.stringify(p)}`).toEqual(HOLD_EYE);
    expect(p.collider, `the respawn left the collider where the player died ${JSON.stringify(p)}`).toEqual(HOLD);
    for (let i = 0; i < 40; i++) frame(hz);
    expect(at().y, 'the respawn did not stand the player on the origin\'s ground').toBeCloseTo(LAND_TOP + 0.95, 1);
  });
});

describe('the respawn after a death rises at the lit light nearest the fall', () => {
  const LANTERN = Object.freeze({ x: 3, y: LAND_TOP, z: 22 });
  /** Lay the body at `death`, die, respawn, and play until it stands; where it stood. */
  function dieAndRise(hz, death) {
    standPlayer(hz);
    act(() => { useGameStore.setState({ hearthLit: true, hearthFlame: 1, lanterns: [LANTERN] }); });
    h.body.setTranslation({ x: death.x, y: LAND_TOP + 0.95, z: death.z }, true);
    act(() => { useGameStore.setState({ isAlive: false }); });
    for (let i = 0; i < 10; i++) frame(hz);
    act(() => { useGameStore.setState({ isAlive: true }); });
    const rows = [];
    for (let i = 0; i < 2 * hz; i++) { frame(hz); rows.push(reading()); }
    return { end: at(), deepest: Math.max(...rows.slice(-hz).map((r) => r.depth)) };
  }
  it(`a death 7.5 m from a lantern and 12.7 m from the Hearth rises beside the lantern, on the land`, () => {
    const r = dieAndRise(hz, { x: 3.5, z: 15 });
    const fromLantern = Math.hypot(r.end.x - (LANTERN.x + 0.5), r.end.z - (LANTERN.z + 0.5));
    expect(fromLantern, `the respawn did not rise beside the lantern ${JSON.stringify(r)}`).toBeLessThan(1.5);
    expect(fromLantern, `the respawn stood on the lantern's own column ${JSON.stringify(r)}`).toBeGreaterThan(0.5);
    expect(r.end.y, `the respawn beside the lantern does not stand on the land ${JSON.stringify(r)}`).toBeCloseTo(LAND_TOP + 0.95, 1);
    expect(r.deepest, `the capsule reached into solid after the respawn ${JSON.stringify(r)}`).toBeLessThanOrEqual(TOL);
  });
  for (const [light, lit] of [['a lantern', { lanterns: [LANTERN] }], ['a lit shrine', { litShrines: ['-1_0'] }]]) {
    it(`${light} under rock that hangs in the sky: the rise is on the land beside it, not on the rock`, () => {
      standPlayer(60);
      act(() => { useGameStore.setState({ hearthLit: false, ...lit, getMobGroundLevel: () => 98, getMobFloor: (x, z, feet) => (feet < 90 ? LAND_TOP : 98) }); });
      act(() => { useGameStore.setState({ isAlive: false }); });
      for (let i = 0; i < 10; i++) frame(60);
      act(() => { useGameStore.setState({ isAlive: true }); });
      let stood = SPAWN_FREEZE_Y;
      for (let i = 0; i < 60 && stood === SPAWN_FREEZE_Y; i++) { frame(60); stood = at().y; }
      expect(stood).toBeLessThan(LAND_TOP + 2);
    });
  }
  it('a death nearer the Hearth, the lantern standing, rises at the origin corner', () => {
    const r = dieAndRise(60, { x: 2, z: 6 });
    expect(Math.hypot(r.end.x, r.end.z), `the respawn left the origin ${JSON.stringify(r)}`).toBeLessThan(0.75);
    expect(r.end.y).toBeCloseTo(LAND_TOP + 0.95, 1);
  });
});
