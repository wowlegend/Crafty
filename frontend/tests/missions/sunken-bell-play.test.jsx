// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import React from 'react';
import { render, cleanup, act } from '@testing-library/react';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

/**
 * THE SUNKEN BELL, PLAYED START TO FINISH by a stepped player: the real Player loop and Rapier, the real terrain worker's
 * meshes, the real pick, and the real mission (missions/bell/run.js), sixty frames a second on a clock the test owns. The
 * player only walks at things, jumps, digs, swings, holds a swing and shoots, so a room it cannot cross is a room a person
 * cannot. The doors' colliders are the scene's own, read from the plan.
 *
 * Not here: the mobs' brains (the Warden stands where it was placed) and the drawing.
 */

const h = vi.hoisted(() => ({ frame: null, camera: null, body: null, world: null, wall: 10 }));
vi.mock('@react-three/fiber', async (orig) => ({
  ...(await orig()),
  useFrame: (cb) => { h.frame = cb; },
  useThree: (sel) => (sel ? sel({ camera: h.camera }) : { camera: h.camera }),
}));
vi.mock('@react-three/rapier', async () => {
  const R = await import('react');
  return {
    RigidBody: R.forwardRef(function RigidBody(_props, ref) { R.useImperativeHandle(ref, () => h.body); return null; }),
    CapsuleCollider: () => null, CuboidCollider: () => null, CylinderCollider: () => null,
    useRapier: () => ({ rapier: RAPIER, world: h.world }),
  };
});
vi.mock('../../src/render/playerRender', () => ({ StableMagicHands: () => null }));
vi.mock('../../src/render/ViewmodelLayer.jsx', () => ({ ViewmodelLayer: ({ children }) => <>{children}</> }));
vi.mock('../../src/render/BeastAvatar', () => ({ BeastAvatar: () => null }));
vi.mock('../../src/world/PhantomBlockSystem', () => ({ PhantomBlockSystem: () => null, phantomWorldPos: { x: 0, y: 0, z: 0 } }));
vi.mock('../../src/world/HurlSystem', () => ({ HurlSystem: () => null }));
vi.mock('../../src/world/SnareTetherSystem.jsx', () => ({ SnareTetherSystem: () => null }));
vi.mock('../../src/world/SquadAISystem.jsx', () => ({ SquadAISystem: () => null }));
vi.mock('../../src/world/ElementZoneSystem.jsx', () => ({ ElementZoneSystem: () => null }));

const { Player } = await import('../../src/Components.jsx');
const { useGameStore } = await import('../../src/store/useGameStore.jsx');
const { setActive, setIntent, resetInput } = await import('../../src/input/inputState');
const { tickWorldClock, worldNow } = await import('../../src/game/worldClock.js');
const { PANEL_FLAGS } = await import('../../src/ui/panelState.js');
const { GameMethods } = await import('../../src/GameMethods.js');
const { HEAVY_HOLD_MS, HEAVY_CHARGE_MS } = await import('../../src/game/heavyAttack.js');
const { loadTerrainWorker, workerVerbIo } = await import('../_support/terrainWorker.js');
const { castBuildRay } = await import('../../src/world/buildRay.js');
const { mineAtHit } = await import('../../src/world/mineAtHit.js');
const { makeMobFloorProbe, makeMobGroundProbe } = await import('../_support/rapierGroundProbes.js');
const { advanceProjectile, projectileGrounded } = await import('../../src/game/projectilePhysics.js');
const { makeMissions } = await import('../../src/missions/missions.js');
const { missionRuns } = await import('../../src/missions/live.js');
const { sitesHere } = await import('../../src/missions/ward.js');
const { chunkOf, CHUNK_SIZE } = await import('../../src/world/chunkLayout.js');
const plan = await import('../../src/missions/bell/plan.js');
const { WARDEN } = await import('../../src/missions/bell/warden.js');
const { toWorld, toLocal, siteYaw } = await import('../../src/missions/sites.js');
const { buildSaveData } = await import('../../src/game/saveSchema.js');

const S = () => useGameStore.getState();
let io, site, missions, mobs = [], hurts = [], nowSpy;
const chunks = new Map();
let doors = {};

const at = (x, y, z) => { const w = toWorld(site, x, z); return new THREE.Vector3(w.x, site.floor + y, w.z); };
const bodyAt = () => { const t = h.body.translation(); const p = toLocal(site, t.x, t.z); return { x: p.x, h: t.y - 0.9 - site.floor, z: p.z }; };

/** Mount what the worker has meshed since the last ask, as Terrain.jsx's ChunkMesh does. */
function mountMeshes() {
  for (const m of io.received.splice(0)) {
    if (m.type !== 'chunk_mesh') continue;
    const { cx, cz, positions, indices, treeShape } = m.payload;
    const old = chunks.get(`${cx}_${cz}`);
    if (old) h.world.removeRigidBody(old);
    const rb = h.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(cx * CHUNK_SIZE, 0, cz * CHUNK_SIZE));
    if (indices.length) h.world.createCollider(RAPIER.ColliderDesc.trimesh(positions, indices), rb);
    if (treeShape) h.world.createCollider(RAPIER.ColliderDesc.trimesh(treeShape.positions, treeShape.indices), rb);
    chunks.set(`${cx}_${cz}`, rb);
  }
}

/** The colliders bell/scene.jsx mounts, by the same numbers. */
function setDoor(name, on, half, centre) {
  if (doors[name] && !on) { h.world.removeCollider(doors[name], true); doors[name] = null; }
  if (on && !doors[name]) {
    const c = at(centre[0], centre[1], centre[2]);
    const yaw = siteYaw(site);
    doors[name] = h.world.createCollider(RAPIER.ColliderDesc.cuboid(...half).setTranslation(c.x, c.y, c.z).setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }));
  }
}
function syncDoors() {
  const r = missionRuns().bell.record();
  const mid = (v) => (v[0] + v[1]) / 2;
  setDoor('gate', !r.warden, [1.55, plan.GATE.h[1] / 2, 0.25], [mid(plan.GATE.x), plan.GATE.h[1] / 2, plan.GATE.z]);
  setDoor('grate', !r.done, [1.5, 0.1, 1.5], [mid(plan.GRATE.x), plan.GRATE.h, mid(plan.GRATE.z)]);
  setDoor('bars', true, [2, (plan.BARS.solid[1] - plan.BARS.solid[0]) / 2, 0.1], [mid(plan.BARS.x), mid(plan.BARS.solid), plan.BARS.z]);
  const b = plan.GREAT_BELL;
  setDoor('bell', true, [b.radius * 0.7, b.height / 2, b.radius * 0.7], [b.at.x, b.at.h + b.height / 2, b.at.z]);
}

let ticks = 0;
function frame() {
  h.wall += 1 / 60;
  tickWorldClock(h.wall * 1000);
  const t = h.body.translation();
  useGameStore.setState({ playerPosition: { x: t.x, y: t.y + 0.67, z: t.z } });
  missionRuns().bell.frame(1 / 60, { x: t.x, y: t.y - 0.9, z: t.z });
  if (ticks++ % 15 === 0) { missions.tick(); syncDoors(); }
  h.frame({ camera: h.camera, clock: { getElapsedTime: () => h.wall, elapsedTime: h.wall } }, 1 / 60);
  h.world.step();
}
const frames = (n) => act(() => { for (let i = 0; i < n; i++) frame(); });
const seconds = (s) => frames(Math.round(s * 60));

const look = (p) => { h.camera.lookAt(p); h.camera.updateMatrixWorld(); };

/** Walk at a local point as a person does: face it, hold forward, and jump when held up. Returns whether it got there. */
function walkTo(x, z, { within = 0.7, limit = 14, y = null, jump = true } = {}) {
  let ok = false, still = 0, last = null;
  act(() => {
    for (let i = 0; i < limit * 60 && !ok; i++) {
      const p = bodyAt();
      ok = Math.hypot(p.x - x, p.z - z) < within && (y === null || Math.abs(p.h - y) < 0.6);
      const w = at(x, 0, z);
      look(new THREE.Vector3(w.x, h.camera.position.y, w.z));
      setIntent('moveF', !ok && Math.hypot(p.x - x, p.z - z) > 0.25);
      still = last && Math.hypot(p.x - last.x, p.z - last.z) < 0.012 ? still + 1 : 0;
      last = p;
      if (jump && still > 6) { setIntent('jump', true); still = 0; }
      frame();
    }
    setIntent('moveF', false);
    for (let i = 0; i < 12; i++) frame();
  });
  return ok;
}
const goTo = (x, z, opts) => { const ok = walkTo(x, z, opts); expect(ok, `walked at (${x}, ${z}) and stopped at ${JSON.stringify(bodyAt())}`).toBe(true); };

// The press a mouse and a finger make (input/primaryInput.js): the router decides what it does, so a wall that took it for
// a pick would fail here.
const press = (p, button = 0) => { look(p); let verb; act(() => { verb = S().pressPrimary(button, 'touch', performance.now()); }); return verb; };
const lift = () => act(() => { S().releasePrimary('touch', performance.now()); });
const swing = (p) => { expect(press(p)).toBe('attack'); frames(2); lift(); seconds(0.5); };
const heavy = (p) => { expect(press(p)).toBe('attack'); seconds((HEAVY_HOLD_MS + HEAVY_CHARGE_MS + 150) / 1000); look(p); lift(); seconds(0.5); };
/** A click on the ground: the verb it became. A pick's hole lands before the next frame. */
const dig = (p) => {
  const verb = press(p);
  lift();
  mountMeshes();
  frames(verb === 'attack' ? 30 : 2);
  return verb;
};
/** A spell from the eye at a point: the press is a cast, and the flight is EnhancedMagicSystem's. */
const shoot = (p) => {
  expect(press(p, 2)).toBe('cast');
  const pos = h.camera.position.clone();
  const vel = p.clone().sub(pos).normalize().multiplyScalar(25);
  const { getMobFloor, getMobGroundLevel } = S();
  let landed = false;
  for (let i = 0; i < 180 && !landed; i++) landed = advanceProjectile(pos, vel, 1 / 60, (q) => projectileGrounded(q, getMobFloor, getMobGroundLevel) || GameMethods.mission.struckBySpell(q));
  frames(2);
  return pos;
};
const bell = (name) => { const b = plan.BELLS[name].at; return at(b.x, b.h, b.z); };
const record = () => missionRuns().bell.record();
const goal = () => missionRuns().bell.goal();

beforeAll(async () => {
  await RAPIER.init();
  await loadTerrainWorker();
  io = workerVerbIo({ onBroken: () => {} });
  io.post({ type: 'init', payload: { seed: 12345, ground: 'smooth' } });
  site = sitesHere().bell;
  h.world = new RAPIER.World({ x: 0, y: -30, z: 0 });
  const m = at(0, 0, -18);
  for (let cx = chunkOf(m.x) - 3; cx <= chunkOf(m.x) + 3; cx++) for (let cz = chunkOf(m.z) - 3; cz <= chunkOf(m.z) + 3; cz++) io.post({ type: 'generate', payload: { cx, cz } });
  mountMeshes();
  const start = at(0.5, 24, 7);
  h.body = h.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(start.x, start.y, start.z));
  h.world.createCollider(RAPIER.ColliderDesc.capsule(0.5, 0.4), h.body);
  h.world.step();
  h.camera = new THREE.PerspectiveCamera(75, 1, 0.1, 500);
  nowSpy = vi.spyOn(performance, 'now').mockImplementation(() => h.wall * 1000);
  GameMethods.checkMobsInMeleeCone = () => [];
  GameMethods.editCells = io.editCells;
  GameMethods.castBuildRay = () => castBuildRay(h.world, RAPIER, h.camera, undefined);
  GameMethods.terrainVerbs = { mine: (hit) => { mineAtHit(hit, { post: io.post, editCells: io.editCells }); } };
  GameMethods.placedCells = { answered: () => true, unindexed: () => [] };
  GameMethods.damageMob = (id, damage) => {
    const e = mobs.find((x) => x.id === id);
    if (!e || e.crusted || e.health <= 0) return null;
    e.health -= damage;
    if (e.health <= 0) { mobs = mobs.filter((x) => x !== e); missionRuns().bell.killed(e); }
    return e;
  };
  let nextId = 1;
  useGameStore.setState({
    ...Object.fromEntries(PANEL_FLAGS.map((f) => [f, false])), gameStarted: true, isAlive: true, victoryPending: false,
    isCaptureMode: false, resumeSpawn: { x: start.x, y: start.y, z: start.z }, gameCamera: h.camera, worldBlocks: new Map(), missions: {}, missionHere: null,
    playerRigidBodyRef: { current: h.body },
    getMobGroundLevel: makeMobGroundProbe(RAPIER, h.world, undefined, () => h.body),
    getMobFloor: makeMobFloorProbe(RAPIER, h.world, undefined),
    spawnMob: (x, z, type, y, opts) => { const e = { id: nextId++, type, position: new THREE.Vector3(x, y + 0.5, z), health: 40, ...opts.tag }; mobs.push(e); return e.id; },
    damagePlayer: (n) => hurts.push(n),
    playSpatialSound: () => {}, triggerCameraShake: () => {}, addNotification: () => {},
  });
  missions = makeMissions({ getState: S, setState: useGameStore.setState, methods: GameMethods, sites: sitesHere, mobs: () => mobs, remove: (e) => { mobs = mobs.filter((x) => x !== e); }, now: worldNow });
  GameMethods.mission = missions.door;
  missions.reset();
  render(<Player isWorldBuilt />);
  setActive(true);
  seconds(2.5);
}, 60000);
afterAll(() => { cleanup(); resetInput(); nowSpy.mockRestore(); delete GameMethods.mission; delete GameMethods.editCells; delete GameMethods.placedCells; delete GameMethods.castBuildRay; delete GameMethods.terrainVerbs; });

describe('the Sunken Bell, start to finish', () => {
  it('the stair under the bowl is dug out in under a minute of clicks, and leads to the flooded hall', () => {
    expect(goal()).toBe('mission.bell.go.dig');
    let clicks = 0;
    const digs = (x, y, z) => { for (let k = 0; k < 4; k++) { const n = S().worldBlocks.size; dig(at(x, y, z)); if (S().worldBlocks.size === n) break; clicks++; } };
    goTo(0.5, 4.2);
    for (let z = 2.5; z > -10; z -= 1) {
      const step = 21 - (2.5 - z);
      digs(0.5, step + 0.2, z); digs(-0.5, step + 1.2, z); digs(0.5, step + 1.6, z - 1);
      walkTo(0.5, z + 1.2, { limit: 1.5 });
    }
    expect(clicks, `${clicks} picks`).toBeLessThan(40);
    expect(clicks).toBeGreaterThan(5);
    goTo(0.5, -13.5, { limit: 10 });
    expect(bodyAt().h).toBeGreaterThan(9.5);
    seconds(0.5);
    expect(record().seen).toBe(true);
    expect(goal()).toBe('mission.bell.go.ring');
  });

  it('a pick leaves the temple as it stood', () => {
    const before = S().worldBlocks.size;
    expect(dig(at(0.5, 9, -12.5))).toBe('attack');
    expect(dig(at(-4, 11, -9))).toBe('attack');
    act(() => { mineAtHit(castBuildRay(h.world, RAPIER, h.camera, undefined), { post: io.post, editCells: io.editCells }); });
    expect(S().worldBlocks.size).toBe(before);
  });

  it('the hall is deep water, and the first bell takes it down to the ledge', () => {
    goTo(0.5, -13.5);
    goTo(-5, -20);
    seconds(1);
    expect(bodyAt().h, 'floats').toBeGreaterThan(8.4);
    goTo(2.5, -13.6, { limit: 10, y: 10 });
    swing(bell('mid'));
    expect(record().tide).toBe(1);
    seconds(3);
  });

  it('swims to the west ledge and wakes the low bell through the bars', () => {
    goTo(-4, -20);
    goTo(-7.6, -20.5, { limit: 10, y: 5 });
    goTo(-15, -21, { y: 5 });
    expect(goal()).toBe('mission.bell.go.bars');
    // The bars hold a body.
    walkTo(-15, -28, { limit: 3 });
    expect(bodyAt().z).toBeGreaterThan(-25.9);
    goTo(-15, -21, { y: 5 });
    shoot(bell('low'));
    expect(record()).toMatchObject({ tide: 0, low: true });
    seconds(4);
    expect(goal()).toBe('mission.bell.go.plug');
  });

  it('the floor is dry and guarded, and the way back up is a walk', () => {
    goTo(-8, -20.5, { y: 5 });
    goTo(-4.5, -27.5, { y: 5, limit: 6 });
    goTo(4.5, -27.2, { y: 0, limit: 8 });
    seconds(0.5);
    expect(mobs.length).toBeGreaterThan(0);
    // Up again, by the stairs alone: floor, ledge, gallery.
    goTo(3.2, -27.2, { y: 0 });
    goTo(-4.5, -27.2, { y: 5, limit: 8 });
    goTo(-7.8, -20, { y: 5, limit: 8 });
    goTo(-7.8, -17, { y: 5, limit: 8 });
    goTo(-1.5, -16.5, { y: 10, limit: 8 });
    goTo(0.5, -13.5, { y: 10 });
  });

  it('digs the east sand, shoots the high bell from the shaft, and rides the water up to the Toll', () => {
    goTo(4, -19);
    goTo(7.5, -20.5, { y: 0 });
    for (let k = 0; k < 8; k++) dig(at(10.5 + (k % 2), 0.4 + (k % 3), -20.5));
    goTo(13.5, -20.5, { y: 0 });
    expect(goal()).toBe('mission.bell.go.rise');
    shoot(bell('high'));
    expect(record().tide).toBe(2);
    expect(mobs.length, 'the water takes the guard').toBe(0);
    seconds(5);
    expect(bodyAt().h).toBeGreaterThan(8.4);
    goTo(16.2, -20.5, { y: 10, limit: 6 });
    expect(GameMethods.mission.use()).toBe(true);
    expect(record().power).toBe(true);
    expect(goal()).toBe('mission.bell.go.toll');
  });

  it('the Toll breaks the crusted wall, and beside the great bell it calls the water out', () => {
    goTo(13.6, -20.5, { limit: 3 });
    heavy(at(10.5, 11.5, -20.5));
    seconds(0.5);
    mountMeshes();
    goTo(8, -20.5, { y: 10, limit: 8 });
    goTo(7.5, -17, { y: 10, limit: 8 });
    goTo(4, -14, { y: 10, limit: 8 });
    goTo(0.5, -13.5, { y: 10 });
    goTo(0.5, -16.2, { y: 10, within: 0.9 });
    heavy(at(0.5, 10.5, -20.5));
    expect(record()).toMatchObject({ tolled: true, tide: 0 });
    seconds(5);
    expect(goal()).toBe('mission.bell.go.warden');
    const warden = mobs.find((e) => e.warden);
    expect(warden, 'the Warden is up').toBeTruthy();
    expect(warden.crusted).toBe(true);
  });

  it('the Warden gives way only while its crust is off, and its wave is one a jump clears', () => {
    const warden = mobs.find((e) => e.warden);
    goTo(3, -22.5, { limit: 10 });
    expect(GameMethods.damageMob(warden.id, 50)).toBe(null);
    // Its wave: standing takes it, a jump does not.
    warden.stampAt = worldNow();
    seconds(0.3 + WARDEN.stampWarnMs / 1000 + 1.5);
    expect(hurts.length).toBe(1);
    warden.stampAt = worldNow();
    let jumped = false;
    const from = worldNow();
    act(() => {
      for (let i = 0; i < 240; i++) {
        const w = missionRuns().bell.wave();
        const b = h.body.translation();
        if (w && w.t > from && !jumped && w.r > Math.hypot(b.x - w.x, b.z - w.z) - 2) { jumped = true; setIntent('jump', true); }
        frame();
      }
    });
    expect(jumped).toBe(true);
    expect(hurts.length).toBe(1);
    const p = warden.position;
    heavy(p);
    expect(warden.crusted).toBe(false);
    GameMethods.damageMob(warden.id, 100);
    expect(warden.health).toBeLessThan(warden.maxHealth);
    seconds(WARDEN.openMs / 1000 + 0.5);
    expect(warden.crusted, 'it grows back').toBe(true);
    heavy(p);
    GameMethods.damageMob(warden.id, 9999);
    seconds(0.5);
    expect(record().warden).toBe(true);
  });

  it('the gate opens on the treasure, and the well carries the player home', () => {
    goTo(0.5, -29);
    goTo(0.5, -35, { y: 0 });
    expect(GameMethods.mission.use()).toBe(true);
    expect(record().done).toBe(true);
    expect(goal()).toBe(null);
    seconds(0.5);
    walkTo(3, -38, { limit: 3 });
    goTo(0.5, -41.5, { limit: 8, within: 0.9 });
    seconds(5);
    expect(bodyAt().h, 'up the well').toBeGreaterThan(plan.WELL_FACE - 1.4);
    goTo(0.5, -47, { limit: 8 });
    expect(bodyAt().h).toBeGreaterThan(22);
  });

  it('a player who falls into the well from the grass floats, before the mission and after', () => {
    const done = S().missions;
    for (const missions of [{}, done]) {
      act(() => { useGameStore.setState({ missions }); syncDoors(); });
      const p = at(0.5, 29, -41.5);
      h.body.setTranslation({ x: p.x, y: p.y, z: p.z }, true);
      seconds(2);
      expect(bodyAt().h).toBeGreaterThan(plan.WELL_FACE - 1.4);
      goTo(0.5, -47, { limit: 8 });
    }
  });

  it('the save holds it all', () => {
    const saved = JSON.parse(JSON.stringify(buildSaveData(S(), { position: { x: 0, y: 0, z: 0 } })));
    expect(saved.game_state.missions.bell).toEqual(record());
  });
});
