// @vitest-environment jsdom
import { beforeAll, it, vi, expect } from 'vitest';
import React from 'react';
import { render, act } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

/**
 * NOBODY IS HELD WHERE THERE IS NO ROCK. The real Player on the real land walks and jumps about the landmarks nearest home and in and out of the
 * village's houses, all of it solid as the game makes it, and is never taken out of rock they are not in (game/stuckInRock.ts). A landmark's stone
 * was once read unturned there, and the room under a cottage's roof as rock: the hero was put back where they stood three times a second, and two
 * robots in thirty never got away from a shrine again. Nor is anyone jammed between a roof and a floor (game/kinematicMove.ts letThrough).
 */
const h = vi.hoisted(() => ({ frame: null, camera: null, body: null, world: null, wall: 100 }));
vi.mock('@react-three/fiber', () => ({ useFrame: (cb) => { h.frame = cb; }, useThree: (sel) => (sel ? sel({ camera: h.camera }) : { camera: h.camera }) }));
vi.mock('@react-three/rapier', async () => {
  const R = await import('react');
  return {
    RigidBody: R.forwardRef(function RigidBody(_props, ref) { R.useImperativeHandle(ref, () => h.body); return null; }),
    CapsuleCollider: () => null, useRapier: () => ({ rapier: RAPIER, world: h.world }),
  };
});
vi.mock('../../src/render/playerRender', () => ({ StableMagicHands: () => null }));
vi.mock('../../src/render/ViewmodelLayer.jsx', () => ({ ViewmodelLayer: ({ children }) => <>{children}</> }));
vi.mock('../../src/render/BeastAvatar', () => ({ BeastAvatar: () => null }));
vi.mock('../../src/world/SquadAISystem.jsx', () => ({ SquadAISystem: () => null }));
vi.mock('../../src/world/ElementZoneSystem.jsx', () => ({ ElementZoneSystem: () => null }));

const { Player } = await import('../../src/player/Player.tsx');
const { useGameStore } = await import('../../src/store/useGameStore.jsx');
const { setActive, setIntent } = await import('../../src/input/inputState');
const { tickWorldClock } = await import('../../src/game/worldClock.js');
const { placeBody } = await import('../../src/game/kinematicMove.js');
const { deeds } = await import('../../src/game/playerDeeds.ts');
const { PANEL_FLAGS } = await import('../../src/ui/panelState.js');
const { GameMethods } = await import('../../src/GameMethods.js');
const { loadTerrainWorker, workerVerbIo } = await import('../_support/terrainWorker.js');
const { raycastFloor, raycastTop } = await import('../_support/rapierGroundProbes.js');
const { chunkOf, CHUNK_SIZE } = await import('../../src/world/chunkLayout.js');
const { landmarksInSight } = await import('../../src/world/landmarkField.ts');
const { LANDMARK_DESIGNS } = await import('../../src/world/landmarkDesigns.ts');
const { modelCollider } = await import('../../src/world/structureColliders.ts');
const { loadPlace, placeLoader } = await import('../../src/render/placeModels.js');
const { loadVillageModels, PAD_TOP } = await import('../../src/render/HubModels.tsx');
const { villageRoofs, villageSolids } = await import('../../src/render/villageGeometry.ts');
const { HUB_BUILDINGS, standsAt } = await import('../../src/world/hubLayout.ts');
const { surfaceBlockAt } = await import('../../src/world/climate.ts');

const model = (file) => loadPlace(file, () => {
  const b = readFileSync(resolve(process.cwd(), file)), own = new ArrayBuffer(b.length); // jsdom's own kind of buffer
  new Uint8Array(own).set(b);
  return placeLoader().parseAsync(own, '');
});

let io, top, seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const step = () => {
  h.wall += 1 / 60;
  tickWorldClock(h.wall * 1000);
  const t = h.body.translation();
  useGameStore.setState({ playerPosition: { x: t.x, y: t.y + 0.67, z: t.z } });
  h.frame({ camera: h.camera, clock: { getElapsedTime: () => h.wall, elapsedTime: h.wall } }, 1 / 60);
  h.world.step();
};
const stand = (at) => { useGameStore.setState({ resumeSpawn: at }); placeBody(h.world, h.body, at); };

beforeAll(async () => {
  await RAPIER.init();
  await loadTerrainWorker();
  io = workerVerbIo({ onBroken: () => {} });
  io.post({ type: 'init', payload: { seed: 12345, ground: 'smooth' } });
  h.world = new RAPIER.World({ x: 0, y: -30, z: 0 });
  h.body = h.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 200, 0));
  h.world.createCollider(RAPIER.ColliderDesc.capsule(0.5, 0.4), h.body);
  h.camera = new THREE.PerspectiveCamera(75, 1, 0.1, 500);
  vi.spyOn(performance, 'now').mockImplementation(() => h.wall * 1000);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  GameMethods.checkMobsInMeleeCone = () => [];
  GameMethods.placedCells = { answered: () => true, unindexed: () => [] };
  top = raycastTop(RAPIER, h.world);
  useGameStore.setState({
    ...Object.fromEntries(PANEL_FLAGS.map((f) => [f, false])), gameStarted: true, isAlive: true, endingPending: false, gameCamera: h.camera, worldBlocks: new Map(), missions: {},
    missionHere: null, playerRigidBodyRef: { current: h.body }, getMobGroundLevel: top, getMobFloor: raycastFloor(RAPIER, h.world), resumeSpawn: { x: 8, y: 60, z: 8 },
    damagePlayer: () => {}, playSpatialSound: () => {}, triggerCameraShake: () => {}, addNotification: () => {},
  });
  land(8, 8, 12);
  stand({ x: 8, y: 60, z: 8 });
  render(<Player isWorldBuilt />);
  setActive(true);
  act(() => { for (let k = 0; k < 40; k++) step(); });
});

/** The land round a point, `m` metres each way. */
function land(x, z, m) {
  const r = Math.ceil(m / CHUNK_SIZE);
  for (let cx = chunkOf(x) - r; cx <= chunkOf(x) + r; cx++) for (let cz = chunkOf(z) - r; cz <= chunkOf(z) + r; cz++) io.post({ type: 'generate', payload: { cx, cz } });
  for (const { payload: { cx, cz, positions, indices, treeShape } } of io.received.splice(0).filter((q) => q.type === 'chunk_mesh')) {
    const rb = h.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(cx * CHUNK_SIZE, 0, cz * CHUNK_SIZE));
    h.world.createCollider(RAPIER.ColliderDesc.trimesh(positions, indices), rb);
    if (treeShape) h.world.createCollider(RAPIER.ColliderDesc.trimesh(treeShape.positions, treeShape.indices), rb);
  }
}

/** From `at`, eight seconds of walking and jumping any way, within `m` metres of `about`: how often they were taken out of rock, and how often four ways
 *  one after another led them nowhere. */
function wander(at, about, m) {
  stand(at);
  const was = deeds.freed;
  let way = 0, from = null, still = 0, fast = 0;
  act(() => {
    for (let k = 0; k < 60 * 8; k++) {
      const p = h.body.translation();
      if (k % 40 === 0) {
        way = rnd() * Math.PI * 2;
        still = from && Math.hypot(p.x - from.x, p.z - from.z) < 0.4 ? still + 1 : 0;
        if (!still) from = { ...p };
        if (still === 4) fast += 1;
      }
      if (Math.hypot(p.x - about.x, p.z - about.z) > m) way = Math.atan2(about.z - p.z, about.x - p.x);
      h.camera.position.set(p.x, p.y + 0.67, p.z);
      h.camera.lookAt(p.x + Math.cos(way), p.y + 0.67, p.z + Math.sin(way));
      h.camera.updateMatrixWorld();
      setIntent('moveF', true);
      if (k % 90 === 45) setIntent('jump', true);
      step();
    }
  });
  return deeds.freed - was + fast;
}

it('about every landmark near home', async () => {
  const kinds = new Map();
  for (const m of landmarksInSight(0, 0, [], null).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))) if (!kinds.has(m.kind) && !LANDMARK_DESIGNS[m.kind].great) kinds.set(m.kind, m);
  expect(kinds.size, 'SETUP: the landmarks near home').toBeGreaterThan(4);
  const held = {};
  for (const m of kinds.values()) {
    land(m.x, m.z, LANDMARK_DESIGNS[m.kind].reach + 4);
    modelCollider(h.world, RAPIER, (await model(`src/render/models/landmark-${m.kind}.glb`)).solid, [m.x, m.y, m.z], m.yaw);
    h.world.step();
    for (let i = 0; i < 4; i++) {
      // Down near its middle, where its chest is.
      const x = m.x + (rnd() - 0.5) * 10, z = m.z + (rnd() - 0.5) * 10, n = wander({ x, y: top(x, z) + 1.2, z }, m, 8);
      if (n) held[m.kind] = (held[m.kind] ?? 0) + n;
    }
  }
  expect(held, 'times the hero was held, by landmark').toEqual({});
}, 60000);

/** Of twelve ways from `at`, a second and a half and two jumps each: how many lead a metre off. */
function waysOut(at) {
  let out = 0;
  for (let way = 0; way < 12; way++) {
    stand(at);
    const go = (steps, moving) => act(() => {
      for (let k = 0; k < steps; k++) {
        const p = h.body.translation(), a = (way * Math.PI) / 6;
        h.camera.position.set(p.x, p.y + 0.67, p.z);
        h.camera.lookAt(p.x + Math.cos(a), p.y + 0.67, p.z + Math.sin(a));
        h.camera.updateMatrixWorld();
        if (moving) setIntent('moveF', true);
        if (moving && k % 45 === 20) setIntent('jump', true);
        step();
      }
    });
    go(20, false);
    const from = { ...h.body.translation() };
    go(90, true);
    const p = h.body.translation();
    if (Math.hypot(p.x - from.x, p.z - from.z) > 1) out += 1;
  }
  return out;
}

it('in and out of the village\'s houses, and out from under their eaves', async () => {
  land(8, 8, 40);
  const ground = (x, z) => surfaceBlockAt(x - 0.5, z - 0.5).groundY + 0.45;
  const models = await loadVillageModels((url) => model(url.replace(/^\//, '')));
  for (const w of villageSolids(h.world, RAPIER, { tower: models.watchtower.solid, roofs: villageRoofs(models, ground, PAD_TOP) }, ground, PAD_TOP)) w.make();
  h.world.step();
  const held = {};
  for (const b of HUB_BUILDINGS) {
    const { x, z } = standsAt(b);
    for (let i = 0; i < 2; i++) {
      const n = wander({ x, y: PAD_TOP + 1, z }, { x, z }, 6);
      if (n) held[b.kind] = (held[b.kind] ?? 0) + n;
    }
  }
  expect(held, 'times the hero was held, by house').toEqual({});
  // Where two robots walked for eighty seconds between a roof's edge and the floor and came nowhere: the lodge's porch, and Bram's counters.
  const ways = [{ x: -9.1, y: 53.4, z: 4.7 }, { x: -10.9, y: 53.8, z: -7.5 }, { x: -11.8, y: 52.9, z: -5.5 }].map(waysOut);
  expect(Math.min(...ways), `of twelve ways from each, how many lead out: ${ways}`).toBeGreaterThan(9);
  // And a roof still holds whoever comes down on it.
  const lodge = standsAt(HUB_BUILDINGS.find((b) => b.kind === 'lodge'));
  stand({ x: lodge.x, y: PAD_TOP + 10, z: lodge.z + 1 });
  setIntent('moveF', false);
  act(() => { for (let k = 0; k < 180; k++) step(); });
  expect(h.body.translation().y - PAD_TOP, 'the height of a hero dropped on the lodge\'s roof').toBeGreaterThan(4.5);
}, 60000);
