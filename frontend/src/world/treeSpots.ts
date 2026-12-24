// The generated trees of a chunk, for the mesher and the tree field (render/trees/forest.ts). The terrain worker keeps a record
// of every tree it grows (the cells it wrote and what it wrote there): collision rules, picking and placing read those cells. They
// are never drawn: a whole tree is drawn as a grown one, a felled one as its stump, and a tree that is down has no cells but its stump's
// (world/treeCut.ts says which is which, by what was changed).
import { TREE_KINDS, TREE_STRIDE } from './treeKinds.ts';
import { CHUNK_AREA, CHUNK_SIZE } from './chunkLayout.ts';
import { CUT, STUMP, isSolid, treeScale, trunkLeft, trunkRadius, type TreeLeft } from './treeCut.ts';

/** A tree the worker grew: chunk-local x and z, the y its trunk starts at, its kind's number, a seed in [0, 1), the
 *  cells it wrote with the block written to each, and what is left of it. */
export interface TreeRecord { x: number; y: number; z: number; kind: number; seed: number; cells: Int32Array; vals: Uint8Array; left: TreeLeft }

const WOOD = 6;

export function treeRecord(x: number, y: number, z: number, kind: number, seed: number, cells: Iterable<number>, vals: Iterable<number>): TreeRecord {
  return { x, y, z, kind, seed, cells: Int32Array.from(cells), vals: Uint8Array.from(vals), left: 'whole' };
}

/** The cell of ground a trunk stands on. */
export const rootOf = (rec: TreeRecord) => (rec.y - 1) * CHUNK_AREA + rec.z * CHUNK_SIZE + rec.x;
/** How many cells up a tree's cell is. */
const layerOf = (rec: TreeRecord, i: number) => Math.floor(rec.cells[i] / CHUNK_AREA) - rec.y;
/** The trunk's cells, as places in the record: it lists them before the leaves. */
export function trunkOf(rec: TreeRecord) { let n = 0; while (n < rec.vals.length && rec.vals[n] === WOOD) n += 1; return n; }

/** What is left of a tree in a chunk whose cells were changed so (cell to block, the worker's edit table). */
export function treeLeft(rec: TreeRecord, edits: ReadonlyMap<number, number> | null | undefined): TreeLeft {
  if (!edits?.size) return 'whole';
  const n = trunkOf(rec);
  if (n === 0) return 'gone';
  return trunkLeft(n, (i) => layerOf(rec, i), (i) => edits.has(rec.cells[i]), edits.has(rootOf(rec)));
}

/** Brings a tree up to its chunk's edits: what is left of it is told, and of a felled one every cell the fall takes leaves
 *  `blocks`. Answers how many cells of wood and of leaves that was, or null when nothing has changed. */
export function settleTree(blocks: Uint8Array, rec: TreeRecord, edits: ReadonlyMap<number, number> | null | undefined) {
  const left = treeLeft(rec, edits);
  if (left === rec.left) return null;
  rec.left = left;
  const took = { wood: 0, leaves: 0 };
  for (let i = 0; i < rec.cells.length; i++) {
    const c = rec.cells[i], wood = rec.vals[i] === WOOD;
    if (blocks[c] !== rec.vals[i] || edits?.has(c) || (left === 'stump' && wood && layerOf(rec, i) === 0)) continue;
    blocks[c] = 0;
    took[wood ? 'wood' : 'leaves'] += 1;
  }
  return took;
}

/** Whether a cell is a stump's, and still the wood it grew: a block may be set there, in the stump's place. */
export const stumpHolds = (rec: TreeRecord, cell: number, edits: ReadonlyMap<number, number> | null | undefined) =>
  rec.left === 'stump' && !edits?.has(cell) && rec.cells.some((c, i) => c === cell && rec.vals[i] === WOOD && layerOf(rec, i) === 0);

/** The cells a feller's last blow takes: the trunk over its stump, or what is left of a stump. */
export function cutLayer(rec: TreeRecord) {
  const n = trunkOf(rec), out: number[] = [];
  let at = 0;
  if (rec.left === 'whole') for (let i = 0; i < n && !at; i++) at = layerOf(rec, i);
  for (let i = 0; i < n; i++) if (layerOf(rec, i) === at) out.push(rec.cells[i]);
  return out;
}

/**
 * The blocks the mesher draws, the chunk's tree spots, and how high each trunk stands, metres (0 for a stump). `footY(rec)` is the world y the
 * model stands on. A tree's cells leave the drawn copy: its solid is its own (withTrunks). One that `edits` changed since is a player's own block
 * and is drawn. With no tree the chunk's own blocks are returned, uncopied. `scratch`, as long as `blocks`, is written and returned in place of a
 * new array, for a caller done with the last answer.
 */
export function standingTrees(blocks: Uint8Array, records: readonly TreeRecord[] | null | undefined, { originX, originZ, footY, edits, scratch }: {
  originX: number; originZ: number; footY(rec: TreeRecord): number; edits?: ReadonlyMap<number, number> | null; scratch?: Uint8Array;
}): { drawn: Uint8Array; spots: Float32Array; tall: Float32Array } {
  const up = records?.filter((rec) => rec.left !== 'gone') ?? [];
  if (up.length === 0) return { drawn: blocks, spots: new Float32Array(0), tall: new Float32Array(0) };
  const drawn = scratch ?? new Uint8Array(blocks.length);
  drawn.set(blocks);
  const spots = new Float32Array(up.length * TREE_STRIDE), tall = new Float32Array(up.length);
  up.forEach((rec, t) => {
    for (let i = 0; i < rec.cells.length; i++) if (drawn[rec.cells[i]] === rec.vals[i] && !edits?.has(rec.cells[i])) drawn[rec.cells[i]] = 0;
    if (rec.left === 'whole') tall[t] = layerOf(rec, trunkOf(rec) - 1) + 1; // it lists its trunk from the foot up
    spots.set([originX + rec.x + 0.5, footY(rec), originZ + rec.z + 0.5, rec.left === 'stump' ? rec.kind + STUMP : rec.kind, rec.seed], t * TREE_STRIDE);
  });
  return { drawn, spots, tall };
}

const SIDES = 8;
/** `shape` (chunk-local, or null) with an eight-sided post for each trunk and each stump among `trees`, as thick as it is drawn: a body slides round
 *  it, steps on the stump, and passes a sapling as it passes a bush. The crown is air to everybody. */
export function withTrunks<S extends { positions: Float32Array; indices: Uint32Array }>(shape: S | null, trees: Float32Array, tall: Float32Array, cx: number, cz: number) {
  const p: number[] = [], ix: number[] = [], base = shape ? shape.positions.length / 3 : 0;
  for (let t = 0; t < trees.length; t += TREE_STRIDE) {
    const cut = trees[t + 3] >= STUMP, kind = TREE_KINDS[trees[t + 3] - (cut ? STUMP : 0)], seed = trees[t + 4];
    if (!isSolid(kind)) continue;
    const r = trunkRadius(kind, seed), top = trees[t + 1] + (cut ? CUT[kind][0] * treeScale(kind, seed) : tall[t / TREE_STRIDE]);
    const x = trees[t] - cx * CHUNK_SIZE, z = trees[t + 2] - cz * CHUNK_SIZE, first = base + p.length / 3;
    for (const y of [trees[t + 1] - 0.3, top]) for (let j = 0; j < SIDES; j++) { const a = ((j + 0.5) / SIDES) * Math.PI * 2; p.push(x + Math.cos(a) * r, y, z + Math.sin(a) * r); }
    for (let j = 0; j < SIDES; j++) { const a0 = first + j, a1 = first + ((j + 1) % SIDES), b0 = a0 + SIDES, b1 = a1 + SIDES; ix.push(a0, b0, a1, a1, b0, b1); }
    for (let j = 1; j + 1 < SIDES; j++) { ix.push(first + SIDES, first + SIDES + j + 1, first + SIDES + j); ix.push(first, first + j, first + j + 1); }
  }
  if (p.length === 0) return shape;
  const positions = new Float32Array(base * 3 + p.length), indices = new Uint32Array((shape ? shape.indices.length : 0) + ix.length);
  if (shape) { positions.set(shape.positions); indices.set(shape.indices); }
  positions.set(p, base * 3);
  indices.set(ix, shape ? shape.indices.length : 0);
  return { positions, indices };
}
