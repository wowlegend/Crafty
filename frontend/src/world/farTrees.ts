// farTrees.ts: the trees past the loaded chunks, planted by the generator's own rule (world/treePlanting.ts) without
// building a chunk: a tree drawn on a hill 600 m off is the tree, in its own size and turn, that stands there when the
// player arrives. tests/world/far-trees.test.js holds the two to each other. Pure.
import { CHUNK_SIZE } from './chunkLayout.ts';
import type { BlockId } from './blockIds.ts';
import { columnSurface } from './columnSurface.ts';
import { vegRandom, type Noise } from './worldNoise.ts';
import { TREE_KIND } from './treeKinds.ts';
import { plantChunk } from './treePlanting.ts';
import { treeFelled, type FarEdits } from './farEdits.ts';
import { makeTree } from '../render/trees/forest.js';

/** Metres a side of a tile of far trees. */
export const TREE_TILE = 128;
/** Numbers per tree: x, the ground y it stands on, z, its size; its turn (radians), hue, value, and packTree's. */
export const FAR_TREE_STRIDE = 8;
/** The share of trees that stand for all of them past the full ring. */
const THIN_KEEP = 0.22;
/** How many of a kind's grown shapes are seen from afar (render/trees/growTree.ts VARIANTS). */
export const FAR_SHAPES = 2;
/** A tree's foot stands this far under the smooth surface (terrain.worker.ts treeFootY). */
export const FOOT = 0.15;

/** Every tree of chunk (cx, cz): `emit(x, y, z, kind number, seed)`, x and z the trunk's middle. The great trees are the
 *  near forest's to draw at every distance (render/TreeField.tsx), and those `edits` says were felled are left out. Returns how
 *  many it left out, and of how many. */
export function chunkTrees(noise2D: Noise, seed: number, cx: number, cz: number, emit: (x: number, y: number, z: number, kind: number, seed: number) => void, edits: FarEdits | null = null) {
  const touched = !!edits?.touched(cx, cz);
  let felled = 0, rooted = 0;
  const tops = new Map<number, { y: number; block: BlockId; groundY: number }>();
  const surfaceAt = (x: number, z: number) => {
    const key = x * 65536 + z;
    let top = tops.get(key);
    if (!top) { const c = columnSurface(noise2D, x, z); tops.set(key, top = { y: c.surfaceY, block: c.surfaceBlock, groundY: c.groundY }); }
    return top;
  };
  for (const t of plantChunk({ noise2D, hash: (x: number, z: number, salt: number) => vegRandom(seed, x, z, salt), cx, cz, surfaceAt })) {
    if (t.kind === 'great' || t.seed >= 1) continue;
    const top = surfaceAt(t.x, t.z);
    rooted += 1;
    if (edits && touched && treeFelled(edits.at, t.kind, vegRandom(seed, t.x, t.z, 2), t.x, top.y, t.z)) { felled += 1; continue; }
    emit(t.x + 0.5, top.groundY + 0.5 - FOOT, t.z + 0.5, TREE_KIND[t.kind], t.seed);
  }
  return { felled, rooted };
}

/** Which picture (kind and shape) and whether the tree survives thinning, in the whole part, and a phase in the fraction. */
const packTree = (kind: number, shape: number, kept: boolean, phase: number) => (kind * FAR_SHAPES + shape) * 2 + (kept ? 1 : 0) + Math.min(0.998, phase);

/** `data` holds FAR_TREE_STRIDE numbers a tree. */
export interface TreeTile { data: Float32Array<ArrayBuffer>; count: number; kept: number }
/** One tile's trees, the ones that survive thinning first. */
export function tileTrees(noise2D: Noise, seed: number, tx: number, tz: number, edits: FarEdits | null = null): TreeTile {
  const kept: number[] = [], rest: number[] = [];
  const n = TREE_TILE / CHUNK_SIZE;
  for (let cz = tz * n; cz < (tz + 1) * n; cz++) {
    for (let cx = tx * n; cx < (tx + 1) * n; cx++) {
      chunkTrees(noise2D, seed, cx, cz, (x, y, z, kind, s) => {
        const keep = vegRandom(seed, Math.floor(x), Math.floor(z), 11) < THIN_KEEP;
        const t = makeTree(x, y, z, kind, s);
        if (!t) return;
        const [, , , size, c, sn, , , hue, value, phase] = t.data;
        const shape = Number(t.shape.slice(t.shape.indexOf('-') + 1)) % FAR_SHAPES;
        (keep ? kept : rest).push(x, y, z, size, Math.atan2(sn, c), hue, value, packTree(kind, shape, keep, phase));
      }, edits);
    }
  }
  return { data: Float32Array.from([...kept, ...rest]), count: (kept.length + rest.length) / FAR_TREE_STRIDE, kept: kept.length / FAR_TREE_STRIDE };
}

/** A tile without the trees whose foot is where `shut` says. */
export function without(tile: TreeTile, shut: (x: number, y: number, z: number) => boolean): TreeTile {
  const { data } = tile, left: number[] = [];
  let kept = 0;
  for (let o = 0; o < data.length; o += FAR_TREE_STRIDE) if (!shut(data[o], data[o + 1] + FOOT, data[o + 2])) { left.push(...data.subarray(o, o + FAR_TREE_STRIDE)); if (o < tile.kept * FAR_TREE_STRIDE) kept += 1; }
  return left.length === data.length ? tile : { data: Float32Array.from(left), count: left.length / FAR_TREE_STRIDE, kept };
}
