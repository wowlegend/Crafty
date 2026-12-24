// Two hands on one cell: what a friend's page says of it while this player's own edit is still with the ground's worker. The real worker, whose
// answers wait until the test hands them over; the friend's words come in as the session has them (net/worldSync.ts).
import { afterEach, beforeAll, beforeEach, expect, it } from 'vitest';
import * as THREE from 'three';
import { useGameStore } from '../../src/store/useGameStore.tsx';
import { mineAtHit, creditBrokenBlock } from '../../src/world/mineAtHit.ts';
import { placeAtHit } from '../../src/world/placeAtHit.ts';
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
  sync = createWorldSync({ host: false, send: (to, m) => sent.push(m), friends: () => [], mends: () => true, stands: () => ({}) });
  sync.as(() => ME);
});
afterEach(() => sync.stop());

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
