// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach, afterAll } from 'vitest';
import React from 'react';
import { render, cleanup } from '@testing-library/react';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

/**
 * SWIMMING IN THE SEA AND IN A RIVER (src/player/Player.tsx, game/swim.js, world/openWater.ts): the Player's own loop over real
 * Rapier on the coast and the river the real terrain worker makes, where they lie on the default seed.
 */

const h = vi.hoisted(() => ({ frame: null, camera: null, body: null, world: null, hook: false }));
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
vi.mock('../../src/travel/powers.js', () => ({ hasPower: (name) => name === 'glider' || h.hook }));

const { Player } = await import('../../src/player/Player.tsx');
const { useGameStore } = await import('../../src/store/useGameStore.jsx');
const { placeBody } = await import('../../src/game/kinematicMove.js');
const { setIntent, setActive, resetInput } = await import('../../src/input/inputState.js');
const { tickWorldClock } = await import('../../src/game/worldClock.js');
const { PANEL_FLAGS } = await import('../../src/ui/panelState.js');
const { GameMethods } = await import('../../src/GameMethods.js');
const { travelPose } = await import('../../src/travel/travel.js');
const { SEA_LEVEL } = await import('../../src/world/oceanProfile.js');
const { FLOAT_DEPTH } = await import('../../src/game/swim.js');
const { sea, seaFaceAt } = await import('../../src/world/seaFace.ts');
const { freezeSea, stepIce, resetIce, ICE_TOP } = await import('../../src/arms/iceWalk.ts');
const { mount, dismount } = await import('../../src/pets/ride.ts');
const { surfaceBlockUnderfoot } = await import('../../src/world/climate.js');
const { chunkOf, CHUNK_SIZE } = await import('../../src/world/chunkLayout.js');
const { playerFight } = await import('../../src/fight/playerFight.ts');
const { fightLook } = await import('../../src/fight/fightView.ts');
const { loadTerrainWorker, workerVerbIo } = await import('../_support/terrainWorker.js');

const STEP = 1 / 60;
const SEA = { x: -165, z: 0 }; // 14 m deep, the shore and home toward +x
const SHALLOWS = { x: -136, z: 0 }; // 3 m deep, on the shelf before the beach
const RIVER = { x: 84, z: 856 };

let meshes = [];
beforeAll(async () => {
  await RAPIER.init();
  await loadTerrainWorker();
  const io = workerVerbIo({ onBroken: () => {} });
  io.post({ type: 'init', payload: { seed: 12345, ground: 'smooth' } });
  const ask = (at, r) => {
    for (let cx = chunkOf(at.x) - r; cx <= chunkOf(at.x) + r; cx++) for (let cz = chunkOf(at.z) - r; cz <= chunkOf(at.z) + r; cz++) io.post({ type: 'generate', payload: { cx, cz } });
  };
  ask(SEA, 2); ask({ x: -112, z: 0 }, 1); ask(RIVER, 1);
  meshes = io.received.filter((m) => m.type === 'chunk_mesh' && m.payload.indices.length).map((m) => m.payload);
}, 60000);
afterAll(() => { meshes = []; });

let t = 0;
function frame() {
  h.world.step();
  t += STEP;
  tickWorldClock(t * 1000);
  if (waving) sea.time = t;
  h.frame({ camera: h.camera, clock: { elapsedTime: t } }, STEP);
}
let waving = false;
const run = (sec) => { for (let i = 0; i < Math.round(sec * 60); i++) frame(); };
const at = () => ({ ...h.body.translation() });
const feet = () => at().y - 0.9;
/** Metres of the drawn water over the feet. */
const depth = () => { const p = at(); return seaFaceAt(p.x, p.z) - feet(); };

const initial = useGameStore.getInitialState();
beforeEach(() => {
  useGameStore.setState(initial, true);
  h.world = new RAPIER.World({ x: 0, y: -30, z: 0 });
  for (const { cx, cz, positions, indices } of meshes) {
    const rb = h.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(cx * CHUNK_SIZE, 0, cz * CHUNK_SIZE));
    h.world.createCollider(RAPIER.ColliderDesc.trimesh(positions, indices), rb);
  }
  h.body = h.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(SEA.x, 60, SEA.z));
  h.world.createCollider(RAPIER.ColliderDesc.capsule(0.5, 0.4), h.body);
  h.camera = new THREE.PerspectiveCamera(75, 1, 0.1, 500);
  t = 0; waving = false; sea.time = 4;
  vi.spyOn(performance, 'now').mockImplementation(() => t * 1000);
  GameMethods.castWorldRay = (o, d, len) => {
    const hit = h.world.castRay(new RAPIER.Ray(o, d), len, true, undefined, undefined, undefined, h.body);
    return hit ? { toi: hit.timeOfImpact } : null;
  };
  GameMethods.placedCells = { answered: () => true, unindexed: () => [] };
  resetInput();
  useGameStore.setState({
    ...Object.fromEntries(PANEL_FLAGS.map((f) => [f, false])), endingPending: false, graphicsLost: false,
    isAlive: true, gameStarted: true, atTitle: false, addNotification: () => {}, resumeSpawn: { x: SEA.x, y: 40, z: SEA.z },
    getMobGroundLevel: (x, z) => 255 - (h.world.castRay(new RAPIER.Ray({ x: x + 0.1, y: 255, z: z + 0.1 }, { x: 0, y: -1, z: 0 }), 300, true, undefined, undefined, undefined, h.body)?.timeOfImpact ?? NaN),
    terrainWorker: { postMessage: () => {} }, worldBlocks: new Map(), chests: new Map(),
  });
});
afterEach(() => {
  delete GameMethods.castWorldRay;
  delete GameMethods.placedCells;
  cleanup();
  resetInput();
  vi.restoreAllMocks();
  useGameStore.setState(initial, true);
});

/** Mount the Player and drop it in the water at `p`, looking along the flat bearing `yaw` and `down` radians below level. */
function dropIn(p, { yaw = -Math.PI / 2, down = 0 } = {}) {
  expect(surfaceBlockUnderfoot(p.x, p.z).isWater, 'SETUP: no water there').toBe(true);
  render(<Player isWorldBuilt />);
  setActive(true);
  run(0.5);
  placeBody(h.world, h.body, { x: p.x, y: SEA_LEVEL + 3, z: p.z });
  look(yaw, down);
  run(3);
}
const look = (yaw, down = 0) => h.camera.rotation.set(-down, yaw, 0, 'YXZ');
const SHOREWARD = -Math.PI / 2, SEAWARD = Math.PI / 2;

describe.each([['the sea', SEA], ['a river', RIVER]])('in %s', (_where, p) => {
  it('the body floats where it fell in, head and shoulders out', () => {
    dropIn(p);
    expect(depth()).toBeCloseTo(FLOAT_DEPTH, 1);
    expect(useGameStore.getState().submerged).toBe(false);
  });
});

it('swimming is slower than running, and carries the player to the beach and out on it', () => {
  dropIn(SHALLOWS);
  setIntent('moveF', true);
  run(0.4);
  const from = at();
  run(0.3);
  const speed = Math.hypot(at().x - from.x, at().z - from.z) / 0.3;
  expect(speed).toBeGreaterThan(4);
  expect(speed).toBeLessThan(10);
  let i = 0;
  while (i++ < 10 * 60 && at().x < -108) frame();
  setIntent('moveF', false);
  run(1);
  expect(feet(), `after ${(i / 60).toFixed(1)} s, at ${JSON.stringify(at())}`).toBeGreaterThan(SEA_LEVEL + 0.8);
});

it('a bank steeper than a walker climbs still lets a swimmer out, forward alone', () => {
  // 55 degrees, from the bed to 11 m over the water.
  const lean = (55 / 180) * Math.PI, half = 16;
  const rb = h.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  h.world.createCollider(RAPIER.ColliderDesc.cuboid(half, 1, 12)
    .setTranslation(SEA.x + 12, SEA_LEVEL + 11 - half * Math.sin(lean) - Math.cos(lean), SEA.z).setRotation({ x: 0, y: 0, z: Math.sin(lean / 2), w: Math.cos(lean / 2) }), rb);
  h.world.createCollider(RAPIER.ColliderDesc.cuboid(6, 1, 12).setTranslation(SEA.x + 12 + half * Math.cos(lean) + 5, SEA_LEVEL + 10, SEA.z), rb);
  dropIn(SEA);
  setIntent('moveF', true);
  let i = 0;
  while (i++ < 8 * 60 && feet() < SEA_LEVEL + 10.8) frame();
  setIntent('moveF', false);
  run(1);
  expect(feet(), `after ${(i / 60).toFixed(1)} s, at ${JSON.stringify(at())}`).toBeGreaterThan(SEA_LEVEL + 10.5);
});

it('a hook thrown at a low bank from the water sets the swimmer down on top of it', () => {
  const top = 1.5, rb = h.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  h.world.createCollider(RAPIER.ColliderDesc.cuboid(6, 15, 12).setTranslation(SEA.x + 15, SEA_LEVEL + top - 15, SEA.z), rb);
  h.hook = true;
  try {
    dropIn(SEA);
    setIntent('hook', true); run(0.1); setIntent('hook', false);
    run(2);
  } finally { h.hook = false; }
  expect(feet() - SEA_LEVEL, `at ${JSON.stringify(at())}`).toBeCloseTo(top, 0);
});

it('forward with the eyes down is a dive, and letting go brings the player back up to the air', () => {
  dropIn(SEA, { yaw: SEAWARD });
  look(SEAWARD, 1.1);
  setIntent('moveF', true);
  run(2.5);
  expect(feet(), 'metres of water over the feet').toBeLessThan(SEA_LEVEL - 6);
  expect(useGameStore.getState().submerged, 'under the water, and the game does not know').toBe(true);
  const deep = feet();
  look(SEAWARD, 0.17);
  run(0.6);
  expect(Math.abs(feet() - deep), 'level enough, it swims along down there').toBeLessThan(1);
  setIntent('moveF', false);
  run(8);
  expect(depth()).toBeCloseTo(FLOAT_DEPTH, 1);
  expect(useGameStore.getState().submerged).toBe(false);
});

it('a swimmer rides the waves the sea draws', () => {
  waving = true;
  dropIn(SEA);
  let worst = 0, lo = Infinity, hi = -Infinity;
  for (let i = 0; i < 20 * 60; i++) {
    frame();
    const face = depth() + feet();
    worst = Math.max(worst, Math.abs(depth() - FLOAT_DEPTH));
    lo = Math.min(lo, face); hi = Math.max(hi, face);
  }
  expect(hi - lo, 'SETUP: no waves').toBeGreaterThan(0.2);
  expect(worst).toBeLessThan(0.25);
});

it('a sealed room on the bed stays dry', () => {
  const p = SEA;
  const bed = surfaceBlockUnderfoot(p.x, p.z).surfaceY + 1;
  const rb = h.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  h.world.createCollider(RAPIER.ColliderDesc.cuboid(4, 0.5, 4).setTranslation(p.x, bed + 6, p.z), rb);
  dropIn(p);
  placeBody(h.world, h.body, { x: p.x, y: bed + 3.5, z: p.z });
  run(2);
  expect(feet() - bed, 'it stands on the bed').toBeLessThan(1.6);
  expect(useGameStore.getState().submerged).toBe(false);
});

it('the sea is as wet under the ship as beside her', () => {
  dropIn(SEA, { yaw: SEAWARD });
  const keel = SEA.x - 14;
  const hull = h.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(keel, SEA_LEVEL, SEA.z));
  h.world.createCollider(RAPIER.ColliderDesc.cuboid(4.6, 1.2, 2.35), hull);
  look(SEAWARD, 0.9);
  setIntent('moveF', true);
  run(1.2);
  look(SEAWARD, 0.2);
  let under = 0;
  for (let i = 0; i < 180; i++) {
    frame();
    if (Math.abs(at().x - keel) > 4) continue;
    under++;
    expect(useGameStore.getState().submerged, `dry at ${JSON.stringify(at())}`).toBe(true);
  }
  expect(under, 'SETUP: the diver never went under her').toBeGreaterThan(20);
});

it('a rider who looks down is not taken under', () => {
  dropIn(SEA, { yaw: SEAWARD });
  mount('mother', SEAWARD);
  look(SEAWARD, 0.7);
  setIntent('moveF', true);
  run(2);
  dismount();
  expect(depth()).toBeLessThan(FLOAT_DEPTH + 0.4);
});

it("a storm's waves wash over a pier and lift nobody off it", () => {
  waving = true;
  sea.storm = 1;
  const pier = h.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  h.world.createCollider(RAPIER.ColliderDesc.cuboid(5, 1, 5).setTranslation(SEA.x, SEA_LEVEL - 1, SEA.z), pier);
  dropIn(SEA);
  let wave = 0, high = 0;
  for (let i = 0; i < 40 * 60; i++) { frame(); wave = Math.max(wave, depth()); high = Math.max(high, feet() - SEA_LEVEL); }
  sea.storm = 0;
  expect(wave, 'SETUP: no wave would float a swimmer').toBeGreaterThan(1);
  expect(high).toBeLessThan(0.1);
});

it('a sea frozen round a swimmer leaves them room, and they climb out onto the ice', () => {
  const physics = { world: h.world, rapier: RAPIER };
  dropIn(SEA);
  freezeSea(SEA.x, SEA.z, 8);
  const icy = (sec) => { for (let i = 0; i < sec * 60; i++) { frame(); stepIce(physics, { ...at(), y: feet() }, false); } };
  icy(0.5);
  setIntent('moveF', true);
  icy(1.5);
  setIntent('jump', true);
  icy(0.3);
  setIntent('moveF', false);
  icy(0.5);
  const over = feet() - ICE_TOP;
  resetIce(physics);
  expect(over, `at ${JSON.stringify(at())}`).toBeCloseTo(0.05, 1);
});

it('a save made on the sea bed rises to the air, and only the drawn view says it is under water', () => {
  const bed = surfaceBlockUnderfoot(SEA.x, SEA.z).surfaceY + 1;
  useGameStore.setState({ resumeSpawn: { x: SEA.x, y: bed + 0.95, z: SEA.z } });
  render(<Player isWorldBuilt />);
  setActive(true);
  run(1);
  const wet = () => useGameStore.getState().submerged;
  expect(wet()).toBe(true);
  useGameStore.setState({ missionShot: { id: 'x', at: t * 1000, cuts: [{ ms: 500, from: { x: 0, y: 60, z: 0 }, look: { x: 1, y: 60, z: 0 } }] } });
  frame();
  expect(wet(), 'a film over the land is drawn as from under the sea').toBe(false);
  useGameStore.setState({ missionShot: null });
  frame();
  expect(wet()).toBe(true);
  useGameStore.setState({ resumeSpawn: { x: SHALLOWS.x + 4000, y: 60, z: 0 } }); // a load whose ground has not come yet
  frame();
  expect(wet(), 'the wait for a loaded world is spent under water').toBe(false);
  useGameStore.setState({ resumeSpawn: { x: SEA.x, y: bed + 0.95, z: SEA.z } });
  run(9);
  expect(depth()).toBeCloseTo(FLOAT_DEPTH, 1);
  expect(wet()).toBe(false);
});

it('two quick presses at the water hop, and do not throw the kite open an arm over it', () => {
  dropIn(SEA);
  let flew = false;
  for (let i = 0; i < 90; i++) {
    const down = i < 3 || (i > 8 && i < 12);
    if (i === 0 || i === 9) { setIntent('jump', true); }
    setIntent('kite', down);
    frame();
    flew ||= !!travelPose.mode;
  }
  expect(flew).toBe(false);
});

it('from behind the hero, the sea looks and sounds as from where the picture is taken, over it or under it', () => {
  playerFight.kit = { style: 'sword', moves: {} };
  try {
    dropIn(SEA);
    const wrong = [];
    let under = 0, over = 0;
    const see = (sec) => {
      for (let i = 0; i < sec * 60; i++) {
        frame();
        const { x, y, z } = h.camera.position, wet = y < seaFaceAt(x, z);
        if (wet) under++; else over++;
        if (useGameStore.getState().submerged !== wet) wrong.push([i, y.toFixed(2), wet]);
      }
    };
    look(SEAWARD, -0.9); see(1); // up, at the sky
    expect([fightLook.out, under], 'the lens went under behind a swimmer').toEqual([1, 0]);
    setIntent('moveF', true); look(SEAWARD, 0.7); see(3); // down, and under
    setIntent('moveF', false); see(4);
    expect([under > 60, over > 60], 'SETUP: no dive').toEqual([true, true]);
    expect(wrong).toEqual([]);
  } finally { playerFight.afoot(false); playerFight.kit = null; }
});
