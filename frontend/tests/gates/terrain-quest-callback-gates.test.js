import { describe, it, expect, beforeAll, beforeEach, afterEach } from 'vitest';
import * as THREE from 'three';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { placeAtHit } from '../../src/world/placeAtHit.js';
import { mineAtHit, creditBrokenBlock } from '../../src/world/mineAtHit.js';
import { voxelIndex } from '../../src/world/chunkLayout.js';
import { DEFAULT_WORLD_SEED } from '../../src/world/worldSeed.js';
import { loadTerrainWorker, sendToWorker, workerVerbIo } from '../_support/terrainWorker.js';

// Building advances its quests and achievements: the real verb against the callbacks the quests register.

const S = () => useGameStore.getState();
/** The worker answering a batched edit: it changes every cell it is sent, or none. */
const answering = (all = true) => (edit, done) => done(all ? edit.cells.map((_, i) => i) : []);

describe('building and mining', () => {
  let calls;
  beforeEach(() => {
    calls = [];
    useGameStore.setState(useGameStore.getInitialState(), true);
    useGameStore.setState((s) => ({
      selectedBlock: 'stone', inventory: { ...s.inventory, blocks: { ...s.inventory.blocks, stone: 64 } },
      worldBlocks: new Map(), chests: new Map(), addNotification: () => {},
      onBlockPlace: () => calls.push('place'),
    }));
  });
  afterEach(() => useGameStore.setState(useGameStore.getInitialState(), true));

  describe('the place executor', () => {
    const hit = () => ({ hitPoint: new THREE.Vector3(2.5, 25, 2.5), normal: { x: 0, y: 1, z: 0 }, direction: new THREE.Vector3(0, -1, 0) });

    it('counts a placement', async () => {
      expect(await placeAtHit(hit(), { editCells: answering() }), 'SETUP: nothing was placed').toBe(1);
      expect(calls, 'a placement was not counted once').toEqual(['place']);
    });

    it('fires it once per action, however many cells the footprint placed, and not for a refusal', async () => {
      useGameStore.setState({ buildingMode: 'cube', buildSize: 3 });
      expect(await placeAtHit(hit(), { editCells: answering() }), 'SETUP: the cube placed one cell').toBe(27);
      expect(calls, 'a 27-cell placement counted more or less than one place').toEqual(['place']);
      useGameStore.setState({ worldBlocks: new Map() });
      expect(await placeAtHit(hit(), { editCells: answering(false) })).toBe(0);
      expect(calls, 'a placement the worker filled nothing for counted as a place').toEqual(['place']);
      useGameStore.setState((s) => ({ inventory: { ...s.inventory, blocks: { ...s.inventory.blocks, stone: 0 } } }));
      expect(await placeAtHit(hit(), { editCells: answering() })).toBe(0);
      expect(calls, 'a refused placement counted as a place').toEqual(['place']);
    });
  });

  describe('over the real worker, its replies heard as Terrain.jsx hears them', () => {
    beforeAll(async () => {
      await loadTerrainWorker();
      sendToWorker('init', { seed: DEFAULT_WORLD_SEED });
    });
    const at = (x, y, z) => ({ hitPoint: new THREE.Vector3(x + 0.5, y + 1, z + 0.5), normal: { x: 0, y: 1, z: 0 }, direction: new THREE.Vector3(0, -1, 0),
      targetedX: x, targetedY: y, targetedZ: z, targetCoords: `${x}_${y}_${z}` });
    // The player's own 3x3x3 of stone under a generated stone block at 2_24_2, and air above that.
    const OWN = [];
    for (let x = 1; x <= 3; x++) for (let y = 21; y <= 23; y++) for (let z = 1; z <= 3; z++) OWN.push([x, y, z]);

    it('a mine and a Delete Tool removal pay each block once, and count as no placement', async () => {
      sendToWorker('load_modifications', { modifications: [
        ...OWN.map(([x, y, z]) => [0, 0, voxelIndex(x, y, z), 3]), [0, 0, voxelIndex(2, 24, 2), 3], [0, 0, voxelIndex(2, 25, 2), 0]] });
      useGameStore.setState({ worldBlocks: new Map(OWN.map(([x, y, z]) => [`${x}_${y}_${z}`, 3])) });
      const io = workerVerbIo({ onBroken: creditBrokenBlock });
      const stone = () => S().inventory.blocks.stone;
      const start = stone();

      await mineAtHit(at(2, 24, 2), { post: io.post, editCells: io.editCells, playBreak: () => {} });
      expect(io.received.filter((m) => m.type === 'block_broken').length, 'SETUP: the mine\'s block_broken was not heard').toBe(1);
      expect(stone() - start, 'the mine did not pay its one block').toBe(1);

      useGameStore.setState({ buildingMode: 'delete', buildSize: 3 });
      expect(await mineAtHit(at(2, 23, 2), { post: io.post, editCells: io.editCells, playBreak: () => {} }), 'SETUP: the removal did not take the 27').toBe(27);
      expect(stone() - start, 'the removal did not pay its 27').toBe(28);

      useGameStore.setState({ buildingMode: 'single', buildSize: 1 });
      expect(await placeAtHit(at(2, 24, 2), { editCells: io.editCells }), 'SETUP: the placement placed nothing').toBe(1);
      expect(calls, 'a placement through the worker did not count one place').toEqual(['place']);
    });
  });
});
