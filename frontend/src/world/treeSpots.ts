// Which generated trees still stand, for the mesher and the tree field (render/trees/forest.js). The terrain worker keeps
// a record of every tree it grows (the cells it wrote and what it wrote there), and the tree stays a block structure in
// the chunk's data: collision rules, picking, chopping and drops read those blocks as they always did. At mesh time a
// tree whose trunk is whole is drawn as a grown tree instead (render/trees): its cells leave the copy the mesher reads, and its
// spot joins the chunk's `trees` array. Break a trunk cell and the rest of the tree draws as cubes again.
import { TREE_STRIDE } from './treeKinds.ts';

/** A tree the worker grew: chunk-local x and z, the y its trunk starts at, its kind's number, a seed in [0, 1), and the
 *  cells it wrote with the block written to each. */
export interface TreeRecord { x: number; y: number; z: number; kind: number; seed: number; cells: Int32Array; vals: Uint8Array }

const WOOD = 6;

export function treeRecord(x: number, y: number, z: number, kind: number, seed: number, cells: Iterable<number>, vals: Iterable<number>): TreeRecord {
  return { x, y, z, kind, seed, cells: Int32Array.from(cells), vals: Uint8Array.from(vals) };
}

/** A trunk of more cells than this is a great tree's: it stands while this share of it does, so one cell cut from a trunk
 *  three metres thick is a notch and not a fall. */
const GREAT_CELLS = 40;
const GREAT_STANDS = 0.7;

/** Whether a tree still stands: every trunk cell it wrote is still wood (of a great tree, most of them), and half its leaves
 *  are there: stripped of them it is drawn as the cells that are left, not in full leaf. */
export function treeStands(blocks: Uint8Array, rec: TreeRecord) {
  let trunk = 0, whole = 0, leaves = 0;
  for (let i = 0; i < rec.cells.length; i++) {
    if (rec.vals[i] !== WOOD) { if (blocks[rec.cells[i]] === rec.vals[i]) leaves += 1; continue; }
    trunk += 1;
    if (blocks[rec.cells[i]] === WOOD) whole += 1;
  }
  return trunk > 0 && whole >= (trunk > GREAT_CELLS ? trunk * GREAT_STANDS : trunk) && leaves * 2 >= rec.cells.length - trunk;
}

/**
 * The blocks the mesher draws, the chunk's tree spots, and the trees' own cells. `footY(rec)` is the world y the model
 * stands on. A standing tree's cells that still hold what it wrote leave the drawn copy for `shape` (a cell the player
 * has since filled with something else is drawn), so the chunk's collider can still be built from them: the drawn mesh
 * and the trees' shape together are the solid the chunk was before. With no standing tree the chunk's own blocks are
 * returned, uncopied, and `shape` is null. `scratch` ({ drawn, shape }, each as long as `blocks`) is written and returned
 * in place of two new arrays, for a caller done with the last answer.
 */
export function standingTrees(blocks: Uint8Array, records: readonly TreeRecord[] | null | undefined, { originX, originZ, footY, scratch }: {
  originX: number; originZ: number; footY(rec: TreeRecord): number; scratch?: { drawn: Uint8Array; shape: Uint8Array };
}): { drawn: Uint8Array; spots: Float32Array; shape: Uint8Array | null } {
  const none = { drawn: blocks, spots: new Float32Array(0), shape: null };
  if (!records || records.length === 0) return none;
  const up = records.filter((rec) => treeStands(blocks, rec));
  if (up.length === 0) return none;
  const { drawn, shape } = scratch ?? { drawn: new Uint8Array(blocks.length), shape: new Uint8Array(blocks.length) };
  drawn.set(blocks);
  shape.fill(0);
  const spots = new Float32Array(up.length * TREE_STRIDE);
  up.forEach((rec, t) => {
    for (let i = 0; i < rec.cells.length; i++) {
      const c = rec.cells[i];
      if (drawn[c] !== rec.vals[i]) continue;
      drawn[c] = 0;
      shape[c] = rec.vals[i];
    }
    spots.set([originX + rec.x + 0.5, footY(rec), originZ + rec.z + 0.5, rec.kind, rec.seed], t * TREE_STRIDE);
  });
  return { drawn, spots, shape };
}
