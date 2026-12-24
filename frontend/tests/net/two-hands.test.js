// Two hands on one cell: a friend's word on it comes while this player's own is still with the ground's worker, or on its way to them. The real
// worker, whose answers wait until the test hands them over; the friends' words come in as the session has them (net/worldSync.ts).
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { useGameStore } from '../../src/store/useGameStore.tsx';
import { mineAtHit, creditBrokenBlock } from '../../src/world/mineAtHit.ts';
import { placeAtHit } from '../../src/world/placeAtHit.ts';
import { chop, treeAtCell, treeFelled } from '../../src/world/chop.ts';
import { createWorldSync } from '../../src/net/worldSync.ts';
import { BLOCK_ID } from '../../src/world/blockIds.ts';
import { CHUNK_SIZE, voxelIndex } from '../../src/world/chunkLayout.ts';
import { loadTerrainWorker, sendToWorker, readVoxel, workerVerbIo } from '../_support/terrainWorker.js';

const CX = 24, CZ = 24, GROUND = 60, ME = 2;
const S = () => useGameStore.getState(), bag = (item) => S().inventory.blocks[item] ?? 0;
const c = { x: CX * CHUNK_SIZE + 6, y: GROUND + 1, z: CZ * CHUNK_SIZE + 6 }, key = `${c.x}_${c.y}_${c.z}`;
let io, sync, sent;
beforeAll(async () => { await loadTerrainWorker(); sendToWorker('init', { seed: 12345 }); });
beforeEach(() => {
  useGameStore.setState(useGameStore.getInitialState(), true);
  const flat = [];
  for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) for (let y = 50; y <= 80; y++) flat.push([CX, CZ, voxelIndex(x, y, z), y <= GROUND ? BLOCK_ID.stone : 0]);
  sendToWorker('load_modifications', { modifications: flat });
  io = workerVerbIo({ onBroken: (b) => creditBrokenBlock(b), deferred: true });
  useGameStore.setState((s) => ({ addNotification() {}, worldBlocks: new Map(), chests: new Map(), inventory: { ...s.inventory, blocks: { dirt: 5 } }, terrainWorker: { postMessage: (m) => sendToWorker(m.type, m.payload) } }));
  sent = [];
  session(false);
});
afterEach(() => sync.stop());
/** This player leads the world, with two friends beside them, or is a guest in it. */
function session(host) {
  sync?.stop();
  sync = createWorldSync({ host, send: (to, m) => sent.push({ to, ...m }), friends: () => (host ? [1, 3].map((id) => ({ id, ...c })) : []), mends: () => false, stands: () => ({}) });
  if (!host) sync.as(() => ME);
}

const place = (block) => { useGameStore.setState({ selectedBlock: block, buildingMode: 'single' }); return placeAtHit({ hitPoint: new THREE.Vector3(c.x + 0.5, c.y, c.z + 0.5), normal: { x: 0, y: 1, z: 0 }, direction: new THREE.Vector3(0, -1, 0) }, { editCells: io.editCells }); };
const strike = (buildingMode) => { useGameStore.setState({ buildingMode, buildSize: 1 }); return mineAtHit({ hitPoint: new THREE.Vector3(c.x + 0.5, c.y + 1, c.z + 0.5), normal: { x: 0, y: 1, z: 0 }, targetedX: c.x, targetedY: c.y, targetedZ: c.z, targetCoords: key }, { post: io.post, editCells: io.editCells }); };
const friendSays = (block, by = 0) => sync.on(0, { t: 'cells', c: [[key, block]], b: by });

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

describe('one block, struck by two', () => {
  const inWorld = (block) => { sendToWorker('friend_edits', { cells: [[c.x, c.y, c.z, block]] }); S().setWorldBlocks(new Map([[key, block]])); sent.length = 0; };
  /** What friend `from` hears of their own word that they emptied the cell, of what stood there as `was`. */
  const theySay = (from, was, said = {}) => { sent.length = 0; sync.on(from, { t: 'dig', c: [[key, 0]], w: [was], ...said }); return sent.find((m) => m.to === from && m.t === 'cells' && m.b === from); };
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

    it('is the host\'s though they have put another in its place, which stays', async () => {
      strike('single');
      io.answer();
      const placed = place('dirt');
      io.answer();
      await placed;
      expect(theySay(1, BLOCK_ID.diamond)).toMatchObject({ c: [[key, BLOCK_ID.dirt]], x: [key] });
      expect(theySay(1, BLOCK_ID.dirt), 'and that one they may strike when they see it').not.toHaveProperty('x');
      expect(readVoxel(c.x, c.y, c.z)).toBe(0);
    });

    it('is the host\'s though another friend has built in its place, and what they built stays', () => {
      strike('single');
      io.answer();
      sync.on(3, { t: 'dig', c: [[key, BLOCK_ID.dirt]], w: [0] });
      expect(theySay(1, BLOCK_ID.diamond)).toMatchObject({ c: [[key, BLOCK_ID.dirt]], x: [key] });
      expect(readVoxel(c.x, c.y, c.z)).toBe(BLOCK_ID.dirt);
    });

    it('is nobody else\'s when what another friend set in the same moment went over it', () => {
      strike('single'); // the host has the first
      io.answer();
      sync.on(3, { t: 'dig', c: [[key, BLOCK_ID.diamond]], w: [0] });
      sync.on(3, { t: 'dig', c: [[key, BLOCK_ID.dirt]], w: [0] });
      expect(theySay(1, BLOCK_ID.diamond), 'they struck the second, which is in no bag').not.toHaveProperty('x');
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
      expect(sent).toEqual([{ to: 1, t: 'cells', c: [['5_5_5', BLOCK_ID.diamond]], b: 1, x: ['5_5_5'] }]);
    });

    it('is as it always was for a page from before, which does not say what it struck', () => {
      strike('single');
      sync.on(1, { t: 'dig', c: [[key, 0]] });
      expect(sent.at(-2)).toEqual({ to: 1, t: 'cells', c: [[key, 0]], b: 1 });
    });
  });

  describe('at the friend', () => {
    beforeEach(() => { sync.on(0, { t: 'cells', c: [[key, BLOCK_ID.diamond]], b: 0 }); sent.length = 0; });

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
    });
  });
});
