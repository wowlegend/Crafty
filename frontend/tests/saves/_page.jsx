// _page.jsx: one visit to the game, for old-saves.test.jsx. The real boot loads the save, the real terrain worker builds
// its world round the eye, and the real Player loop, Rapier, quest log and missions run in it, sixty frames a second on a
// clock the test owns. The test file mocks R3F and @react-three/rapier round `h` and hands it in.
import { vi } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { loadTerrainWorker, workerVerbIo } from '../_support/terrainWorker.js';
import { raycastFloor, raycastTop } from '../_support/rapierGroundProbes.js';

const { Player } = await import('../../src/player/Player.tsx');
const { useQuestSystem } = await import('../../src/quests/useQuestSystem.js');
const { useGameStore } = await import('../../src/store/useGameStore.jsx');
const { GameMethods } = await import('../../src/GameMethods.js');
const { bootWorld, saveWorldInPlay } = await import('../../src/game/worldBoot.js');
const worldSaves = await import('../../src/game/worldSaves.js');
const { setActive, resetInput } = await import('../../src/input/inputState');
const { setPlayerPoint } = await import('../../src/game/playerPoint.js');
const { tickWorldClock, worldNow } = await import('../../src/game/worldClock.js');
const { castBuildRay } = await import('../../src/world/buildRay.js');
const { mineAtHit, creditBrokenBlock } = await import('../../src/world/mineAtHit.js');
const { placeAtHit } = await import('../../src/world/placeAtHit.js');
const { makeMissions } = await import('../../src/missions/missions.ts');
const { sitesHere } = await import('../../src/missions/ward.ts');
const { sceneStands } = await import('../../src/missions/solid.ts');
const { chunkOf, CHUNK_SIZE } = await import('../../src/world/chunkLayout.js');

export const S = () => useGameStore.getState();

const missions = makeMissions({ getState: S, setState: useGameStore.setState, methods: GameMethods, sites: sitesHere, mobs: () => [], remove: () => {}, now: worldNow });

/** Put `save` on the disk as its page left it. */
export function onDisk(save) {
  localStorage.clear();
  sessionStorage.clear();
  const { id, name, created_at, is_owner, saved_at, ...data } = structuredClone(save);
  worldSaves.writeWorld(id, { name, created_at, is_owner, ...(saved_at ? { saved_at } : {}) }, data);
}

/** A plain visit: what the title continues. Nothing of the page before it is left. */
export function boot() {
  useGameStore.setState(useGameStore.getInitialState(), true);
  sessionStorage.clear();
  return bootWorld({ store: useGameStore, session: sessionStorage, saves: worldSaves });
}
/** The save the page writes on its way out. */
export function leave() {
  if (!saveWorldInPlay(S)) throw new Error('SETUP: nothing in play to save');
}

export async function play(h) {
  await RAPIER.init();
  await loadTerrainWorker();
  const io = workerVerbIo({ onBroken: (payload) => creditBrokenBlock(payload) });
  const chunks = new Map();
  const mobs = [];
  const blows = [];
  h.world = new RAPIER.World({ x: 0, y: -30, z: 0 });
  h.camera = new THREE.PerspectiveCamera(75, 1, 0.1, 500);
  const clock = vi.spyOn(performance, 'now').mockImplementation(() => h.wall * 1000);

  // Terrain.jsx: the worker, its chunks as they come, and the ground they answer for.
  const mount = () => {
    for (const m of io.received.splice(0)) {
      if (m.type !== 'chunk_mesh') continue;
      const { cx, cz, positions, indices, treeShape } = m.payload;
      const old = chunks.get(`${cx}_${cz}`);
      if (old) h.world.removeRigidBody(old);
      const body = h.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(cx * CHUNK_SIZE, 0, cz * CHUNK_SIZE));
      if (indices.length) h.world.createCollider(RAPIER.ColliderDesc.trimesh(positions, indices), body);
      if (treeShape) h.world.createCollider(RAPIER.ColliderDesc.trimesh(treeShape.positions, treeShape.indices), body);
      chunks.set(`${cx}_${cz}`, body);
    }
  };
  const stream = ({ x, z }) => {
    let asked = false;
    for (const dx of [-8, 8]) for (const dz of [-8, 8]) {
      const cx = chunkOf(x + dx), cz = chunkOf(z + dz);
      if (chunks.has(`${cx}_${cz}`)) continue;
      io.post({ type: 'generate', payload: { cx, cz } });
      asked = true;
    }
    if (asked) { mount(); h.world.step(); }
  };
  io.post({ type: 'init', payload: { seed: S().worldSeed, ground: 'smooth' } });
  S().setTerrainWorker({ postMessage: io.post });
  useGameStore.setState({
    worldReloading: false, isSpawnChunkLoaded: true, worldDrawn: true, gameStarted: true, gameCamera: h.camera, playerRigidBodyRef: { current: null },
    getMobGroundLevel: raycastTop(RAPIER, h.world), getMobFloor: raycastFloor(RAPIER, h.world), spawnMob: () => null, playSpatialSound: () => {},
  });
  const edit = { post: io.post, editCells: io.editCells };
  Object.assign(GameMethods, {
    editCells: io.editCells,
    castBuildRay: () => castBuildRay(h.world, RAPIER, h.camera, undefined),
    terrainVerbs: { mine: (hit) => mineAtHit(hit, edit), place: (hit) => placeAtHit(hit, edit), open: () => {} },
    placedCells: { answered: (cx, cz) => chunks.has(`${cx}_${cz}`), unindexed: () => [] },
    checkMobsInMeleeCone: () => mobs,
    damageMob: (id, damage) => { blows.push(damage); return true; },
  });

  const start = S().resumeSpawn ?? { x: 0, y: 120, z: 0 };
  h.body = h.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(start.x, start.y, start.z));
  h.world.createCollider(RAPIER.ColliderDesc.capsule(0.5, 0.4), h.body);
  h.camera.position.copy(start);
  useGameStore.setState({ playerRigidBodyRef: { current: h.body } });
  GameMethods.mission = missions.door;
  missions.reset();
  const scenes = ['bell', 'mirror', 'tower'].map(sceneStands); // none is drawn here, and no load waits for one

  const quests = {};
  const Page = () => { Object.assign(quests, useQuestSystem()); return <Player isWorldBuilt />; };
  await act(async () => { render(<Page />); });
  act(() => setActive(true));

  const frame = () => {
    h.wall += 1 / 60;
    tickWorldClock(h.wall * 1000);
    stream(S().resumeSpawn ?? h.camera.position);
    const t = h.body.translation();
    useGameStore.setState({ playerPosition: { x: t.x, y: t.y + 0.67, z: t.z } });
    h.frame({ camera: h.camera, clock: { getElapsedTime: () => h.wall, elapsedTime: h.wall } }, 1 / 60);
    h.world.step();
  };
  const seconds = (s) => act(() => { for (let i = 0; i < s * 60; i++) frame(); });
  const look = (p) => { h.camera.lookAt(p.x, p.y, p.z); h.camera.updateMatrixWorld(); };
  /** A press where the player looks: the verb it became. */
  const press = (p, button) => {
    look(p);
    let verb;
    act(() => { verb = S().pressPrimary(button, 'mouse', performance.now()); });
    act(() => { S().releasePrimary('mouse', performance.now()); });
    mount();
    seconds(0.5);
    return verb;
  };

  let struck = 0;
  return {
    seconds, press, mobs, blows, quests, io,
    /** A blow for `n`, each from a monster of its own: one alone may strike only twice a second. */
    hurt: (n) => { act(() => { useGameStore.setState({ _spawnTime: 0 }); S().damagePlayer(n, 'zombie', null, `z${struck++}`); }); seconds(0.2); },
    rise: () => { act(() => { S().respawn(); setActive(true); }); seconds(0.1); }, // the death screen's button, and the click back in
    /** The door of the mission a fall was in, or null. */
    door: (fell) => missions.door.riseAt(fell),
    /** The player at `spot`, as the missions' own watch sees them. */
    goTo: (spot) => act(() => { const at = { y: h.body.translation().y, ...spot }; setPlayerPoint(at); useGameStore.setState({ playerPosition: at }); missions.tick(); }),
    body: () => { const { x, y, z } = h.body.translation(); return { x, y, z }; },
    pick: ({ x, y, z }) => { mineAtHit({ hitPoint: new THREE.Vector3(x + 0.5, y + 1, z + 0.5), normal: { x: 0, y: 1, z: 0 }, targetedX: x, targetedY: y, targetedZ: z, targetCoords: `${x}_${y}_${z}` }, edit); },
    leave() {
      cleanup(); resetInput(); clock.mockRestore();
      for (const gone of scenes) gone();
      for (const k of ['mission', 'editCells', 'castBuildRay', 'terrainVerbs', 'placedCells', 'checkMobsInMeleeCone', 'damageMob']) delete GameMethods[k];
      h.world.free();
    },
  };
}
