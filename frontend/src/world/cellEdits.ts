// The build tools' batched cell edits and the worker's answer to each. Only the terrain worker holds the voxels, so only
// it can tell an empty cell from a solid one: a footprint is sent as one `edit_cells` message, the worker changes only
// the cells whose kind the edit changes (a block fills only air or water; a removal takes only a solid block) and replies
// `cells_edited` with the cells it changed and the blocks it removed. The caller debits, records and credits only those
// (world/placeAtHit.ts, world/mineAtHit.ts; DECISIONS 2026-10-31 items 230 and 270-272).

import type { Point } from '../types/place.ts';
import type { TakeId } from './handPay.ts';
import type { BrokenBlock, Drop, FromLand, ToLand } from './landMessages.ts';

// The worker applies edits in the order they are posted and answers batches in that order, but a single mine and the
// dragon's smash write the store's record at the click while a batch writes it on its answer, so a batch posted before
// such a writer is answered after it, and its block would land in the record over the writer's air (the save then holds
// a block the world does not). So every edit takes a number as it is posted, and a batch's answer records a cell only
// when no writer at the click has recorded that cell since the batch was posted. "The newest number wins" would be wrong:
// a later batch the worker refused at a cell leaves the earlier batch's block there, and that block must be recorded.
// One terrain worker per page, so one ledger; it is emptied whenever no batch is owed, as nothing can be compared to it.
let lastPosted = 0;
let owed = 0;
// A friend's word on a cell (net/worldSync.ts) goes the same way: the worker takes it after the batch and over it. The first of either after a batch
// is what became of the batch there.
const since = new Map<string, { order: number; take?: TakeId; friend?: true }[]>();
const keyOf = (c: Point) => `${c.x}_${c.y}_${c.z}`;
// A chest's voxel is wood and its `chests` entry is written only on the placement's answer, so a mine of the cell before
// that answer cannot tell the chest from wood by the store; the batch says at the post what its cells will drop. Every
// owed fill holds its cell's entry until a mine takes it: the worker refuses a later fill of a cell an earlier one
// filled, so that later fill's drop must not stand for the block the worker holds.
const owedDrops = new Map<string, { drop?: Drop; order: number }>();

/** What a placement still owed its answer will drop when mined (`'chest'`), or undefined. The mine that asks takes it:
 *  the cell's block is gone after that mine, so a later block in that cell drops as itself. */
export function takeOwedDrop(key: string) {
  const owedDrop = owedDrops.get(key);
  owedDrops.delete(key);
  return owedDrop?.drop;
}

/** Whether a placement at `key` is still owed its answer: the worker may hold its block, which the record does not. */
export const fillOwed = (key: string) => owedDrops.has(key);

/** Whether a batch is still waiting on the worker: a block placed a moment ago is not in the record until its answer lands. */
export const editsOwed = () => owed > 0;

function came(keys: readonly string[], by: { take?: TakeId; friend?: true }) {
  lastPosted += 1;
  if (owed === 0) return;
  for (const k of keys) { since.set(k, [...since.get(k) ?? [], { order: lastPosted, ...by }]); owedDrops.delete(k); } // what stood there is gone
}
/** A writer that records its cells at the click (the single mine, the dragon's smash): they are recorded after every batch still owed, whose
 *  answers must not write over them. `take`: the player's own, which has taken up what such a batch set there, or stands for what it took. */
export const recordingAtClick = (keys: readonly string[], take?: TakeId) => came(keys, { take });
/** A friend's change to these cells goes to the worker now: a batch still owed changed nothing there, whatever it answers. What it took is
 *  the friend's, and what it set is not in the world. */
export const friendsWord = (keys: readonly string[]) => came(keys, { friend: true });

/** One batch: a block (0 removes) for every cell. `seq` numbers a placement, `drop` is what its cells give back when mined. */
export interface CellBatch { blockType: number; cells: readonly (Point & { seq?: number })[]; drop?: Drop }
/** The worker's answer, as indices into the batch's cells: those it changed and no friend has since, those of them this answer may record, and each
 *  block a removal took; and which take of the player's own answers for which of the others now. */
type Applied = (applied: number[], recordable: number[], broken: BrokenBlock[], over?: ReadonlyMap<number, TakeId>) => void;
/** Sends a batch (world/Terrain.jsx hands it to the verbs). */
export type EditCells = (edit: CellBatch, onApplied: Applied) => void;

/** `post` is the worker's postMessage; `onBroken` hears a lone `block_broken` (a single mine's, the smash's). */
export function createCellEdits(post: (msg: ToLand) => void, { onBroken }: { onBroken?: (block: BrokenBlock) => void } = {}) {
  let lastId = 0;
  const waiting = new Map<number, { onApplied: Applied; order: number; cells: CellBatch['cells'] }>();
  const edits = {
    request(edit: CellBatch, onApplied: Applied) {
      const id = (lastId += 1);
      lastPosted += 1;
      owed += 1;
      // Registered before the post: a worker answered in the same call (the unit suite's) settles at once.
      waiting.set(id, { onApplied, order: lastPosted, cells: edit.cells });
      if (edit.blockType !== 0) {
        for (const c of edit.cells) if (!owedDrops.has(keyOf(c))) owedDrops.set(keyOf(c), { drop: edit.drop, order: lastPosted });
      }
      post({ type: 'edit_cells', payload: { id, blockType: edit.blockType, cells: edit.cells } });
    },
    /** The worker's `cells_edited` reply. */
    settle({ id, applied, broken = [] }: { id: number; applied: number[]; broken?: BrokenBlock[] }) {
      const w = waiting.get(id);
      if (!w) return;
      waiting.delete(id);
      owed -= 1;
      const then = (c: Point) => since.get(keyOf(c))?.find((e) => e.order > w.order);
      const stands = applied.filter((i) => !then(w.cells[i])?.friend), kept = broken.filter((b) => !then(b)?.friend);
      const recordable = stands.filter((i) => !then(w.cells[i])), over = new Map<number, TakeId>();
      for (const i of stands) { const take = then(w.cells[i])?.take; if (take !== undefined) over.set(i, take); }
      for (const c of w.cells) if (owedDrops.get(keyOf(c))?.order === w.order) owedDrops.delete(keyOf(c));
      if (owed === 0) { since.clear(); owedDrops.clear(); }
      w.onApplied(stands, recordable, kept, over);
    },
    /** Every worker message the build verbs wait on, heard for as long as the worker lives (Terrain.jsx). */
    heard(msg: FromLand) {
      if (msg.type === 'cells_edited') edits.settle(msg.payload);
      else if (msg.type === 'block_broken') onBroken?.(msg.payload);
    },
  };
  return edits;
}
