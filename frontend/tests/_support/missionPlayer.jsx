// missionPlayer.jsx: the stepped player the missions' play tests drive. The real Player loop and Rapier, the real terrain
// worker's meshes, the real pick and the real missions, sixty frames a second on a clock the test owns. It only walks at
// things, jumps, swings, holds a swing, digs and shoots, by the press a mouse and a finger make, so a room it cannot cross
// is a room a person cannot. The test file mocks R3F and @react-three/rapier round `h` and hands it in (vi.mock belongs to
// the file that calls it).
import React from 'react';
import { expect, vi } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

const { Player } = await import('../../src/player/Player.tsx');
const { useGameStore } = await import('../../src/store/useGameStore.jsx');
const { setActive, setIntent, resetInput } = await import('../../src/input/inputState');
const { tickWorldClock, worldNow } = await import('../../src/game/worldClock.js');
const { PANEL_FLAGS } = await import('../../src/ui/panelState.js');
const { GameMethods } = await import('../../src/GameMethods.js');
const { HEAVY_HOLD_MS, HEAVY_CHARGE_MS } = await import('../../src/game/heavyAttack.js');
const { loadTerrainWorker, workerVerbIo } = await import('./terrainWorker.js');
const { castBuildRay } = await import('../../src/world/buildRay.js');
const { mineAtHit } = await import('../../src/world/mineAtHit.js');
const { raycastFloor, raycastTop } = await import('./rapierGroundProbes.js');
const { floorUnderPoint } = await import('../../src/game/mobFloor.js');
const { makeMissions } = await import('../../src/missions/missions.ts');
const { missionRuns } = await import('../../src/missions/live.ts');
const { growPet } = await import('../../src/pets/petBrain.ts');
const { sitesHere } = await import('../../src/missions/ward.ts');
const { markChunkLoaded, markChunkUnloaded } = await import('../../src/world/loadedChunks.js');
const { chunkOf, CHUNK_SIZE } = await import('../../src/world/chunkLayout.js');
const { toWorld, toLocal, siteYaw } = await import('../../src/missions/sites.ts');


/**
 * @param {object} h the hoisted record the test's mocks read ({ frame, camera, body, world, wall })
 * @param {{ id: string, start: number[], middle: number[], doorsOf: (record: object) => Array }} o the mission, where the
 *   player starts and the middle of the ground to load (local x, h, z), and the scene's colliders for a record, each
 *   [name, whether it stands, half extents, centre, and its turn about y if it has one]
 * @param {readonly (readonly [number[], number[], number[]])[]} [o.solids] what stands there for good: half extents, centre, and its turns about x, y and z
 */
export function makeMissionPlayer(h, { id, start, middle, doorsOf, solids = [] }) {
  const S = () => useGameStore.getState();
  let io, site, missions, mobs = [], nowSpy, unwatch;
  const hurts = [];
  const chunks = new Map();
  const doors = {};
  const run = () => missionRuns()[id];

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
      markChunkLoaded(`${cx}_${cz}`);
    }
  }

  /** The colliders the mission's scene mounts, by the same numbers. */
  function setDoor(name, on, half, centre, turned = 0) {
    if (doors[name] && !on) { h.world.removeCollider(doors[name], true); doors[name] = null; }
    if (on && !doors[name]) {
      const c = at(centre[0], centre[1], centre[2]);
      const yaw = siteYaw(site) + turned;
      doors[name] = h.world.createCollider(RAPIER.ColliderDesc.cuboid(...half).setTranslation(c.x, c.y, c.z).setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }));
    }
  }
  /** `bare`: none of them has come yet, as in the first seconds after a page is opened. */
  let bare = false;
  const stand = (yes) => { bare = !yes; syncDoors(); h.world.step(); };
  const syncDoors = () => { for (const [name, on, half, centre, turned] of doorsOf(run().record())) setDoor(name, on && !bare, half, centre, turned); };

  let ticks = 0;
  function frame() {
    h.wall += 1 / 60;
    tickWorldClock(h.wall * 1000);
    // What a mission does before anything else in the frame has looked at where the player is.
    run().before?.({ camera: h.camera, world: h.world, body: h.body });
    const t = h.body.translation();
    useGameStore.setState({ playerPosition: { x: t.x, y: t.y + 0.67, z: t.z } });
    run().frame(1 / 60, { x: t.x, y: t.y - 0.9, z: t.z }, h.camera.getWorldDirection(new THREE.Vector3()));
    if (ticks++ % 15 === 0) { missions.tick(); syncDoors(); }
    h.frame({ camera: h.camera, clock: { getElapsedTime: () => h.wall, elapsedTime: h.wall } }, 1 / 60);
    h.world.step();
  }
  const frames = (n) => act(() => { for (let i = 0; i < n; i++) frame(); });
  const seconds = (s) => frames(Math.round(s * 60));

  const look = (p) => { h.camera.lookAt(p); h.camera.updateMatrixWorld(); };

  /** Watch a filmed moment to its end (missions/shot.ts), as a person does: nothing they press moves them. */
  const watch = () => { for (let i = 0; i < 1200 && S().missionShot; i++) act(frame); };

  /** Walk at a local point as a person does: face it, hold forward, and jump when held up. Returns whether it got there. */
  function walkTo(x, z, { within = 0.7, limit = 14, y = null, jump = true } = {}) {
    watch();
    let ok = false, still = 0, last = null, stuck = 0, aside = 0, side = 'moveR';
    act(() => {
      for (let i = 0; i < limit * 60 && !ok; i++) {
        const p = bodyAt();
        ok = Math.hypot(p.x - x, p.z - z) < within && (y === null || Math.abs(p.h - y) < 0.6);
        const w = at(x, 0, z);
        look(new THREE.Vector3(w.x, h.camera.position.y, w.z));
        setIntent('moveF', !ok && Math.hypot(p.x - x, p.z - z) > 0.25);
        still = last && Math.hypot(p.x - last.x, p.z - last.z) < 0.012 ? still + 1 : 0;
        last = p;
        if (jump && still > 6) { setIntent('jump', true); still = 0; stuck++; }
        // Two jumps did not clear it: a trunk, which a person steps round.
        if (stuck > 2) { stuck = 0; aside = 26; side = side === 'moveL' ? 'moveR' : 'moveL'; }
        setIntent('moveL', aside > 0 && side === 'moveL'); setIntent('moveR', aside > 0 && side === 'moveR');
        aside--;
        frame();
      }
      setIntent('moveF', false); setIntent('moveL', false); setIntent('moveR', false);
      for (let i = 0; i < 12; i++) frame();
    });
    return ok;
  }
  const goTo = (x, z, opts) => { const ok = walkTo(x, z, opts); expect(ok, `walked at (${x}, ${z}) and stopped at ${JSON.stringify(bodyAt())}`).toBe(true); };

  // The press a mouse and a finger make (input/primaryInput.js): the router decides what it does, so a wall that took it for
  // a pick would fail here.
  const press = (p, button = 0) => { watch(); look(p); let verb; act(() => { verb = S().pressPrimary(button, 'touch', performance.now()); }); return verb; };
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
  /** A spell from the eye at a point: the press is a cast, and the flight is the powers'. */
  const shoot = (p) => {
    expect(press(p, 2)).toBe('cast');
    const pos = h.camera.position.clone();
    const vel = p.clone().sub(pos).normalize().multiplyScalar(25);
    const { getMobFloor, getMobGroundLevel } = S();
    // As a ball flies (powers/spells.ts stepFlights): short steps, until the ground or a thing of the mission's takes it.
    for (let i = 0; i < 540; i++) {
      pos.addScaledVector(vel, 1 / 180);
      const g = floorUnderPoint(getMobFloor, getMobGroundLevel, pos.x, pos.z, pos.y);
      if ((g !== null && pos.y <= g + 0.15) || GameMethods.mission.struckBySpell(pos)) break;
    }
    frames(2);
    return pos;
  };

  /** Have the worker make the chunks round a world point, `r` each way, and stand on them. */
  const load = (x, z, r) => {
    for (let cx = chunkOf(x) - r; cx <= chunkOf(x) + r; cx++) for (let cz = chunkOf(z) - r; cz <= chunkOf(z) + r; cz++) if (!chunks.has(`${cx}_${cz}`)) io.post({ type: 'generate', payload: { cx, cz } });
    mountMeshes();
  };

  async function begin() {
    await RAPIER.init();
    await loadTerrainWorker();
    io = workerVerbIo({ onBroken: () => {} });
    io.post({ type: 'init', payload: { seed: 12345, ground: 'smooth' } });
    site = sitesHere()[id];
    h.world = new RAPIER.World({ x: 0, y: -30, z: 0 });
    const m = at(...(typeof middle === 'function' ? middle(site) : middle));
    load(m.x, m.z, 3);
    mountMeshes();
    for (const [half, centre, turn] of solids) {
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, siteYaw(site), 0)).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn))), c = at(...centre);
      h.world.createCollider(RAPIER.ColliderDesc.cuboid(...half).setTranslation(c.x, c.y, c.z).setRotation(q));
    }
    const from = at(...(typeof start === 'function' ? start(site) : start));
    h.body = h.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(from.x, from.y, from.z));
    h.world.createCollider(RAPIER.ColliderDesc.capsule(0.5, 0.4), h.body);
    h.world.step();
    h.camera = new THREE.PerspectiveCamera(75, 1, 0.1, 500);
    nowSpy = vi.spyOn(performance, 'now').mockImplementation(() => h.wall * 1000);
    GameMethods.checkMobsInMeleeCone = () => [];
    GameMethods.editCells = io.editCells;
    GameMethods.castBuildRay = () => castBuildRay(h.world, RAPIER, h.camera, undefined);
    GameMethods.terrainVerbs = { mine: (hit) => { mineAtHit(hit, { post: io.post, editCells: io.editCells }); } };
    GameMethods.placedCells = { answered: () => true, unindexed: () => [] };
    GameMethods.damageMob = (mobId, damage) => {
      const e = mobs.find((x) => x.id === mobId);
      if (!e || e.crusted || e.health <= 0) return null;
      e.health -= damage;
      if (e.health <= 0) { mobs = mobs.filter((x) => x !== e); run().killed?.(e); }
      return e;
    };
    let nextId = 1;
    useGameStore.setState({
      ...Object.fromEntries(PANEL_FLAGS.map((f) => [f, false])), gameStarted: true, isAlive: true, endingPending: false,
      resumeSpawn: { x: from.x, y: from.y, z: from.z }, gameCamera: h.camera, worldBlocks: new Map(), missions: {}, missionHere: null,
      playerRigidBodyRef: { current: h.body },
      getMobGroundLevel: raycastTop(RAPIER, h.world),
      getMobFloor: raycastFloor(RAPIER, h.world),
      spawnMob: (x, z, type, y, opts) => { const e = { id: nextId++, type, position: new THREE.Vector3(x, y + 0.5, z), health: 40, ...opts.tag }; mobs.push(e); return e.id; },
      damagePlayer: (n) => hurts.push(n),
      playSpatialSound: () => {}, triggerCameraShake: () => {}, addNotification: () => {},
    });
    missions = makeMissions({ getState: S, setState: useGameStore.setState, methods: GameMethods, sites: sitesHere, mobs: () => mobs, remove: (e) => { mobs = mobs.filter((x) => x !== e); }, now: worldNow });
    // A thumb screen presses Talk on the prompt, and the prompt shows only what a mission offers: whatever Talk does here, it was offered.
    const { use, offer } = missions.door;
    GameMethods.mission = missions.door;
    GameMethods.mission.use = () => { const line = offer() ?? (S().callStone ? 'act.stone' : ''); const did = use(); if (did) expect(line, 'Talk did what no prompt on the screen offered').toMatch(/^act\./); return did; };
    missions.reset();
    unwatch = useGameStore.subscribe((s, was) => { if (s.missions !== was.missions) missions.changed(); }); // as installMissions does
    render(<Player isWorldBuilt />);
    setActive(true);
    seconds(2.5);
  }
  function end() {
    for (const key of chunks.keys()) markChunkUnloaded(key);
    unwatch?.(); cleanup(); resetInput(); nowSpy.mockRestore(); delete GameMethods.mission; delete GameMethods.editCells; delete GameMethods.placedCells; delete GameMethods.castBuildRay; delete GameMethods.terrainVerbs;
  }

  return {
    begin, end, load, site: () => site, reset: () => missions.reset(), tick: () => missions.tick(), at, bodyAt, frames, seconds, look, walkTo, goTo, press, lift, watch, swing, heavy, dig, shoot, syncDoors, stand, run,
    record: () => run().record(), goal: () => run().goal(), mobs: () => mobs, hurts, S,
    store: useGameStore, methods: GameMethods, jump: () => setIntent('jump', true), hold: (key, on) => setIntent(key, on), changed: () => { missions.changed(); growPet(); }, step: frame, act, worldNow,
    pickAt: (p) => { look(p); act(() => { mineAtHit(castBuildRay(h.world, RAPIER, h.camera, undefined), { post: io.post, editCells: io.editCells }); }); },
    teleport: (p) => h.body.setTranslation({ x: p.x, y: p.y, z: p.z }, true), mountMeshes,
  };
}
