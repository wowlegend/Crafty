// Unpacks the trees' textures and grows their shapes off the main thread: a shape is grown the first time a tree of it
// comes into the world (render/TreeField.tsx).
import type { Tell } from '../../utils/helper.worker.ts';
import { growTree } from './growTree.ts';
import { growRuin } from './ruins.ts';
import { isRuin, type RuinKind } from './ruinsHere.ts';
import type { TreeKind } from './forest.ts';
import { fetchLeafLayers, type LeafSize } from './leafLayers.ts';
import { cutTree, type TreePart } from './cutTree.ts';
import { LEAFLESS, type Grown } from './treeGeometry.ts';
import { CUT } from '../../world/treeCut.ts';

/** What is asked of it: the leaf and bark layers, or a shape at one of its levels, or a `part` of it as an axe makes them. */
type Ask = { type: 'layers'; size: LeafSize } | { type: 'shape'; kind: TreeKind | RuinKind; variant: number; level: number; /** For its picture (world/farTreeAtlas.ts). */ sits?: boolean; part?: undefined } | { type: 'shape'; kind: TreeKind; variant: number; part: TreePart };

export const job = (data: Ask, tell: Tell): unknown => {
  if (data.type === 'layers') return fetchLeafLayers(data.size).then((layers) => tell({ type: data.type, layers }, [...layers.detail, ...layers.relief].map((l) => l.data.buffer), !layers.lost));
  const { kind, variant } = data;
  // `from`: the level of the first of what was grown.
  const send = (shape: string, from: number, grown: readonly Grown[], twigs?: Uint32Array) => tell({ type: 'shape', shape, from, grown, twigs }, grown.flatMap((g) => [g.place.buffer, g.look.buffer, g.index.buffer]) as ArrayBuffer[]);
  if (data.part) {
    const { kind: tree, part } = data; // the stump stands on, near and far; the rest is only ever seen by whoever felled it
    return send(`${kind}-${variant}-${part}`, 0, (part === 'stump' ? [0, 1, 2] : [0]).map((level) => cutTree(growTree(tree, variant, level), tree, part, CUT[tree])));
  }
  const grow = (level: number, leafless = false) => (isRuin(kind) ? growRuin(kind, variant, level, leafless) : growTree(kind, variant, level, leafless, data.sits));
  if (data.level < LEAFLESS) return send(`${kind}-${variant}`, data.level, [grow(data.level)]);
  const [near, mid] = [grow(0, true), grow(1, true)].map(({ place, look, index, twigs }) => ({ grown: { place, look, index }, twigs }));
  return send(`${kind}-${variant}`, LEAFLESS, [near.grown, mid.grown], near.twigs ?? undefined);
};
