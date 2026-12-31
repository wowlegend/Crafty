// treeCut.ts: when a tree is down, and what it leaves. A tree is cells of wood and leaves underneath (world/treePlanting.ts), and it
// is never drawn as them: cut through at any height it falls whole, and its stump stays unless the cut took that too. The terrain
// worker, the far land and the great trees all ask here, so a tree that fell up close has fallen from afar. Pure.
import type { TreeKind } from './treeKinds.ts';

/** What is left of a tree: all of it, its stump, or nothing. */
export type TreeLeft = 'whole' | 'stump' | 'gone';

const of = new Uint8Array(32), cut = new Uint8Array(32);
/** A trunk of `n` cells: `layer(i)` how many cells up the i-th is, `edited(i)` whether somebody has changed it since it grew. A
 *  layer gone by more than half is a cut through; `dug` says that the ground under the trunk was dug out, whatever fills the hole now. */
export function trunkLeft(n: number, layer: (i: number) => number, edited: (i: number) => boolean, dug = false): TreeLeft {
  if (dug) return 'gone';
  let any = false;
  of.fill(0); cut.fill(0);
  for (let i = 0; i < n; i++) {
    const l = layer(i);
    of[l] += 1;
    if (edited(i)) { cut[l] += 1; any = true; }
  }
  if (!any) return 'whole';
  for (let l = 0; l < of.length; l++) if (cut[l] * 2 > of[l]) return l === 0 || cut[0] * 2 > of[0] ? 'gone' : 'stump';
  return 'whole';
}

/** A stump in a chunk's `trees` is its tree's kind and this. */
export const STUMP = 100;

/** The least and the most a kind is scaled by. */
export const SCALE: Readonly<Record<TreeKind, readonly [least: number, most: number]>> = {
  oak: [0.82, 1.22], birch: [0.8, 1.18], maple: [0.8, 1.2], pine: [0.72, 1.24], snowpine: [0.7, 1.2], jungle: [0.8, 1.2], acacia: [0.85, 1.25],
  willow: [0.85, 1.2], palm: [0.8, 1.2], snag: [0.8, 1.3], sapling: [0.7, 1.35], bigcap: [0.8, 1.35], stool: [0.8, 1.2], great: [1.2, 1.38], coral: [1.22, 1.22], coralbare: [1.22, 1.22],
};
/** Where a kind is cut, and how thick it is there, metres at scale 1 (render/trees/growTree.ts grows them so). */
export const CUT: Readonly<Record<TreeKind, readonly [height: number, radius: number]>> = {
  oak: [0.75, 0.42], birch: [0.7, 0.17], maple: [0.7, 0.26], pine: [0.75, 0.28], snowpine: [0.75, 0.26], jungle: [0.95, 0.55], acacia: [0.65, 0.28],
  willow: [0.7, 0.4], palm: [0.65, 0.25], snag: [0.7, 0.37], sapling: [0.28, 0.06], bigcap: [0.8, 0.62], stool: [0.3, 0.19], great: [1.25, 1.9], coral: [0.7, 0.26], coralbare: [0.7, 0.26],
};
/** Blows that fell a kind, and that clear its stump. */
export const BLOWS: Readonly<Record<TreeKind, readonly [fell: number, clear: number]>> = {
  oak: [4, 2], birch: [3, 1], maple: [3, 2], pine: [4, 2], snowpine: [4, 2], jungle: [5, 3], acacia: [3, 2], willow: [4, 2], palm: [3, 1], snag: [2, 2],
  sapling: [1, 1], bigcap: [3, 1], stool: [1, 1], great: [12, 6], coral: [3, 2], coralbare: [3, 2],
};

const frac = (v: number) => v - Math.floor(v);
/** The n-th draw from a tree's seed. */
export const drawOf = (seed: number, n: number) => frac(Math.sin((seed + 0.137) * (127.1 + n * 74.7)) * 43758.5453);
/** A trunk thinner than this at the cut is pushed through and stops nobody, metres: a sapling's. */
const ARM_M = 0.12;
export const isSolid = (kind: TreeKind) => CUT[kind][1] >= ARM_M;
/** How far a trunk or a stump keeps a body off, metres: as thick as it is drawn. Each was once a whole cell wide, a birch with a third of a metre of
 *  bark too, with a slab of leaves at head height: whoever ran through a wood ran into one invisible box after another. */
export const trunkRadius = (kind: TreeKind, seed: number) => CUT[kind][1] * treeScale(kind, seed);
/** A tree whose seed is over 1 is so many times as big as another: the towers among the mushrooms of the great caps (treePlanting.ts). */
const TITAN = 3.6;
export const isTitan = (seed: number) => seed >= 1;
/** How big the tree of a seed stands. */
export const treeScale = (kind: TreeKind, seed: number) => { const [lo, hi] = SCALE[kind]; return (lo + (hi - lo) * drawOf(seed, 4)) * (isTitan(seed) ? TITAN : 1); };
