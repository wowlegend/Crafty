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
 * robots in thirty never got away from a shrine again. Nor is anyone jammed between a roof and a floor, nor does a roof let anyone in who comes at it
 * from the air (game/kinematicMove.ts letThrough).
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
const { travelPose } = await import('../../src/travel/travel.ts');
const { deeds } = await import('../../src/game/playerDeeds.ts');
const { PANEL_FLAGS } = await import('../../src/ui/panelState.js');
const { GameMethods } = await import('../../src/GameMethods.js');
const { loadTerrainWorker, workerVerbIo } = await import('../_support/terrainWorker.js');
const { raycastFloor, raycastTop } = await import('../_support/rapierGroundProbes.js');
const { chunkOf, CHUNK_SIZE } = await import('../../src/world/chunkLayout.js');
const { landmarksInSight } = await import('../../src/world/landmarkField.ts');
const { LANDMARK_DESIGNS } = await import('../../src/world/landmarkDesigns.ts');
const { modelCollider, inStone, LAND_ONLY } = await import('../../src/world/structureColliders.ts');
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

/** The land round a point, `m` metres each way; what grows there goes into `trees`. */
function land(x, z, m, trees = []) {
  const r = Math.ceil(m / CHUNK_SIZE);
  for (let cx = chunkOf(x) - r; cx <= chunkOf(x) + r; cx++) for (let cz = chunkOf(z) - r; cz <= chunkOf(z) + r; cz++) io.post({ type: 'generate', payload: { cx, cz } });
  for (const { payload: { cx, cz, positions, indices, treeShape, trees: grown } } of io.received.splice(0).filter((q) => q.type === 'chunk_mesh')) {
    const rb = h.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(cx * CHUNK_SIZE, 0, cz * CHUNK_SIZE));
    h.world.createCollider(RAPIER.ColliderDesc.trimesh(positions, indices), rb);
    if (treeShape) h.world.createCollider(RAPIER.ColliderDesc.trimesh(treeShape.positions, treeShape.indices), rb);
    for (let i = 0; i < (grown?.length ?? 0); i += 5) trees.push({ x: grown[i], z: grown[i + 2], kind: grown[i + 3] });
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

it('whoever a stone has closed round is set down beside it, once', async () => {
  // A hero set off from a shrine before its stones had loaded, and walked into where one belongs. The land's top there is inside the stone too, and
  // they were stood on it three times a second.
  const m = landmarksInSight(0, 0, [], null).find((l) => l.kind === 'shrine'), { solid } = await model('src/render/models/landmark-shrine.glb');
  land(m.x, m.z, 26);
  modelCollider(h.world, RAPIER, solid, [m.x, m.y, m.z], m.yaw);
  h.world.step();
  const ray = new RAPIER.Ray({ x: 0, y: 255, z: 0 }, { x: 0, y: -1, z: 0 });
  const onLand = (x, z) => { Object.assign(ray.origin, { x: x + 0.1, z: z + 0.1 }); const hit = h.world.castRay(ray, 300, true, RAPIER.QueryFilterFlags.ONLY_FIXED, LAND_ONLY); return hit ? 255 - hit.timeOfImpact : null; };
  useGameStore.setState({ getMobGroundLevel: onLand });
  let inside = 0;
  const held = [];
  for (let i = 0; i < 400 && inside < 12; i++) {
    const a = rnd() * Math.PI * 2, r = 5 + rnd() * 4, at = { x: m.x + Math.cos(a) * r, z: m.z + Math.sin(a) * r };
    at.y = onLand(at.x, at.z) + 1.5;
    if (!inStone(solid, [m.x, m.y, m.z], m.yaw, at)) continue;
    inside += 1;
    placeBody(h.world, h.body, at);
    const was = deeds.freed;
    act(() => { for (let k = 0; k < 120; k++) step(); });
    const p = h.body.translation();
    if (deeds.freed - was > 1 || inStone(solid, [m.x, m.y, m.z], m.yaw, p) || p.y > at.y + 3) held.push(`${deeds.freed - was} times from ${at.x.toFixed(1)}, ${at.y.toFixed(1)}, ${at.z.toFixed(1)}, then at ${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}`);
  }
  useGameStore.setState({ getMobGroundLevel: top });
  expect(inside, 'SETUP: spots inside its stones').toBe(12);
  expect(held).toEqual([]);
}, 60000);

/** The village as the game stands it up; its roofs are one collider. */
let roofs;
async function village() {
  if (roofs) return roofs;
  land(8, 8, 40);
  const ground = (x, z) => surfaceBlockAt(x - 0.5, z - 0.5).groundY + 0.45;
  const models = await loadVillageModels((url) => model(url.replace(/^\//, '')));
  const made = villageSolids(h.world, RAPIER, { tower: models.watchtower.solid, roofs: villageRoofs(models, ground, PAD_TOP) }, ground, PAD_TOP).map((w) => w.make());
  h.world.step();
  return roofs = made.at(-1);
}

/** Of twelve ways from `at`, a second and a half and two jumps each, or `steps` of a sixtieth: how many lead a metre off. */
function waysOut(at, steps = 90) {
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
    go(steps, true);
    const p = h.body.translation();
    if (Math.hypot(p.x - from.x, p.z - from.z) > 1) out += 1;
  }
  return out;
}

it('in and out of the village\'s houses, and out from under their eaves', async () => {
  await village();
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
  const ways = [{ x: -9.1, y: 53.4, z: 4.7 }, { x: -10.9, y: 53.8, z: -7.5 }, { x: -11.8, y: 52.9, z: -5.5 }].map((at) => waysOut(at));
  // And the corner where the roof of its porch runs in under its gable, closed on every side.
  ways.push(waysOut({ x: -8.7, y: 55.95, z: 2.27 }, 210));
  expect(Math.min(...ways), `of twelve ways from each, how many lead out: ${ways}`).toBeGreaterThan(9);
  // What is drawn overhead is there: the chimneys, and the slopes of the house, whose gables are drawn in one piece from the ground up.
  const at = (kind, x, y, z) => { const b = HUB_BUILDINGS.find((q) => q.kind === kind), c = standsAt(b), co = Math.cos(b.rot), si = Math.sin(b.rot); return { x: c.x + x * co + z * si, y: PAD_TOP + y, z: c.z - x * si + z * co }; };
  const chimneys = [at('forge', 0, 5.5, -1.75), at('lodge', 2.7, 7.6, -1.2), at('cabin', -1.4, 5.8, -0.85), at('house', -1.4, 5.8, -0.85)];
  expect(chimneys.map((p) => h.world.projectPoint(p, true).isInside), 'a chimney is no air').toEqual([true, true, true, true]);
  const slope = [1.2, -1.2].map((z) => 12 - h.world.castRay(new RAPIER.Ray(at('house', 0, 12, z), { x: 0, y: -1, z: 0 }), 12, true).timeOfImpact);
  expect(Math.min(...slope), 'how high the slopes of the house are').toBeGreaterThan(3.4);
  // And a roof still holds whoever comes down on it.
  const lodge = standsAt(HUB_BUILDINGS.find((b) => b.kind === 'lodge'));
  stand({ x: lodge.x, y: PAD_TOP + 10, z: lodge.z + 1 });
  setIntent('moveF', false);
  act(() => { for (let k = 0; k < 180; k++) step(); });
  expect(h.body.translation().y - PAD_TOP, 'the height of a hero dropped on the lodge\'s roof').toBeGreaterThan(4.5);
}, 60000);

it('and a roof lets nobody in who is hauled, flies, leaps or rolls at it', async () => {
  const roof = await village(), ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  /** How far along `d` from `o` the roofs' skin is, or -1. */
  const skin = (o, d, far) => { ray.origin = o; ray.dir = d; return roof.castRay(ray, far, false); };
  const eye = (at) => { const p = h.body.translation(); h.camera.position.set(p.x, p.y + 0.67, p.z); h.camera.lookAt(at.x, at.y, at.z); h.camera.updateMatrixWorld(); };
  const did = { haul: 0, glide: 0, on: 0 }, through = [];
  /** `n` steps, `each` with its keys, and whether the middle of the body ever went through a roof. */
  const go = (what, n, each) => act(() => {
    let way = null;
    for (let k = 0; k < n; k++) {
      each(k);
      const a = { ...h.body.translation() };
      step();
      const b = h.body.translation(), d = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z }, l = Math.hypot(d.x, d.y, d.z);
      if (k > 1 && l > 1e-6 && skin(a, { x: d.x / l, y: d.y / l, z: d.z / l }, l) >= 0) through.push(what);
      if (travelPose.mode !== way) { way = travelPose.mode; if (way in did) did[way] += 1; }
    }
    if (skin(h.body.translation(), { x: 0, y: -1, z: 0 }, 1.6) >= 0) did.on += 1;
    for (const key of ['moveF', 'hook', 'kite', 'jump', 'dodge']) setIntent(key, false);
  });
  for (const b of HUB_BUILDINGS) {
    if (b.kind === 'watchtower') continue;
    const c = standsAt(b);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.5, at = (r, y) => ({ x: c.x + Math.cos(a) * r, y, z: c.z + Math.sin(a) * r });
      // The hook, from the ground, at a place on the roof.
      GameMethods.hasPower = (name) => name === 'hook';
      const mark = { x: c.x + Math.cos(a) * 1.2, y: 0, z: c.z + Math.sin(a) * 1.2 };
      mark.y = PAD_TOP + 20 - skin({ x: mark.x, y: PAD_TOP + 20, z: mark.z }, { x: 0, y: -1, z: 0 }, 30);
      const from = at(9, 0);
      stand({ ...from, y: top(from.x, from.z) + 1 });
      go(`${b.kind}: the hook`, 130, (k) => { eye(mark); setIntent('hook', k > 9 && k < 12); });
      // The kite, down at its gable or its slope.
      GameMethods.hasPower = (name) => name === 'glider';
      stand(at(13, PAD_TOP + 6.5));
      go(`${b.kind}: the kite`, 130, (k) => { if (k < 90) eye({ x: c.x, y: PAD_TOP + 3.4, z: c.z }); setIntent('kite', k > 3 && k < 6); });
      // And off a stand beside it as high as its eaves.
      GameMethods.hasPower = () => false;
      const box = at(5.5, PAD_TOP + 2.3 + (i % 2)), stage = h.world.createCollider(RAPIER.ColliderDesc.cuboid(0.8, 0.2, 0.8).setTranslation(box.x, box.y, box.z));
      h.world.step();
      stand({ ...box, y: box.y + 1.16 });
      go(`${b.kind}: a ${i < 2 ? 'leap' : 'roll'}`, 80, (k) => { eye({ x: c.x, y: h.body.translation().y + 0.67, z: c.z }); setIntent('moveF', k > 1 && k < 50); if (k === 6) setIntent(i < 2 ? 'jump' : 'dodge', true); });
      h.world.removeCollider(stage, false);
    }
  }
  expect(did.haul > 12 && did.glide > 12 && did.on > 25, `SETUP: hauled, flown and landed on a roof: ${JSON.stringify(did)}`).toBe(true);
  expect(through, 'went through a roof').toEqual([]);
}, 60000);

it('nobody who runs straight at a tree is held by it', () => {
  // Firs, saplings and what lies under trees stood in the way as blocks do: a hero who ran for five minutes and never steered was held for 82 seconds of them.
  const HOME = { x: 72, z: 72 }, trees = [];
  land(HOME.x, HOME.z, 40, trees);
  h.world.step();
  const level = (t, a) => { const y = [-4, -2, 2, 4].map((m) => top(t.x + Math.cos(a) * m, t.z + Math.sin(a) * m)); return Math.max(...y) - Math.min(...y) < 1.2; };
  const held = [];
  let ran = 0;
  for (const t of trees) {
    const a = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => (k * Math.PI) / 4).find((way) => level(t, way));
    if (a === undefined || ran >= 40 || Math.hypot(t.x - HOME.x, t.z - HOME.z) > 28) continue; // and not where the land made here ends
    ran += 1;
    const from = { x: t.x - Math.cos(a) * 3.5, z: t.z - Math.sin(a) * 3.5 };
    stand({ ...from, y: top(from.x, from.z) + 1.2 });
    act(() => {
      for (let k = 0; k < 150; k++) {
        const p = h.body.translation();
        h.camera.position.set(p.x, p.y + 0.67, p.z);
        h.camera.lookAt(p.x + Math.cos(a), p.y + 0.67, p.z + Math.sin(a));
        h.camera.updateMatrixWorld();
        setIntent('moveF', true);
        step();
      }
    });
    const p = h.body.translation(), past = (p.x - t.x) * Math.cos(a) + (p.z - t.z) * Math.sin(a);
    if (past < 2) held.push(`kind ${t.kind} at ${t.x.toFixed(1)}, ${t.z.toFixed(1)}: ${past.toFixed(1)} m past it`);
  }
  expect(ran, 'SETUP: trees on level land').toBeGreaterThan(12);
  expect(held).toEqual([]);
}, 60000);
