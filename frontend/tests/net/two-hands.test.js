// Two hands on one cell: a friend's word on it comes while this player's own is still with the ground's worker, or on its way to them. The real
// worker, whose answers wait until the test hands them over; the friends' words come in as the session has them (net/worldSync.ts). What comes of it
// in any order is played in one-block.test.js.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { useGameStore } from '../../src/store/useGameStore.tsx';
import { mineAtHit, creditBrokenBlock } from '../../src/world/mineAtHit.ts';
import { placeAtHit } from '../../src/world/placeAtHit.ts';
import { breakThing } from '../../src/world/breakThings.ts';
import { chop, treeAtCell, treeFelled } from '../../src/world/chop.ts';
import { COVER_KIND } from '../../src/world/coverKinds.ts';
import { createWorldSync } from '../../src/net/worldSync.ts';
import { BLOCK_ID } from '../../src/world/blockIds.ts';
import { CHUNK_SIZE, voxelIndex } from '../../src/world/chunkLayout.ts';
import { lanternCells } from '../../src/world/lanternCells.ts';
import { loadTerrainWorker, sendToWorker, readVoxel, workerVerbIo } from '../_support/terrainWorker.js';

const CX = 24, CZ = 24, GROUND = 60, ME = 2;
const S = () => useGameStore.getState(), bag = (item) => S().inventory.blocks[item] ?? 0;
const c = { x: CX * CHUNK_SIZE + 6, y: GROUND + 1, z: CZ * CHUNK_SIZE + 6 }, key = `${c.x}_${c.y}_${c.z}`;
let io, sync, sent;
beforeAll(async () => { await loadTerrainWorker(); sendToWorker('init', { seed: 12345 }); });
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  useGameStore.setState(useGameStore.getInitialState(), true);
  const flat = [];
  for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) for (let y = 50; y <= 80; y++) flat.push([CX, CZ, voxelIndex(x, y, z), y <= GROUND ? BLOCK_ID.stone : 0]);
  sendToWorker('load_modifications', { modifications: flat });
  io = workerVerbIo({ onBroken: (b) => creditBrokenBlock(b), deferred: true });
  useGameStore.setState((s) => ({ addNotification() {}, worldBlocks: new Map(), chests: new Map(), inventory: { ...s.inventory, blocks: { dirt: 5 } }, terrainWorker: { postMessage: (m) => sendToWorker(m.type, m.payload) } }));
  sent = [];
  session(false);
});
afterEach(() => { sync.stop(); vi.useRealTimers(); });
/** This player leads the world, with two friends beside them, or is a guest in it. */
function session(host, more) {
  sync?.stop();
  sync = createWorldSync({ ...more, host, send: (to, m) => sent.push({ to, ...m }), friends: () => (host ? [1, 3].map((id) => ({ id, ...c })) : []), mends: () => false, stands: () => ({}) });
  if (!host) sync.as(() => ME);
}

const place = (block) => { useGameStore.setState({ selectedBlock: block, buildingMode: 'single' }); return placeAtHit({ hitPoint: new THREE.Vector3(c.x + 0.5, c.y, c.z + 0.5), normal: { x: 0, y: 1, z: 0 }, direction: new THREE.Vector3(0, -1, 0) }, { editCells: io.editCells }); };
const strike = (buildingMode) => { useGameStore.setState({ buildingMode, buildSize: 1 }); return mineAtHit({ hitPoint: new THREE.Vector3(c.x + 0.5, c.y + 1, c.z + 0.5), normal: { x: 0, y: 1, z: 0 }, targetedX: c.x, targetedY: c.y, targetedZ: c.z, targetCoords: key }, { post: io.post, editCells: io.editCells }); };
/** What friends did is written, and told, a moment later. */
const written = () => vi.advanceTimersByTime(150);
const friendSays = (block, by = 0) => { sync.on(0, { t: 'cells', c: [[key, block]], b: by }); written(); };

it('a block set where a friend has just set theirs is back in the bag, and the ground, the record and the friend agree', async () => {
  const placed = place('dirt');
  friendSays(BLOCK_ID.sand);
  io.answer();
  expect(await placed).toBe(0);
  expect([S().worldBlocks.get(key), readVoxel(c.x, c.y, c.z)]).toEqual([BLOCK_ID.sand, BLOCK_ID.sand]);
  expect(bag('dirt')).toBe(5);
  expect(sent.filter((m) => m.t === 'dig'), 'nothing to tell').toEqual([]);
});

it('a block the Delete Tool is on while a friend has taken it is the friend\'s', async () => {
  friendSays(BLOCK_ID.dirt);
  const taken = strike('delete');
  friendSays(0);
  io.answer();
  expect(await taken).toBe(0);
  expect(bag('dirt')).toBe(5);
});

it('a chest is where its block is: none where a friend was first, theirs is left alone, and what is set there later is no chest', async () => {
  session(true);
  const far = `${c.x}_${c.y + 9}_${c.z}`, chests = () => [...S().chests.keys()], turn = () => { sync.on(3, { t: 'dig', c: [[far, S().worldBlocks.get(far) ? 0 : BLOCK_ID.dirt]] }); };
  const theyBuild = (block) => sync.on(1, { t: 'dig', c: [[key, block]], w: [0] });
  S().addToInventory('chest');
  let placed;
  for (const cell of ['as the land made it', 'emptied before']) {
    turn(); // written now, so that what comes next waits
    placed = place('dirt');
    theyBuild(BLOCK_ID.wood);
    sync.on(1, { t: 'stow', k: key, r: { inventory: {}, name: 'Wooden Chest' } });
    strike('single'); // at their own block, which is not in the record yet
    io.answer();
    await placed;
    expect([chests(), bag('dirt'), bag('chest')], cell).toEqual([[key], 5, 1]);
    written();
    sync.on(1, { t: 'dig', c: [[key, 0]] });
    written();
  }

  turn();
  placed = place('chest');
  theyBuild(BLOCK_ID.sand);
  io.answer();
  await placed;
  expect([chests(), bag('chest')]).toEqual([[], 1]);
  written();
  sync.on(1, { t: 'dig', c: [[key, 0]] });
  written();

  placed = [place('chest')];
  sync.on(1, { t: 'dig', c: [[key, 0]], w: [null] });
  sync.on(1, { t: 'dig', c: [[key, BLOCK_ID.sand]] });
  written();
  sync.on(1, { t: 'dig', c: [[key, 0]] });
  written();
  placed.push(place('dirt'));
  strike('single');
  io.answer();
  await Promise.all(placed);
  expect([chests(), bag('dirt'), bag('chest')]).toEqual([[], 5, 1]);
});

it('a friend\'s chest stays though who set a block there in the same moment strikes that again before the word', async () => {
  const chest = { inventory: {}, name: 'Wooden Chest' }, placed = place('dirt');
  io.answer();
  await placed;
  sync.on(0, { t: 'cells', c: [[key, BLOCK_ID.wood]], b: 0 });
  sync.on(0, { t: 'chest', k: key, r: chest, b: 0 });
  sent.length = 0;
  strike('single');
  io.answer();
  expect([sent.map((m) => m.t), bag('dirt'), bag('chest'), S().chests.has(key)], 'it is their own block they struck').toEqual([['dig'], 5, 0, true]);
  // And at the leader, to whom a page from before says that the chest is gone.
  session(true);
  S().setWorldBlocks(new Map([[key, BLOCK_ID.wood]]));
  useGameStore.setState({ chests: new Map([[key, chest]]) });
  sync.on(1, { t: 'dig', c: [[key, 0]], w: [BLOCK_ID.dirt] });
  sync.on(1, { t: 'stow', k: key, r: null });
  written();
  expect([S().worldBlocks.get(key), S().chests.has(key)]).toEqual([BLOCK_ID.wood, true]);
  sync.on(1, { t: 'dig', c: [[key, 0]], w: [BLOCK_ID.wood] });
  sync.on(1, { t: 'stow', k: key, r: null });
  written();
  expect([S().worldBlocks.get(key), S().chests.has(key)], 'and goes with its block').toEqual([0, false]);
});

it('a chest set where a friend\'s is known and its block is not yet is told as a new one, and nothing is taken out of theirs', async () => {
  const chest = { inventory: {}, name: 'Wooden Chest' };
  S().addToInventory('chest');
  const placed = place('chest');
  sync.on(0, { t: 'chest', k: key, r: { ...chest, inventory: { dirt: 3 } }, b: 0 });
  io.answer();
  await placed;
  expect(sent.filter((m) => m.t === 'stow')).toEqual([{ to: 0, t: 'stow', k: key, r: chest }]);
});

it('a lantern whose place a friend took in the same moment is back in the bag, and lights no wall', async () => {
  const lamps = lanternCells(), { postMessage } = S().terrainWorker, hears = ({ type, payload }) => {
    if (type === 'friend_edits') lamps.put('here', 1, payload.cells[0][3], payload.waits);
    if (type === 'lanterns') lamps.light('here', 1, readVoxel(c.x, c.y, c.z));
  };
  useGameStore.setState({ terrainWorker: { postMessage: (m) => { postMessage(m); hears(m); } } });
  S().addToInventory('lantern');
  const placed = place('lantern');
  lamps.put('here', 1, readVoxel(c.x, c.y, c.z));
  expect([...lamps.of('here')], 'SETUP: the ground has it, and has not said so').toEqual([1]);
  friendSays(BLOCK_ID.dirt);
  io.answer();
  await placed;
  vi.advanceTimersByTime(2000);
  expect([bag('lantern'), [...lamps.of('here')]]).toEqual([1, []]);
});

it('what a player built in an open world is what stands as they set it, by their own hand', () => {
  const { dirt, sand } = BLOCK_ID, at = (n) => `${c.x + n}_${c.y}_${c.z}`;
  let built = 0;
  session(false, { open: true, built: (n) => { built += n; } });
  const set = (...cells) => S().setWorldBlocks(new Map([...S().worldBlocks, ...cells])), hears = (cells, x) => { built = 0; sync.on(0, { t: 'cells', c: cells, b: ME, x }); return built; };
  set([at(0), dirt], [at(1), dirt], [at(2), dirt], [at(3), 0]);
  expect(hears([[at(0), dirt], [at(1), dirt], [at(2), dirt], [at(3), 0]], [at(1)]), 'one of them another set first').toBe(2);
  set([at(4), dirt], [at(5), dirt]);
  expect(hears([[at(4), dirt], [at(5), sand]]), 'one was refused').toBe(1);
  set([at(6), dirt]);
  set([at(6), 0]);
  expect(hears([[at(6), sand]]), 'refused, and struck again since').toBe(0);
});

describe('one block, struck by two', () => {
  const inWorld = (block) => { sendToWorker('friend_edits', { cells: [[c.x, c.y, c.z, block]] }); S().setWorldBlocks(new Map([[key, block]])); sent.length = 0; };
  /** What friend `from` hears of their own word that they emptied the cell, or set `v` there, where `was` stood. */
  const theySay = (from, was, v = 0) => { sent.length = 0; sync.on(from, { t: 'dig', c: [[key, v]], w: [was] }); return sent.find((m) => m.to === from && m.t === 'cells' && m.b === from); };
  const answered = (more = {}) => sync.on(0, { t: 'cells', c: [[key, 0]], b: ME, ...more });

  describe('at the host', () => {
    beforeEach(() => { session(true); inWorld(BLOCK_ID.diamond); });

    it('is the host\'s when they were first, and the friend is told so', () => {
      strike('single');
      io.answer();
      expect(bag('diamond')).toBe(1);
      expect(theySay(1, BLOCK_ID.diamond)).toMatchObject({ c: [[key, 0]], x: [key] });
    });

    it('is the first friend\'s, and neither the other\'s nor the host\'s', () => {
      expect(theySay(1, BLOCK_ID.diamond)).not.toHaveProperty('x');
      expect(theySay(3, BLOCK_ID.diamond)).toMatchObject({ x: [key] });
      strike('single');
      io.answer();
      expect(bag('diamond')).toBe(0);
    });

    it('is the friend\'s though the host strikes it before it is written here, and the host sets nothing where a friend has', async () => {
      friendSays(BLOCK_ID.diamond); // what is written now makes the next wait its turn
      sync.on(3, { t: 'dig', c: [[`${c.x}_${c.y + 9}_${c.z}`, BLOCK_ID.dirt]] });
      expect(theySay(1, BLOCK_ID.diamond)).not.toHaveProperty('x');
      expect(S().worldBlocks.get(key), 'SETUP: it waits').toBe(BLOCK_ID.diamond);
      strike('single');
      io.answer();
      expect(theySay(3, BLOCK_ID.diamond)).toMatchObject({ x: [key] });
      written();
      expect([bag('diamond'), S().worldBlocks.get(key), readVoxel(c.x, c.y, c.z)]).toEqual([0, 0, 0]);
      sync.on(3, { t: 'dig', c: [[`${c.x}_${c.y + 9}_${c.z}`, 0]] });
      theySay(1, 0, BLOCK_ID.sand);
      const placed = place('dirt');
      io.answer();
      await placed;
      written();
      expect([bag('dirt'), S().worldBlocks.get(key), readVoxel(c.x, c.y, c.z)]).toEqual([5, BLOCK_ID.sand, BLOCK_ID.sand]);
    });

    it('is the host\'s though they or another friend have put something in its place, which stays', async () => {
      strike('single');
      io.answer();
      const placed = place('dirt');
      io.answer();
      await placed;
      expect(theySay(1, BLOCK_ID.diamond)).toMatchObject({ c: [[key, BLOCK_ID.dirt]] });
      expect(theySay(1, BLOCK_ID.dirt), 'and that one they may strike when they see it').toMatchObject({ c: [[key, 0]] });
      theySay(3, 0, BLOCK_ID.sand);
      expect(theySay(1, BLOCK_ID.diamond)).toMatchObject({ c: [[key, BLOCK_ID.sand]] });
      written();
      expect(readVoxel(c.x, c.y, c.z)).toBe(BLOCK_ID.sand);
    });

    it('has a block of its own kind set on it by neither: who comes second has theirs back, and what they struck of it then was never there', () => {
      theySay(3, BLOCK_ID.diamond);
      expect(theySay(3, 0, BLOCK_ID.dirt)).not.toHaveProperty('x');
      expect(theySay(1, 0, BLOCK_ID.dirt)).toMatchObject({ c: [[key, BLOCK_ID.dirt]], x: [key] });
      expect(theySay(1, 0, BLOCK_ID.sand)).toMatchObject({ c: [[key, BLOCK_ID.dirt]] });
      theySay(3, BLOCK_ID.dirt);
      expect(theySay(1, BLOCK_ID.sand)).toMatchObject({ c: [[key, 0]], x: [key] });
    });

    it('is no chest for the one whose chest came second to somebody\'s wood, and a chest that was let stand is one', () => {
      const chest = (from) => { sent.length = 0; sync.on(from, { t: 'stow', k: key, r: { inventory: {}, name: 'Wooden Chest' } }); return sent.find((m) => m.t === 'chest' && m.to === from).r; };
      theySay(1, BLOCK_ID.diamond);
      theySay(3, 0, BLOCK_ID.wood);
      expect(theySay(1, 0, BLOCK_ID.wood)).toMatchObject({ x: [key] });
      expect([chest(1), S().chests.size]).toEqual([null, 0]);
      theySay(3, BLOCK_ID.wood);
      expect(chest(1), 'nor where nothing stands').toBeNull();
      theySay(1, 0, BLOCK_ID.wood);
      expect(chest(1)).toMatchObject({ inventory: {} });
    });

    it('is the friend\'s when it was the dragon that broke it: nobody else has it', () => {
      S().setWorldBlocks(new Map([[key, 0]]));
      expect(theySay(1, BLOCK_ID.diamond)).not.toHaveProperty('x');
      expect(theySay(3, BLOCK_ID.diamond), 'and then it is somebody\'s').toMatchObject({ x: [key] });
    });

    it('is nobody\'s while it stands: one out of a friend\'s reach is not theirs', () => {
      S().setWorldBlocks(new Map([['5_5_5', BLOCK_ID.diamond]]));
      sent.length = 0;
      sync.on(1, { t: 'dig', c: [['5_5_5', 0]], w: [BLOCK_ID.diamond] });
      expect(sent).toEqual([{ to: 1, t: 'cells', c: [['5_5_5', BLOCK_ID.diamond]], b: 1 }]);
    });

    it('is as it always was for a page from before, which does not say what it struck', () => {
      strike('single');
      sync.on(1, { t: 'dig', c: [[key, 0]] });
      expect(sent.at(-1)).toEqual({ to: 1, t: 'cells', c: [[key, 0]], b: 1 });
    });
  });

  describe('at the friend', () => {
    beforeEach(() => { friendSays(BLOCK_ID.diamond); sent.length = 0; });

    it('goes back when the host was first, and that once', () => {
      strike('single');
      expect(sent).toMatchObject([{ t: 'dig', c: [[key, 0]], w: [BLOCK_ID.diamond] }]);
      io.answer();
      expect(bag('diamond')).toBe(1);
      answered({ x: [key] });
      answered({ x: [key] });
      expect(bag('diamond')).toBe(0);
    });

    it('is never paid when the host\'s word is here before the ground\'s', () => {
      strike('single');
      answered({ x: [key] });
      io.answer();
      expect(bag('diamond')).toBe(0);
    });

    it('is struck twice before a word of either is back, and only the blow that was not to be goes back', () => {
      strike('single');
      friendSays(BLOCK_ID.diamond, ME); // the host left it where it is
      strike('single');
      io.answer();
      answered();
      expect(bag('diamond')).toBe(1);
    });

    it('goes back when they have set it down again before the word is here: the next they take up', async () => {
      strike('single');
      io.answer();
      const placed = place('diamond');
      io.answer();
      await placed;
      answered({ x: [key] });
      sync.on(0, { t: 'cells', c: [[key, BLOCK_ID.diamond]], b: ME });
      strike('single');
      io.answer();
      expect(bag('diamond')).toBe(0);
    });

    it('is kept when they were first, and when the host goes and never answers', () => {
      strike('single');
      io.answer();
      answered();
      expect(bag('diamond')).toBe(1);
      friendSays(BLOCK_ID.dirt);
      strike('single');
      io.answer();
      sync.giveBack(0);
      sync.stop();
      expect([bag('diamond'), bag('dirt')]).toEqual([1, 6]);
    });

    it('a boulder is one take, with the block that was built into its cell', () => {
      const boulder = { kind: COVER_KIND.boulderA, x: c.x + 0.5, y: c.y, z: c.z + 0.5, scale: 1, cell: [c.x, c.y, c.z] };
      for (let i = 0; i < 3; i++) breakThing(boulder, boulder, { post: io.post });
      io.answer();
      expect([bag('stone'), bag('diamond')]).toEqual([5, 1]);
      answered({ x: [key] });
      expect([bag('stone'), bag('diamond')]).toEqual([0, 0]);
    });

    it('a tree is one take, with all that comes down', () => {
      const fell = () => { for (const m of io.received.splice(0)) if (m.type === 'tree_felled') treeFelled(m.payload); };
      let oak = null;
      for (let cx = 30; !oak; cx++) {
        io.post({ type: 'generate', payload: { cx, cz: 30 } });
        const { trees } = io.received.findLast((m) => m.type === 'chunk_mesh').payload;
        if (trees?.length) oak = treeAtCell(Math.floor(trees[0]), Math.ceil(trees[1]), Math.floor(trees[2]), trees);
      }
      const had = [bag('wood'), bag('leaves')], blow = () => { for (let i = 0; i < 12; i++) chop(oak, oak, { post: io.post }); fell(); };
      io.received.length = 0;
      blow();
      expect(bag('wood'), 'SETUP: it fell').toBeGreaterThan(had[0]);
      const cells = sent.at(-1).c;
      sync.on(0, { t: 'cells', c: cells, b: ME, x: cells.map(([k]) => k) });
      expect([bag('wood'), bag('leaves')]).toEqual(had);
      // And a friend's word that they felled it, between the last blow and the ground's answer to it.
      sync.on(0, { t: 'cells', c: cells.map(([k]) => [k, null]), b: 0 });
      written();
      for (let i = 0; i < 12; i++) chop(oak, oak, { post: io.post });
      sync.on(0, { t: 'cells', c: cells, b: 0 });
      written();
      expect(io.received.some((m) => m.type === 'tree_felled' && m.payload.source === 'player'), 'SETUP: it fell again').toBe(true);
      fell();
      expect([bag('wood'), bag('leaves')]).toEqual(had);
    });
  });
});
