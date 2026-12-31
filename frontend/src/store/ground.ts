// ground.ts: the land and what the player has built on it: the worker that makes it, what asks where its surface is, the blocks placed and
// dug, and what the hand will place next.
import { playNow } from '../game/clock.ts';
import type { BlockKey } from '../data/items.ts';
import type { BuildMode } from '../game/buildFootprint.ts';
import type { Flat, SavedSpot } from '../types/place.ts';
import { BLOCK_ID } from '../world/blockIds.ts';
import { voxelIndex } from '../world/chunkLayout.ts';
import type { LandWorker, ToLand } from '../world/landMessages.ts';
import { lanternsIn, NONE, NO_WAIT, type LightsWaiting } from '../world/lanternIndex.ts';
import { CHUNK_SIZE, chunkOf } from '../world/loadedChunks.ts';
import { ringSpot, type RingSpot } from '../world/ringSpot.ts';
import { FIRST_WORLD_SEED } from '../world/worldSeed.ts';
import type { GameState, GetState, Published, SetState, Slice } from './gameState.ts';

/** The land worker's `load_modifications` for the player's blocks (`x_y_z` -> block id) and the world's seed. The worker puts this in place
 *  of its own table of edits, so an empty map clears it. */
export function loadModificationsMessage(worldBlocks: GameState['worldBlocks'], seed: number, ring: RingSpot, shut: readonly string[]): ToLand {
  const modifications: [cx: number, cz: number, index: number, block: number][] = [];
  for (const [key, blockType] of worldBlocks.entries()) {
    const [wxStr, wyStr, wzStr] = key.split('_');
    const wx = parseInt(wxStr);
    const wy = parseInt(wyStr);
    const wz = parseInt(wzStr);

    const cx = chunkOf(wx); // the ONE chunk index (world/loadedChunks.js, review #5 R6.7)
    const cz = chunkOf(wz);
    const lx = wx - cx * CHUNK_SIZE;
    const lz = wz - cz * CHUNK_SIZE;
    const index = voxelIndex(lx, wy, lz);

    modifications.push([cx, cz, index, blockType]);
  }
  return { type: 'load_modifications', payload: { modifications, seed, ring, shut } };
}

export interface GroundFields {
  resumeSpawn: SavedSpot | null;
  terrainWorker: LandWorker | null;
  worldBlocks: Map<string, number>;
  /** The loaded chunks' keys, 'x_z'. */
  getGeneratedChunks: Published<() => Set<string>>;
  /** The top of the column, whatever it is of; null before its chunk has a collider. */
  getMobGroundLevel: Published<(x: number, z: number, land?: boolean) => number | null>;
  /** The floor under a mover whose feet are at `feet`: Infinity where the column is a wall to it, null with no ground yet. */
  getMobFloor: Published<(x: number, z: number, feet: number, clearance?: number, reach?: number) => number | null>;
  /** A number that goes up whenever any of that ground changes: a chunk lands or goes, a cell is placed (world/groundIndex.js rev). */
  getGroundRev: Published<() => number>;
  /** The loaded chunks by key, for the debug overlay. */
  debugChunks: Record<string, unknown> | null;
  selectedBlock: BlockKey;
  /** The play clock's time a block was last taken up or placed while one is in hand, or 0: the second button casts (input/inHand.ts). */
  building: number;
  buildingMode: BuildMode;
  /** Where the great ring stands in this world (world/ringSpot.ts). */
  ringAt: import('../world/ringSpot.ts').RingSpot;
  /** This world was made before mountains were carved (world/carve.ts), and keeps the ground its houses stand on. */
  landKept: boolean;
  /** The caves this world does without, for what was built where they would be (world/caves/where.ts clearOf). */
  cavesShut: readonly string[];
  /** What of the land the player has seen (game/seenLand.ts), as the save has it, and the place they have marked on its map. */
  landSeen: string;
  landMark: Flat | null;
}
export interface GroundTakes {
  setIsSpawnChunkLoaded: [loaded: boolean];
  setTerrainWorker: [worker: LandWorker | null];
  setGetGeneratedChunks: [fn: GroundFields['getGeneratedChunks']];
  setGetMobGroundLevel: [fn: GroundFields['getMobGroundLevel']];
  setGetMobFloor: [fn: GroundFields['getMobFloor']];
  setGetGroundRev: [fn: GroundFields['getGroundRev']];
  setWorldBlocks: [blocks: Map<string, number>, waits?: LightsWaiting];
  setBuildingMode: [mode: BuildMode];
  setBuildSize: [size: number];
  setSelectedBlock: [block: BlockKey];
}

export const ground = (set: SetState, get: GetState) => ({
  isSpawnChunkLoaded: false,
  setIsSpawnChunkLoaded: (loaded) => set({ isSpawnChunkLoaded: loaded }),
  // What the world shows as it stands is built and on the card (render/nodePostFx.tsx): play can begin without a stop.
  worldDrawn: false,
  terrainWorker: null,
  // The world a page opens with is loaded before there is a worker to send its blocks to (game/worldBoot.ts). A load then marks them
  // pending, and the worker is given them as it starts, ahead of the first chunk it is asked for (world/terrainStream.ts).
  _worldEditsPending: false,
  setTerrainWorker: (worker) => {
    set({ terrainWorker: worker });
    if (worker && get()._worldEditsPending) {
      worker.postMessage(loadModificationsMessage(get().worldBlocks, get().worldSeed, get().ringAt, get().cavesShut));
      set({ _worldEditsPending: false });
    }
  },
  // Where a loaded save puts the player, or null: read once and cleared (player/place.ts). Without it every load rose at the origin.
  resumeSpawn: null,
  // From a save's load until the old world's chunks are gone: a probe under the player could still answer from the old one.
  worldReloading: false,

  // Lent by world/Terrain.tsx. The level is the top of the column, a roof or a tree's crown where there is one; the floor is what a mob
  // with its feet there stands on (world/groundIndex.ts).
  getGeneratedChunks: null,
  setGetGeneratedChunks: (fn) => set({ getGeneratedChunks: fn }),
  getMobGroundLevel: null,
  setGetMobGroundLevel: (fn) => set({ getMobGroundLevel: fn }),
  getMobFloor: null,
  setGetMobFloor: (fn) => set({ getMobFloor: fn }),
  getGroundRev: null,
  setGetGroundRev: (fn) => set({ getGroundRev: fn }),
  debugChunks: null,

  worldBlocks: new Map(),
  // The placed lanterns' cells, for the lights (game/lights.ts): worked out from the blocks at every write of them, never saved.
  lanterns: NONE,
  /** Of those that others set or took just now: which shine still, or not yet. */
  lanternsWait: NO_WAIT,
  setWorldBlocks: (blocks, waits) => set((s) => ({ worldBlocks: blocks, lanterns: lanternsIn(blocks, BLOCK_ID.lantern, s.lanterns), lanternsWait: waits ?? s.lanternsWait })),
  // A first visit plays 12345, New World draws another (world/worldMint.ts), and a load brings the save's own.
  worldSeed: FIRST_WORLD_SEED,
  landKept: false,
  // Where the great ring stands (world/ringSpot.ts).
  ringAt: ringSpot(),
  cavesShut: [],
  landSeen: '',
  landMark: null,

  selectedBlock: 'grass',
  building: 0,
  setSelectedBlock: (block) => set({ selectedBlock: block, building: playNow() || 1 }),
  // The Building Tools panel's, which placing and digging read.
  buildingMode: 'single',
  setBuildingMode: (mode) => set({ buildingMode: mode, building: playNow() || 1 }),
  buildSize: 3,
  setBuildSize: (size) => set({ buildSize: size }),
}) satisfies Slice;
