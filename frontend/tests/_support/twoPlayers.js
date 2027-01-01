// twoPlayers.js — a host and a friend in one process: two whole copies of the game (browserPage.js), brought together the way
// two people are. The host opens the world and reads out a code, the friend's page is opened on the invite, knocks and is
// let in, over the real service, session, link and codec. Then each side plays with the game's own verbs:
//
//   const { host, friend, seconds } = await twoPlayers();
//   host.give('Iron Sword'); friend.go({ x: 4, z: 0 }); friend.put(chest, 'Iron Sword'); await seconds(1);
//
// Both pages run the game's own systems each frame (mobs' spawning, AI, combat, loot, the clock, the missions, and the night
// with `night: true`). What is not here is what a browser draws and the Player's own loop: `go` puts a player somewhere and
// they stand there. The ground is the world's own shape, cell by cell, without its mesh; `land: true` adds the real terrain
// worker, for a test that digs.
import * as THREE from 'three';
import React from 'react';
import { afterAll } from 'vitest';
import { closeServer, makeSpace, makeStorage, native, openPage, R3F } from './browserPage.js';

const EYE = 1.57;
// R3F still makes a clock that three warns of, once for every root.
THREE.setConsoleFunction((type, message, ...more) => { if (!String(message).includes('THREE.Clock')) console[type]?.(message, ...more); });
afterAll(closeServer);

/** What a page of the game is made of, by the name the tests use. */
export const FILES = {
  store: '/src/store/useGameStore.tsx', session: '/src/net/session.ts', role: '/src/net/role.ts', players: '/src/net/players.ts', boot: '/src/net/boot.tsx',
  worldBoot: '/src/game/worldBoot.ts', saves: '/src/game/worldSaves.ts', input: '/src/input/inputState.ts', clock: '/src/game/worldClock.ts', deeds: '/src/game/playerDeeds.ts',
  ecs: '/src/ecs/world.ts', methods: '/src/GameMethods.ts', missions: '/src/missions/missions.ts', live: '/src/missions/live.ts', stamp: '/src/missions/stamp.ts', ward: '/src/missions/ward.ts', mirror: '/src/missions/mirror/run.ts',
  climate: '/src/world/climate.ts', height: '/src/world/heightAt.ts', chunks: '/src/world/chunkLayout.ts', edits: '/src/world/cellEdits.ts', mine: '/src/world/mineAtHit.ts', place: '/src/world/placeAtHit.ts',
  creatures: '/src/creatures/creatureLoader.ts', bus: '/src/game/eventBus.ts', states: '/src/powers/states.ts', powers: '/src/powers/deeds.ts', floors: '/src/game/mobFloor.ts', panels: '/src/ui/panelState.ts',
};
export const SYSTEMS = {
  WorldClockTicker: '/src/systems/WorldClockTicker.tsx', SpawnerSystem: '/src/systems/SpawnerSystem.tsx', AIWorkerSystem: '/src/systems/AIWorkerSystem.tsx',
  CombatSystem: '/src/systems/CombatSystem.tsx', XPOrbSystem: '/src/systems/XPOrbSystem.tsx', LootSystem: '/src/systems/LootSystem.tsx',
};
const nothing = () => {};

// The game is read and compiled while this file is imported, as every other test's is: that takes seconds, many on a busy
// machine, and a hook that made the first two players would be given up on after ten.
const first = await openPage(makeSpace());
await native(R3F);
for (const file of Object.values({ ...FILES, ...SYSTEMS })) await first.load(file);
first.crash();

async function mountSystems(page, camera) {
  const { createRoot, advance, act, extend, useFrame } = await native(R3F);
  extend(THREE);
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const { game } = page;
  const parts = await Promise.all(Object.entries(SYSTEMS).map(async ([name, file]) => (await page.load(file))[name]));
  const { SoundProvider } = await page.load('/src/audio/SoundManager.tsx');
  const { useDayNightClock } = await page.load('/src/game/useDayNightClock.ts');
  // What GameScene mounts with the friends' bodies (net/ui/CoopScene.jsx), at its own place in the frame.
  const Friends = () => { useFrame(() => { game.session.currentPlay()?.tick(); }, -9000); useDayNightClock({ isWorldBuilt: true }); return null; };
  const canvas = page.window.document.createElement('canvas');
  const root = createRoot(canvas);
  const gl = { domElement: canvas, shadowMap: {}, xr: null, setPixelRatio: nothing, getPixelRatio: () => 1, setSize: nothing, render: nothing, dispose: nothing };
  await act(async () => { await root.configure({ gl: () => gl, camera, frameloop: 'never', size: { width: 1, height: 1, top: 0, left: 0 } }); });
  let made;
  await act(async () => { made = root.render(React.createElement(SoundProvider, null, React.createElement(Friends), ...parts.map((C, i) => React.createElement(C, { key: i })))); });
  let t = 0;
  return (dt) => { t += dt; advance(t, true, made.getState()); };
}

/** The land of each seed as it was made, column by column: the same on every page, and dear to work out. */
const made = new Map();
/**
 * The ground as the game asks for it (the store's getMobFloor and getMobGroundLevel), read off the cells: the land's own
 * height, a mission's rooms and what players built. The mesh over those cells is not here, so a slope is a stair.
 */
function groundOf({ store, stamp, climate, height, floors }) {
  let columns = new Map(), blocks = null, noise = null, rev = 0;
  /** The columns kept are the ground's as it is now. */
  const upToDate = () => {
    const now = store.useGameStore.getState().worldBlocks;
    if (blocks !== now || noise !== climate.climateNoise()) { columns = new Map(); blocks = now; noise = climate.climateNoise(); rev += 1; }
  };
  const natural = (x, z) => {
    const key = `${climate.getClimateSeed()} ${x} ${z}`;
    let cells = made.get(key);
    if (!cells) {
      const { surfaceY } = climate.surfaceBlockAt(x, z), land = height.landBeforeMissions(noise);
      made.set(key, (cells = Uint8Array.from({ length: 256 }, (_, y) => { const of = stamp.madeAt(noise, land, x, y, z); return (of ? of !== 'air' : y <= surfaceY) ? 1 : 0; })));
    }
    return cells;
  };
  /** A column: whether each cell is solid, bottom first, and its faces from the sky down (game/mobFloor.js floorInColumn). */
  const column = (px, pz) => {
    const x = Math.floor(px), z = Math.floor(pz);
    upToDate();
    const key = (x + 1e6) * 4e6 + z;
    let c = columns.get(key);
    if (!c) {
      const cells = natural(x, z).slice(), faces = [];
      for (let y = 254; y >= 0; y--) {
        const put = blocks.size ? blocks.get(`${x}_${y}_${z}`) : undefined;
        if (put !== undefined) cells[y] = put > 0 ? 1 : 0;
        if (cells[y] !== cells[y + 1]) faces.push(y + 1);
      }
      columns.set(key, (c = { cells, faces }));
    }
    return c;
  };
  return { solid: (x, y, z) => column(x, z).cells[y] === 1, floor: (x, z, feet, clearance, reach) => floors.floorInColumn(column(x, z).faces, feet, clearance, reach), top: (x, z) => column(x, z).faces[0] ?? null, rev: () => { upToDate(); return rev; } };
}

/** From the title to standing in the world, as App and its scene do it. */
export async function start(page, { land, night }) {
  const { game } = page;
  const store = game.store.useGameStore, S = store.getState;
  const camera = new THREE.PerspectiveCamera(75, 1, 0.1, 500);
  page.camera = camera;
  const at = S().resumeSpawn ?? { x: 0, y: 0, z: 0 };
  const ground = page.ground = groundOf(game);
  // The Player's body, as far as anything outside its loop asks: the camera is its eye.
  const feet = () => ({ x: camera.position.x, y: camera.position.y - EYE + 0.9, z: camera.position.z });
  page.body = { translation: feet, nextTranslation: feet, setTranslation: (p) => { camera.position.set(p.x, p.y - 0.9 + EYE, p.z); }, applyImpulse: nothing, numColliders: () => 0 };
  store.setState({
    gameCamera: camera, playerRigidBodyRef: { current: page.body }, getMobFloor: ground.floor, getMobGroundLevel: ground.top, getGroundRev: ground.rev,
    playSpatialSound: (name, where) => page.sounds.push([name, where]), addNotification: (key, kind) => page.notices.push([key, kind]), triggerCameraShake: nothing,
  });
  page.go({ x: at.x, z: at.z, y: S().resumeSpawn ? at.y - 0.9 : ground.top(at.x, at.z) });
  store.setState({ resumeSpawn: null }); // stood there, as player/place.ts says it
  if (land) {
    const w = new page.window.Worker('/src/world/terrain.worker.ts');
    await w.ready;
    page.heard = [];
    const edits = game.edits.createCellEdits((m) => w.postMessage(m), { onBroken: (b) => game.mine.creditBrokenBlock(b) });
    w.onmessage = ({ data }) => { if (data.type === 'chunk_mesh') page.heard.push(`${data.payload.cx}_${data.payload.cz}`); edits.heard(data); };
    w.postMessage({ type: 'init', payload: { seed: S().worldSeed, ground: 'smooth' } });
    S().setTerrainWorker(w);
    page.edits = edits;
  }
  page.step = await mountSystems(page, camera);
  await Promise.all(page.workers.map((w) => w.ready));
  game.missions.installMissions();
  if (night) (await page.load('/src/night/night.ts')).installNight();
  S().markGameStarted();
  game.input.setActive(true);
  game.session.comeBack(); // the friends' layer's first two words (net/ui/CoopLayer.tsx)
  game.session.arrive();
  const look = new THREE.Vector3();
  page.frame = (dt) => {
    page.step(dt);
    const run = game.live.missionRuns()[S().missionHere];
    run?.before?.({ camera, world: { propagateModifiedBodyPositionsToColliders: nothing }, body: page.body });
    run?.frame?.(dt, { x: camera.position.x, y: camera.position.y - EYE, z: camera.position.z }, camera.getWorldDirection(look));
  };
}

async function openGame(space, opts, more = {}) {
  const page = await space.hold(openPage(space, more));
  page.sounds = [];
  page.notices = [];
  page.go = ({ x, y = null, z }) => {
    page.camera.position.set(x, (y ?? page.ground.top(x, z)) + EYE, z);
    // To the metre, as systems/PositionTracker.jsx keeps it.
    page.game.store.useGameStore.getState().setPlayerPosition({ x: Math.round(x), y: Math.round(page.camera.position.y), z: Math.round(z) });
  };
  page.game = {};
  for (const [k, file] of Object.entries(FILES)) page.game[k] = await space.hold(page.load(file));
  const { store, worldBoot, saves } = page.game;
  if (!more.search) {
    worldBoot.bootWorld({ store: store.useGameStore, session: page.tab, saves });
    await start(page, opts);
  }
  return page;
}

/** One player and their computer: the page changes when they reload, the storage stays. */
export function player(name, space, opts, disk = makeStorage()) {
  const me = {
    name, page: null, disk,
    get game() { return me.page.game; },
    get store() { return me.page.game.store.useGameStore; },
    S: () => me.store.getState(),
    coop: () => me.game.session.useCoop.getState(),
    /** The others as this player sees them. */
    friends: () => me.game.session.currentPlay()?.friends ?? [],
    act: (what, args) => me.game.role.act(what, args),
    at: () => me.game.players.me(),

    /** Stand at (x, z), on the ground or with the feet at y. */
    go(p) { me.page.go(p); return me; },
    look(p) { me.page.camera.lookAt(p.x, p.y, p.z); me.page.camera.updateMatrixWorld(); return me; },

    mobs: () => me.game.ecs.mobsQuery.entities.filter((e) => e.health > 0 && !e.dyingUntil && !e.isStatic),
    mob: (id) => me.mobs().find((e) => e.id === id),
    spawn: (type, x, z, tag = {}) => me.S().spawnMob(x, z, type, null, { tag }),
    hit: (mob, damage = 20, type = 'physical') => me.game.methods.GameMethods.damageMob(mob.id ?? mob, damage, type, 'player'),
    mission: (id) => me.game.live.missionRuns()[id],
    ring: () => me.game.methods.GameMethods.mission.ring,

    bag: () => me.S().inventory.blocks,
    give(item, n = 1) { me.S().addToInventory(item, n); return me; },
    chest: (key) => me.S().chests.get(key)?.inventory ?? null,
    put: (key, item, n = 1) => me.S().transferItem(key, item, n, 'to_chest'),
    take: (key, item, n = 1) => me.S().transferItem(key, item, n, 'from_chest'),

    /** The pick and the block in hand at a cell, by the same code a click runs. Needs `land`. */
    dig: (x, y, z) => me.game.mine.mineAtHit(hitOn(x, y, z), { post: (m) => me.S().terrainWorker.postMessage(m), editCells: me.page.edits.request }),
    build(block, x, y, z) { me.store.setState({ selectedBlock: block }); return me.game.place.placeAtHit(hitOn(x, y - 1, z, [0, 1, 0]), { editCells: me.page.edits.request }); },
    solid: (x, y, z) => me.page.ground.solid(x, y, z),

    pause() { me.game.input.setActive(false); me.store.setState({ showInventory: true }); return me; },
    /** Whatever panel is up goes, and the game has the input again. */
    resume() { me.store.setState(Object.fromEntries(me.game.panels.PANEL_FLAGS.map((f) => [f, false]))); me.game.input.setActive(true); return me; },
    hide() { me.page.hide(); return me; },
    show() { me.page.show(); return me; },
    save: () => me.S().saveActiveWorld({ x: me.page.camera.position.x, y: me.page.camera.position.y, z: me.page.camera.position.z }),
  };
  me.open = async (more) => { me.page = await openGame(space, opts, { disk, tab: me.page?.tab, ...more }); };
  return me;
}
/** What the build ray says of a click on a cell's face. */
const hitOn = (x, y, z, [nx, ny, nz] = [0, 1, 0]) => ({
  targetedX: x, targetedY: y, targetedZ: z, targetCoords: `${x}_${y}_${z}`, normal: { x: nx, y: ny, z: nz }, direction: new THREE.Vector3(-nx, -ny, -nz),
  hitPoint: new THREE.Vector3(x + 0.5 + nx * 0.5, y + 0.5 + ny * 0.5, z + 0.5 + nz * 0.5), toi: 2,
});

/**
 * @param {object} [o]
 * @param {number} [o.delay] ms each way between them   @param {number} [o.loss] the share of packets lost
 * @param {boolean} [o.land] the terrain worker too      @param {boolean} [o.night] the night's chunk too
 * @param {(host: object) => void} [o.before] what the host does alone, before the world is opened
 * @param {object} [o.world] what the host's store starts with, past the start of a new game
 */
export async function twoPlayers({ delay = 40, loss = 0, seed = 1, land = false, night = false, before = nothing, world = {} } = {}) {
  const space = makeSpace({ seed, delay, loss });
  const host = player('host', space, { land, night }), friend = player('friend', space, { land, night });
  Object.assign(host, { other: friend });
  Object.assign(friend, { other: host });
  const seconds = (s, onFrame) => space.run(s * 1000, onFrame);

  await host.open();
  // A day with the Hearth lit, so nothing but the test decides what comes.
  host.store.setState({ hearthLit: true, ...world });
  await before(host);
  await seconds(0.1);

  /** The host opens the world, if it is not open. */
  const openWorld = async () => {
    if (host.coop().role !== 'host') host.game.session.openWorld();
    for (let i = 0; i < 40 && host.coop().status !== 'open'; i++) await seconds(0.1);
    if (host.coop().status !== 'open') throw new Error(`the world did not open: ${JSON.stringify(host.coop())}`);
  };
  /** The friend's page on an invite (or `who`'s, another tab of the friend's): `knock` presses the button, and `playing` is the world they step into, once they are let in. */
  const openInvite = async (search, who = friend) => {
    if (who.page && !who.page.closed) who.page.close();
    await who.open({ search });
    const invite = { playing: null, knock: nothing };
    who.page.game.boot.joinFromInvite({ render: (el) => { invite.knock = el.props.onJoin; } }, new URLSearchParams(search).get('join'), { play: () => { invite.playing = space.hold(start(who.page, { land, night })); }, home: nothing });
    return invite;
  };
  /** The friend opens the invite, knocks, and is let in; in play when it answers. */
  const join = async () => {
    await openWorld();
    const invite = await openInvite(`?join=${host.coop().code}`);
    const asked = friend.coop().status === 'idle' ? invite.knock() : null; // one whose host had gone knocks by itself
    for (let i = 0; i < 300 && !(invite.playing && friend.coop().status === 'playing' && host.friends().some((f) => f.here && f.seen)); i++) {
      await seconds(0.1);
      for (const r of host.coop().requests) host.game.session.letIn(r.id);
    }
    await asked;
    await invite.playing;
    if (friend.coop().status !== 'playing') throw new Error(`the friend did not get in: ${friend.coop().status}, ${friend.coop().problem}`);
    // Nobody is hurt in the five seconds after they arrive (the store's damagePlayer).
    await seconds(0.5);
  };
  await join();

  return {
    host, friend, both: [host, friend], space, wire: space.wire, seconds, join, openInvite,
    /** Until `ok` holds, or `limit` seconds have gone: whether it does. */
    async until(ok, limit = 5) { for (let i = 0; i < limit * 10 && !ok(); i++) await seconds(0.1); return !!ok(); },
    /** Reload a player's page. The host's world opens again by itself; the friend's page is loaded again here only by `join` or `openInvite`. */
    async reload(who) {
      who.save();
      who.page.close();
      await seconds(0.3);
      if (who === host) await host.open(); else await join();
    },
    end() { for (const p of [...space.pages]) p.crash(); },
  };
}
