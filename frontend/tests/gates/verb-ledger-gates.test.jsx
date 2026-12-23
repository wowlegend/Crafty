// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import React, { Suspense } from 'react';
import * as THREE from 'three';

// These cases pin a roll through Math.random; the game draws from its seeded streams (src/game/simRandom.js),
// so route those streams back to Math.random here.
vi.mock('../../src/game/simRandom.js', () => ({ simStream: () => () => Math.random(), simSeed: () => 0, pinSimRolls: () => {} }));

/**
 * THE VERB LEDGER: every player verb pays, counts and sounds what the world's owner says it did, not what the click asked.
 *
 * The terrain worker owns the voxels; a click only asks. Paid at the click, a mine clicked twice before the worker
 * answered (the trimesh is rebuilt a few milliseconds later, so the second ray meets the old face) played the break sound
 * twice and counted twice toward Miner and Deep Digger for one block (registry AUDIT:numeric:mine-credit-paid-by-click-
 * not-break); an empty chest mined came back as one wood, not the chest the Forge sold for eight
 * (AUDIT:numeric:empty-chest-pickup-returns-wood); the dragon's smash, which no player asks for, paid its blocks into the
 * bag, aimed at the air above the ground and took a chest's wood (AUDIT:numeric:dragon-crater-pays-player-and-aims-at-air);
 * and for the 2 s debris tumbles, its dynamic bodies caught the build ray, so the next click mined the empty cell they lay
 * in (AUDIT:verbs:debris-colliders-catch-mine-rays).
 *
 * Mounted: the real MinecraftWorld (world/Terrain.jsx) through R3F's own reconciler under the real <Physics> of
 * @react-three/rapier 2.2 (its ESM build, so it shares the reconciler), with the real BlockParticleSystem, the real
 * castBuildRay, castWorldRay, ground probe and target outline, the real mine and place verbs, and the real quest hook. The
 * real terrain worker runs in this process; its replies are delivered when the test pumps them, so a click before the pump
 * is a click inside the window between the click and the worker's answer. Clicks are routed by the real verb router as
 * Components.jsx performVerb routes them with no mob in reach. Each row compares what the player got against what the
 * worker reported in the same run:
 *  - a mine clicked twice before the worker answers is one break: one block, one count, one sound, heard at the block;
 *  - every block the hotbar holds and every good the Forge sells, placed and mined, comes back as itself;
 *  - the dragon's smash breaks only blocks (never the air above them, never a chest) and pays, counts and sounds nothing;
 *  - for 120 frames of debris over the aimed cell, the build ray, the outline, the anvil ray and the ground probe all see
 *    the terrain, while a ray that does not exclude dynamic bodies sees the debris (the instrument's presence check);
 *  - before the world steps again, the next click's build ray and the outline meet a cell just placed, while the world's
 *    own query still meets the ground behind it (Terrain.jsx hands world/buildRay.js placedCells.unindexed()).
 *
 * WHAT THIS DOES NOT CHECK: the Player loop's own queries (the ledge vault's rays and the controller's sweep:
 * tests/gates/player-debris-gates.test.jsx), a real browser's worker timing (the window is made by the pump), the Delete
 * Tool's batched removal (tests/gates/terrain-quest-callback-gates.test.js), and sound mixing.
 *
 * Mutation-Proof: see the commit trailer.
 */

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
vi.mock('@react-three/rapier', () => import('@react-three/rapier/dist/react-three-rapier.esm.js'));
vi.mock('@react-three/drei', () => import('@react-three/drei/index.js'));
const H = vi.hoisted(() => ({ live: null, inbox: [], breaks: [], places: 0, rapier: null, remount: null }));
vi.mock('../../src/world/terrain.worker.js?worker', () => ({
  default: class FakeTerrainWorker {
    constructor() { H.live = this; this.listeners = new Set(); }
    postMessage(m) { H.inbox.push(m); }
    addEventListener(t, fn) { if (t === 'message') this.listeners.add(fn); }
    removeEventListener(t, fn) { this.listeners.delete(fn); }
    terminate() {}
  },
}));
vi.mock('../../src/SoundManager', () => ({
  useGameSounds: () => ({ playBlockPlace: () => { H.places++; }, playBlockBreak: (pos) => { H.breaks.push(pos); } }),
}));
vi.mock('../../src/render/TreeField.jsx', () => ({ default: () => null }));
vi.mock('../../src/render/Meadow.jsx', () => ({ MeadowChunk: () => null, MeadowDriver: () => null }));
vi.mock('../../src/render/HubRender', () => ({ HubRender: () => null }));

// The worker answers through `self`, so `self` is its stand-in only while it runs (Rapier's glue reads `performance` there).
const replies = [];
let workerOnMessage = null;
const workerSelf = {
  postMessage: (m) => replies.push(m),
  set onmessage(fn) { workerOnMessage = fn; }, get onmessage() { return workerOnMessage; },
  performance: globalThis.performance,
};
function asWorker(fn) {
  const prev = Object.getOwnPropertyDescriptor(globalThis, 'self');
  Object.defineProperty(globalThis, 'self', { value: workerSelf, configurable: true, writable: true });
  try { return fn(); } finally { if (prev) Object.defineProperty(globalThis, 'self', prev); else delete globalThis.self; }
}

// One chunk is streamed; the rest of the streamer's requests are dropped.
const CX = 3, CZ = -2;
// A row steps the real Physics for hundreds of frames (about 3 s here); a shared CI runner gets the room to do it.
const ROW_MS = 60000;
let act, r, GameMethods, store, S, routeMouseVerb, HOTBAR_BLOCKS, GOODS, destroyVoxelsInRadius, setActive, blockForId, RAPIER;
let mineTarget;

// The debris' bursts and the smash's order are drawn from Math.random: seeded, so every run plays the same session.
function mulberry32(a) {
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

beforeAll(async () => {
  vi.spyOn(Math, 'random').mockImplementation(mulberry32(31));
  const prev = Object.getOwnPropertyDescriptor(globalThis, 'self');
  Object.defineProperty(globalThis, 'self', { value: workerSelf, configurable: true, writable: true });
  try { await import('../../src/world/terrain.worker.js'); } finally { if (prev) Object.defineProperty(globalThis, 'self', prev); else delete globalThis.self; }
  ({ act } = await import('@react-three/fiber'));
  const { Physics, useRapier } = await import('@react-three/rapier');
  ({ GameMethods } = await import('../../src/GameMethods'));
  ({ useGameStore: store } = await import('../../src/store/useGameStore.jsx'));
  S = () => store.getState();
  ({ blockForId } = await import('../../src/world/blockIds.js'));
  ({ routeMouseVerb } = await import('../../src/input/verbRouter.js'));
  ({ HOTBAR_BLOCKS } = await import('../../src/world/Blocks.js'));
  ({ GOODS } = await import('../../src/game/forge.js'));
  ({ destroyVoxelsInRadius } = await import('../../src/world/bossSmash.js'));
  ({ mineTarget } = await import('../../src/world/buildTarget.js'));
  ({ setActive } = await import('../../src/input/inputState.js'));
  const { MinecraftWorld } = await import('../../src/world/Terrain.jsx');
  const { useQuestSystem } = await import('../../src/QuestSystem.jsx');
  const { mountR3F } = await import('./_r3f.jsx');
  function RapierProbe() { H.rapier = useRapier(); return null; }
  function QuestProbe() { useQuestSystem(); return null; }
  // The world can be mounted again inside the same Physics and over the same worker (a new key), as App remounts it.
  function World() { const [k, setK] = React.useState(0); H.remount = () => setK((n) => n + 1); return <MinecraftWorld key={k} />; }
  store.setState({ addNotification: () => {} });
  r = await mountR3F(
    <Suspense fallback={null}>
      <Physics gravity={[0, -30, 0]}><RapierProbe /><World /></Physics>
      <QuestProbe />
    </Suspense>,
  );
  for (let i = 0; i < 3000 && !(typeof GameMethods.castBuildRay === 'function' && H.rapier); i++) {
    await act(async () => { await new Promise((res) => setTimeout(res, 10)); });
  }
  expect(typeof GameMethods.castBuildRay, 'SETUP: MinecraftWorld did not register its build ray').toBe('function');
  expect(typeof S().onBlockBreak, 'SETUP: the quest hook did not register onBlockBreak').toBe('function');
  RAPIER = H.rapier.rapier;
  H.live.postMessage({ type: 'generate', payload: { cx: CX, cz: CZ } });
  await pump();
  await r.step(20); // ground this far from the player becomes solid one chunk at a time
  expect(topAt(CX * 16 + 8, CZ * 16 + 8), 'SETUP: the chunk\'s trimesh is not in the world').not.toBeNull();
  SITES = openColumns(5);
  expect(SITES.length, 'SETUP: the chunk has fewer than five open columns four apart').toBe(5);
}, 60000);
afterAll(async () => { setActive(false); await r?.unmount(); vi.restoreAllMocks(); });

/** False for the streamer's mesh requests for other chunks: the test never delivers them, and never counts them. */
const forThisChunk = (m) => !(m.type === 'generate' && !(m.payload.cx === CX && m.payload.cz === CZ));
/** The worker's queued messages, delivered in order, each reply dispatched to every listener inside act. */
async function pump() {
  const out = [];
  while (H.inbox.length) {
    const m = H.inbox.shift();
    if (!forThisChunk(m)) continue;
    const rs = asWorker(() => { workerOnMessage({ data: m }); return replies.splice(0); });
    out.push(...rs);
    await act(async () => { for (const rep of rs) for (const fn of [...H.live.listeners]) fn({ data: rep }); });
  }
  return out;
}
/** The worker's queued messages up to the first that `stop` names, delivered as pump() delivers them; the rest stay queued. */
async function pumpUntil(stop) {
  const out = [];
  while (H.inbox.length && !stop(H.inbox[0])) {
    const m = H.inbox.shift();
    if (!forThisChunk(m)) continue;
    const rs = asWorker(() => { workerOnMessage({ data: m }); return replies.splice(0); });
    out.push(...rs);
    await act(async () => { for (const rep of rs) for (const fn of [...H.live.listeners]) fn({ data: rep }); });
  }
  return out;
}
/** The world's answer, then a step so the rebuilt trimesh is in the broad phase. */
async function land() { const rs = await pump(); await r.step(1); return rs; }

const world = () => H.rapier.world;
/** The top face of column (x, z), from the fixed colliders only, so this instrument never sees debris. */
function topAt(x, z) {
  const hit = world().castRay(new RAPIER.Ray({ x: x + 0.5, y: 250, z: z + 0.5 }, { x: 0, y: -1, z: 0 }), 300, true,
    RAPIER.QueryFilterFlags.ONLY_FIXED);
  return hit ? Math.round(250 - hit.timeOfImpact) : null;
}
/** The terrain's own height at (x, z) exactly, from the fixed colliders only: a top face on cube ground, the surface on
 *  smooth ground, where it is no whole number. */
function surfaceAt(x, z) {
  const hit = world().castRay(new RAPIER.Ray({ x, y: 250, z }, { x: 0, y: -1, z: 0 }), 300, true, RAPIER.QueryFilterFlags.ONLY_FIXED);
  return hit ? 250 - hit.timeOfImpact : null;
}
/** The cell the camera's ray takes with no debris in the world: the fixed colliders' hit, read by the mine's own rule. */
function terrainCellAhead() {
  const dir = new THREE.Vector3();
  camera().getWorldDirection(dir);
  const hit = world().castRayAndGetNormal(new RAPIER.Ray(camera().position, dir), 8, true, RAPIER.QueryFilterFlags.ONLY_FIXED);
  if (!hit) return null;
  const at = camera().position.clone().addScaledVector(dir, hit.timeOfImpact);
  const { x, y, z } = mineTarget(at, dir.clone().multiplyScalar(hit.timeOfImpact), S(), hit.normal);
  return `${x}_${y}_${z}`;
}
const camera = () => r.three().camera;
function aim(eye, at) {
  camera().position.set(...eye);
  camera().lookAt(...at);
  camera().updateMatrixWorld(true);
}
/** One click as Components.jsx performVerb makes it with no mob in reach: the build ray, the router, the verb. */
async function click(button) {
  let hit, verb;
  await act(async () => {
    hit = GameMethods.castBuildRay();
    verb = routeMouseVerb(button, {
      held: false, meleeHit: false, aimedMobDist: Infinity,
      terrainDist: hit ? hit.toi : Infinity, chestTargeted: !!hit?.chestTargeted, chestHasItems: !!hit?.chestHasItems,
    });
    if (verb === 'mine') GameMethods.terrainVerbs.mine(hit);
    else if (verb === 'place') GameMethods.terrainVerbs.place(hit);
  });
  return { verb, cell: hit ? hit.targetCoords : null };
}
const read = () => ({
  bag: { ...S().inventory.blocks },
  broken: S().questState?.stats?.blocks_broken ?? 0,
  placed: S().questState?.stats?.blocks_placed ?? 0,
  sounds: H.breaks.length,
});
const bagDelta = (a, b) => Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])]
  .map((k) => [k, (b[k] || 0) - (a[k] || 0)]).filter(([, d]) => d !== 0));
const brokenIn = (rs) => rs.filter((m) => m.type === 'block_broken');
/** The centre of the block a cell key "x_y_z" names: where that block's break is to be heard. */
const centreOf = (cell) => { const [x, y, z] = cell.split('_').map(Number); return { x: x + 0.5, y: y + 0.5, z: z + 0.5 }; };
const cellOf = (m) => `${m.payload.x}_${m.payload.y}_${m.payload.z}`;

/** Columns in the chunk whose eight neighbours are no higher, at least four apart, so each row works on ground no other
 *  row has touched and a camera just above sees the top face. Chosen before any row edits the chunk. */
let SITES;
function openColumns(n) {
  const out = [];
  for (let x = CX * 16 + 2; x < CX * 16 + 14; x++) for (let z = CZ * 16 + 2; z < CZ * 16 + 14; z++) {
    if (out.some((o) => Math.max(Math.abs(o.x - x), Math.abs(o.z - z)) < 4)) continue;
    const t = topAt(x, z);
    let open = t != null;
    for (let dx = -1; dx <= 1 && open; dx++) for (let dz = -1; dz <= 1; dz++) if (topAt(x + dx, z + dz) > t) open = false;
    if (open) out.push({ x, z });
    if (out.length === n) return out;
  }
  return out;
}
// From above and a little behind, so the build ray meets the top face near its centre.
const aimAtTop = (c) => { const t = topAt(c.x, c.z); aim([c.x + 0.5, t + 2.5, c.z + 0.2], [c.x + 0.5, t, c.z + 0.5]); return t; };
const aimAtBlock = (c, y) => aim([c.x + 0.5, y + 3.5, c.z + 0.2], [c.x + 0.5, y + 1, c.z + 0.5]);

describe('a mine pays, counts and sounds the block the worker broke', () => {
  it('two clicks before the worker answers are one break: one block, one Miner count, one sound', async () => {
    const c = SITES[0];
    const top = aimAtTop(c);
    const b0 = read();
    const first = await click(0);
    const second = await click(0);
    expect([first.verb, second.verb], 'SETUP: a click on the ground did not route to mine').toEqual(['mine', 'mine']);
    expect(second.cell, 'SETUP: the second click did not land inside the window (it aimed at another cell)').toBe(first.cell);
    const rs = await land();
    const b1 = read();
    expect(brokenIn(rs).length, 'SETUP: the worker did not break exactly one block for the two clicks').toBe(1);
    const block = brokenIn(rs)[0].payload.blockType;
    expect({ broken: b1.broken - b0.broken, sounds: b1.sounds - b0.sounds, bag: bagDelta(b0.bag, b1.bag) },
      `two clicks on one block counted or sounded more than the one block the worker broke (top ${top})`)
      .toEqual({ broken: 1, sounds: 1, bag: { [blockForId(block)]: 1 } });
    // Heard where the block was: the cell the worker emptied is the one the click aimed at, and the one sound is at its centre.
    expect(cellOf(brokenIn(rs)[0]), 'SETUP: the worker did not break the cell the click aimed at').toBe(first.cell);
    expect(H.breaks.at(-1), 'the break sound did not play at the block the worker broke').toEqual(centreOf(first.cell));

    // The control: once the answer has landed and the debris has gone (2 s), a click takes the next block and is paid.
    await r.step(125);
    const third = await click(0);
    expect(third.cell, 'SETUP: the rebuilt trimesh did not move the ray to the next block').not.toBe(first.cell);
    const rs3 = await land();
    const b2 = read();
    expect(brokenIn(rs3).length, 'SETUP: the control click broke nothing').toBe(1);
    expect({ broken: b2.broken - b1.broken, sounds: b2.sounds - b1.sounds }, 'a real break was not counted and heard once')
      .toEqual({ broken: 1, sounds: 1 });
    expect(cellOf(brokenIn(rs3)[0]), 'SETUP: the worker did not break the cell the control click aimed at').toBe(third.cell);
    expect(H.breaks.at(-1), 'the control break sound did not play at the block the worker broke').toEqual(centreOf(third.cell));
  }, ROW_MS);

  it('every hotbar block and every Forge good, placed and mined, comes back as itself', async () => {
    const c = SITES[1];
    const kinds = [...new Set([...HOTBAR_BLOCKS, ...GOODS.map((g) => g.give)])];
    const out = {};
    for (const kind of kinds) {
      store.setState((s) => ({ selectedBlock: kind, buildingMode: 'single', buildSize: 1,
        inventory: { ...s.inventory, blocks: { ...s.inventory.blocks, [kind]: (s.inventory.blocks[kind] || 0) + 1 } } }));
      const top = aimAtTop(c);
      const b0 = read();
      const place = await click(2);
      await land();
      const placedKey = `${c.x}_${top}_${c.z}`;
      aimAtBlock(c, top);
      const mine = await click(0);
      const rs = await land();
      // The mine's debris lives 2 s (120 frames): the next kind is placed once it is gone, so this row reads identity alone.
      await r.step(125);
      const b1 = read();
      out[kind] = {
        routed: `${place.verb}/${mine.verb}`, onPlaced: mine.cell === placedKey, cells: `${placedKey} ${mine.cell}`, broke: brokenIn(rs).length,
        net: bagDelta(b0.bag, b1.bag), counted: b1.broken - b0.broken, heard: b1.sounds - b0.sounds,
      };
    }
    expect(Object.keys(out).length, 'SETUP: the kinds round-tripped').toBe(9);
    const setup = Object.entries(out).filter(([, v]) => v.routed !== 'place/mine' || !v.onPlaced || v.broke !== 1);
    expect(setup, 'SETUP: a kind was not placed and then mined at the cell it was placed in').toEqual([]);
    const wrong = Object.entries(out).filter(([, v]) => Object.keys(v.net).length || v.counted !== 1 || v.heard !== 1);
    expect(wrong, 'a block placed and mined did not come back as itself, counted and heard once').toEqual([]);
  }, ROW_MS);
});

describe('the dragon\'s smash is a hazard: it breaks the ground under it and pays nobody', () => {
  it('breaks only solid blocks, never a chest, and pays, counts and sounds nothing', async () => {
    const c = SITES[2];
    // A chest the player placed on the next column, inside the strike.
    const chestAt = { x: c.x + 1, z: c.z };
    store.setState((s) => ({ selectedBlock: 'chest', buildingMode: 'single', buildSize: 1,
      inventory: { ...s.inventory, blocks: { ...s.inventory.blocks, chest: 1 } } }));
    const chestTop = aimAtTop(chestAt);
    await click(2);
    await land();
    const chestKey = `${chestAt.x}_${chestTop}_${chestAt.z}`;
    expect(S().chests.has(chestKey), 'SETUP: the chest was not placed').toBe(true);

    const top = topAt(c.x, c.z);
    const b0 = read();
    H.inbox.length = 0;
    await act(async () => { destroyVoxelsInRadius(new THREE.Vector3(c.x + 0.5, top, c.z + 0.5), 2.5, 999); });
    const sent = H.inbox.filter((m) => m.type === 'update_block')
      .map((m) => `${m.payload.cx * 16 + m.payload.x}_${m.payload.y}_${m.payload.cz * 16 + m.payload.z}`);
    const rs = await land();
    const b1 = read();
    expect(sent.length, 'SETUP: the smash broke nothing').toBeGreaterThanOrEqual(9);
    expect(brokenIn(rs).length, `the smash aimed at cells holding no block (${sent.length} sent)`).toBe(sent.length);
    expect(sent.includes(chestKey), 'the smash took a chest\'s cell').toBe(false);
    expect({ chest: S().chests.has(chestKey), chestTop: topAt(chestAt.x, chestAt.z) }, 'the chest did not survive the smash')
      .toEqual({ chest: true, chestTop: chestTop + 1 });
    expect({ bag: bagDelta(b0.bag, b1.bag), broken: b1.broken - b0.broken, sounds: b1.sounds - b0.sounds },
      'the smash paid, counted or sounded a break').toEqual({ bag: {}, broken: 0, sounds: 0 });
  }, ROW_MS);
});

describe('the debris a mine bursts is not the world: 120 frames of it under the aim', () => {
  it('the build ray, the outline, the anvil ray and the ground probe see the terrain under a live cube', async () => {
    const c = SITES[3];
    const top = aimAtTop(c);
    await click(0);
    const rs = await pump();
    expect(brokenIn(rs).length, 'SETUP: the mine broke nothing, so no debris burst').toBe(1);
    expect(topAt(c.x, c.z), 'SETUP: the mined column did not drop a block').toBe(top - 1);
    setActive(true);
    const outline = [];
    r.three().scene.traverse((o) => { if (o.isLineSegments) outline.push(o); });
    expect(outline.length, 'SETUP: the target outline is not in the scene').toBe(1);
    const every = { frames: 0, aimed: 0, debrisSeen: 0, build: 0, outline: 0, anvil: 0, ground: 0 };
    const wrong = [];
    for (let f = 0; f < 120; f++) {
      await r.step(1);
      every.frames++;
      // Each frame, from just over a cube not parked (in flight or at rest, asleep or not) that lies over ground in reach,
      // aimed through its centre at the ground under it: the lowest such cube.
      let pick = null;
      world().forEachRigidBody((b) => {
        if (!b.isDynamic()) return;
        const p = b.translation();
        const fx = p.x - Math.floor(p.x), fz = p.z - Math.floor(p.z);
        if (fx < 0.02 || fx > 0.98 || fz < 0.02 || fz > 0.98) return; // on a column's edge the cell under it is a toss-up
        const ground = surfaceAt(p.x, p.z);
        if (ground == null || p.y < ground || p.y - ground > 5) return;
        if (!pick || p.y < pick.p.y) pick = { p, ground };
      });
      if (!pick) continue;
      const { p, ground } = pick;
      every.aimed++;
      aim([p.x, p.y + 1.5, p.z - 0.05], [p.x, ground, p.z]);
      const dir = new THREE.Vector3();
      camera().getWorldDirection(dir);
      const seen = world().castRay(new RAPIER.Ray(camera().position, dir), 8, true);
      if (seen && seen.collider.parent()?.isDynamic()) every.debrisSeen++;
      const terrainCell = terrainCellAhead();
      const h = GameMethods.castBuildRay();
      if (h?.targetCoords === terrainCell) every.build++; else wrong.push(`f${f} build ${h?.targetCoords} not ${terrainCell}`);
      // Frames of no time, so the world does not move: one from a metre up, then one from this pose. The outline recasts at
      // 20 Hz or when the camera moves a few centimetres, so the move there and back makes it cast from this very pose.
      const pose = camera().position.clone();
      camera().position.y += 1;
      camera().updateMatrixWorld(true);
      await r.step(1, 0);
      camera().position.copy(pose);
      camera().updateMatrixWorld(true);
      await r.step(1, 0);
      const o = outline[0].position;
      if (`${o.x - 0.5}_${o.y - 0.5}_${o.z - 0.5}` === terrainCell) every.outline++; else wrong.push(`f${f} outline ${o.x},${o.y},${o.z}`);
      const down = GameMethods.castWorldRay({ x: p.x, y: p.y + 1, z: p.z }, { x: 0, y: -1, z: 0 }, 8);
      if (down && Math.abs(down.toi - (p.y + 1 - ground)) < 1e-3) every.anvil++; else wrong.push(`f${f} anvil ${down?.toi}`);
      const g = S().getMobGroundLevel(p.x - 0.1, p.z - 0.1); // the probe reads 0.1 on, so this is the column at p
      if (g != null && Math.abs(g - ground) < 1e-3) every.ground++; else wrong.push(`f${f} ground ${g}`);
    }
    setActive(false);
    process.stdout.write(`\nverb ledger, debris under the aim: ${JSON.stringify(every)}\n`);
    // The presence check: a ray that does not exclude dynamic bodies meets the cube in this pose, so it was there.
    expect(every.aimed, 'SETUP: too few frames had a live cube to aim through').toBeGreaterThanOrEqual(90);
    expect(every.debrisSeen, 'SETUP: the aim did not pass through the cube, so this measured nothing').toBe(every.aimed);
    expect(every, `a world query saw the debris (${wrong.slice(0, 6).join('; ')})`)
      .toEqual({ ...every, build: every.aimed, outline: every.aimed, anvil: every.aimed, ground: every.aimed });
  }, ROW_MS);
});

// Terrain.jsx's own wiring of the query that sees a cell placed since the last world step (world/buildRay.js
// castRayNearest): the click's build ray and the target outline each hand it placedCells.unindexed(). Rapier answers a
// world query from a broad phase only a step updates, so until the next step the world's own ray passes through the new
// cell's stand-in to the ground behind it, and a second click between one pair of frames aimed there.
describe('a cell placed since the last world step is seen by the next click and by the outline (Terrain.jsx)', () => {
  it('the build ray and the outline meet the new cell before any step, where the world\'s own query meets the ground', async () => {
    const c = SITES[4];
    const kind = HOTBAR_BLOCKS[0];
    store.setState((s) => ({ selectedBlock: kind, buildingMode: 'single', buildSize: 1,
      inventory: { ...s.inventory, blocks: { ...s.inventory.blocks, [kind]: (s.inventory.blocks[kind] || 0) + 1 } } }));
    const top = aimAtTop(c);
    const ground = `${c.x}_${top - 1}_${c.z}`, placedKey = `${c.x}_${top}_${c.z}`;
    const place = await click(2);
    expect(place, 'SETUP: the click on the top face did not place on it').toEqual({ verb: 'place', cell: ground });
    const stand = GameMethods.placedCells.unindexed().slice();
    expect(stand.length, 'SETUP: the placement made no collider since the step').toBe(1);
    // The presence check: the world's own query, the broad phase alone, still meets the ground under the new cell.
    const dir = new THREE.Vector3();
    camera().getWorldDirection(dir);
    const ray = new RAPIER.Ray(camera().position, dir);
    const bvh = world().castRay(ray, 8, true, RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC);
    // Where the ray enters the new cell's own collider. The ground lies a whole cell below that on cube ground; smooth
    // ground runs through the cell itself, so the query that missed the cell still meets the ground over half a cell on.
    const intoCell = stand[0].castRay(ray, 8, true);
    expect(intoCell, 'SETUP: the camera\'s ray does not cross the new cell').toBeGreaterThan(0);
    expect(bvh?.timeOfImpact, 'SETUP: the world\'s own query already sees the new cell, so this measures nothing')
      .toBeGreaterThan(intoCell + 0.5);
    // The next click between the same pair of frames: Terrain.jsx's castBuildRay.
    let next;
    await act(async () => { next = GameMethods.castBuildRay(); });
    // The next frame, of no time (no world step), from a pose a few centimetres along: the outline casts again.
    setActive(true);
    const lines = [];
    r.three().scene.traverse((o) => { if (o.isLineSegments) lines.push(o); });
    expect(lines.length, 'SETUP: the target outline is not in the scene').toBe(1);
    aim([c.x + 0.5, top + 2.5, c.z + 0.25], [c.x + 0.5, top, c.z + 0.5]);
    await r.step(1, 0);
    setActive(false);
    const o = lines[0].position;
    const seen = { build: next?.targetCoords, outline: lines[0].visible ? `${o.x - 0.5}_${o.y - 0.5}_${o.z - 0.5}` : 'hidden' };
    expect(GameMethods.placedCells.unindexed().includes(stand[0]), `SETUP: the world stepped before the reads ${JSON.stringify(seen)}`).toBe(true);
    expect(seen, `a read before the step went through the new cell ${placedKey} to the ground ${ground}`)
      .toEqual({ build: placedKey, outline: placedKey });
    await land();
  }, ROW_MS);
});

// The outline frames the cell a left click takes. Over a mob the click strikes it (input/reticle.js 'strike') and takes
// no block, so the outline that framed the wall behind the mob promised a mine the click would not make (QUEUE:Q26/a).
describe('the outline steps aside while the click would strike a mob (Terrain.jsx, input/reticle.js)', () => {
  it('hidden while the crosshair reads strike, on the aimed cell the frame after it does not', async () => {
    const { setReticle } = await import('../../src/input/reticle.js');
    const lines = [];
    r.three().scene.traverse((o) => { if (o.isLineSegments) lines.push(o); });
    expect(lines.length, 'SETUP: the target outline is not in the scene').toBe(1);
    setActive(true);
    try {
      aimAtTop(SITES[0]);
      setReticle('mine');
      await r.step(1, 0);
      expect(lines[0].visible, 'SETUP: the outline does not frame the aimed cell').toBe(true);
      setReticle('strike');
      await r.step(1, 0);
      expect(lines[0].visible, 'the outline framed the cell behind a mob the click strikes').toBe(false);
      setReticle('mine');
      await r.step(1, 0);
      expect(lines[0].visible, 'the outline did not come back the frame the click would mine again').toBe(true);
    } finally {
      setReticle('none');
      setActive(false);
    }
  }, ROW_MS);
});

// The placement numbering lives as long as the worker (world/placedCellColliders.js): terrain.worker.js stamps every mesh
// with the last placement seq it has applied, for as long as it lives, and a mesh retires its chunk's stand-ins numbered at
// or below its stamp. Terrain.jsx makes the numbering beside the worker, at module scope. Made inside the component, a
// world mounted again would number from 1 again, under the worker's stamp, and the first mesh of that chunk the worker made
// before the new placement reached it would retire the new cell's stand-in: the cell open to the player until its own mesh
// lands (registry REVIEW:fix-invisible-box:cut-argument-ungated).
describe('a world mounted again over the same worker keeps the cell it places solid until the mesh that holds it (Terrain.jsx)', () => {
  it('a mesh the worker made before the new placement reached it does not retire that placement\'s stand-in', async () => {
    const stamps = (rs) => rs.filter((m) => m.type === 'chunk_mesh').map((m) => m.payload.editSeq);
    const kind = HOTBAR_BLOCKS[0];
    const stock = () => store.setState((s) => ({ selectedBlock: kind, buildingMode: 'single', buildSize: 1,
      inventory: { ...s.inventory, blocks: { ...s.inventory.blocks, [kind]: (s.inventory.blocks[kind] || 0) + 1 } } }));
    // A placement of its own first, so the worker's stamp numbers something however the file is run (alone, the case had
    // none to read: the dynamic review of lane L13 part 2, its F4).
    const [first] = openColumns(1);
    expect(first, 'SETUP: the chunk has no open column').toBeTruthy();
    stock();
    aimAtTop(first);
    expect((await click(2)).verb, 'SETUP: the first click on the top face did not place').toBe('place');
    await land();
    await r.step(1);
    const before = GameMethods.placedCells;
    await act(async () => { H.remount(); });
    for (let i = 0; i < 300 && GameMethods.placedCells === before; i++) await act(async () => { await new Promise((res) => setTimeout(res, 10)); });
    expect(GameMethods.placedCells, 'SETUP: the world did not mount again').not.toBe(before);
    H.inbox.length = 0;
    H.live.postMessage({ type: 'generate', payload: { cx: CX, cz: CZ } });
    const remeshed = await land();
    await r.step(1);
    const workerSeq = Math.max(...stamps(remeshed));
    expect(workerSeq, 'SETUP: no placement reached the worker before the remount, so its stamp numbers nothing').toBeGreaterThan(0);
    expect(GameMethods.placedCells.size(), 'SETUP: the new mount holds a stand-in before it placed anything').toBe(0);
    const [c] = openColumns(1);
    expect(c, 'SETUP: the chunk has no open column after the rows above').toBeTruthy();
    stock();
    // The chunk's mesh is asked for again (the streamer re-asks a chunk), then the click: the worker meets them in order.
    H.live.postMessage({ type: 'generate', payload: { cx: CX, cz: CZ } });
    aimAtTop(c);
    const place = await click(2);
    expect(place.verb, 'SETUP: the click on the top face did not place').toBe('place');
    expect(H.inbox.filter(forThisChunk).map((m) => m.type), 'SETUP: the mesh request is not ahead of the placement in the worker\'s queue').toEqual(['generate', 'edit_cells']);
    const early = await pumpUntil((m) => m.type === 'edit_cells');
    expect(stamps(early), 'SETUP: the early mesh is not stamped with the worker\'s last seq').toEqual([workerSeq]);
    await r.step(2);
    expect(GameMethods.placedCells.size(), `a mesh stamped ${workerSeq}, made before the placement reached the worker, retired its stand-in`).toBe(1);
    await land();
    await r.step(1);
    expect(GameMethods.placedCells.size(), 'SETUP: the mesh holding the placement did not retire its stand-in, so the hold above shows nothing').toBe(0);
  }, ROW_MS);
});
