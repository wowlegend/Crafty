// landMessages.ts — what the page and the land's worker (terrain.worker.js) say to each other. A message with a chunk (cx, cz)
// names its cells inside that chunk; one without names world cells.
import type { groundMode } from './groundMode.js';

interface Cell { x: number; y: number; z: number }
interface ChunkAt { cx: number; cz: number }
/** What a removal owes in place of the block it takes: a chest's voxel is wood. */
export type Drop = 'chest';
/** Who took a block: only the player's own is paid, counted and sounded (world/mineAtHit.js creditBrokenBlock). */
export type Breaker = 'player' | 'friend' | 'dragon';

/** To the worker. */
export type ToLand =
  /** A fresh worker's world. `meadowLayers`: the most the tier draws. */
  | { type: 'init'; payload: { seed: number; ground: ReturnType<typeof groundMode>; meadowLayers: number } }
  /** Make this chunk, or make it again. */
  | { type: 'generate'; payload: ChunkAt }
  | { type: 'unload'; payload: ChunkAt }
  /** One cell. `seq` numbers a placement (world/placedCellColliders.js), `drop` is what a removal owes in the block's place. */
  | { type: 'update_block'; payload: ChunkAt & Cell & { blockType: number; seq?: number; source?: Breaker; drop?: Drop } }
  /** A batch, answered by `cells_edited` under its `id`: a block fills only air or water, a removal takes only a block. */
  | { type: 'edit_cells'; payload: { id: number; blockType: number; cells: readonly (Cell & { seq?: number })[] } }
  /** What friends changed, [x, y, z, block]; null puts a cell back as the world made it. */
  | { type: 'friend_edits'; payload: { cells: [x: number, y: number, z: number, block: number | null][] } }
  | { type: 'meadow_layers'; payload: { layers: number } }
  /** Another world: its seed and its edits, [cx, cz, cell, block]. */
  | { type: 'load_modifications'; payload: { seed?: number; modifications: [cx: number, cz: number, index: number, block: number][] } };

export interface BrokenBlock extends Cell { blockType: number; color: string; source?: Breaker; drop?: Drop }

/** From the worker. */
export type FromLand =
  | { type: 'init_done' | 'load_modifications_done'; payload?: undefined }
  | { type: 'block_broken'; payload: BrokenBlock }
  /** `applied`: which of the batch's cells changed, by index. */
  | { type: 'cells_edited'; payload: { id: number; applied: number[]; broken: BrokenBlock[] } }
  /** A chunk's mesh. `kept` names the parts it left out because the page holds them (world/chunkStreamer.js keepUnchanged). */
  | { type: 'chunk_mesh'; payload: ChunkAt & { editSeq: number; kept: ('meadow' | 'trees' | 'treeShape')[]; [part: string]: any } }
  | { type: 'chunk_meadow'; payload: ChunkAt & { meadow: any } };

/** The worker as the page holds it. */
export interface LandWorker extends Omit<Worker, 'postMessage'> { postMessage(message: ToLand): void }
