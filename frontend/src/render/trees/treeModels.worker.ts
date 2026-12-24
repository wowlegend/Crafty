// Unpacks the trees' textures and grows their shapes off the main thread: a shape is grown the first time a tree of it
// comes into the world (render/TreeField.tsx).
import { growTree } from './growTree.ts';
import { growRuin } from './ruins.ts';
import { isRuin, type RuinKind } from './ruinsHere.ts';
import type { TreeKind } from './forest.ts';
import { fetchLeafLayers } from './leafLayers.ts';
import { cutTree, type TreePart } from './cutTree.ts';
import { CUT } from '../../world/treeCut.ts';

/** What is asked of it: the leaf and bark layers, or one shape at its three levels (`level`: that one alone), and `apart` after them its near and its mid level without their leaves, with the twigs those grow on (render/sward); a `part` of it in place of the whole, as an axe makes them. */
type Ask = { type: 'layers' } | { type: 'shape'; kind: TreeKind | RuinKind; variant: number; level?: number; apart?: boolean; part?: TreePart };

self.onmessage = ({ data }: MessageEvent<Ask>) => {
  if (data.type === 'layers') {
    fetchLeafLayers().then((layers) => self.postMessage({ type: data.type, layers }, { transfer: [...layers.detail, ...layers.relief].map((l) => l.data.buffer) }));
    return;
  }
  const { kind, variant, level: only, apart, part } = data;
  if (part && !isRuin(kind)) {
    const cut = [0, 1, 2].map((level) => cutTree(growTree(kind, variant, level), kind, part, CUT[kind]));
    self.postMessage({ type: 'shape', shape: `${kind}-${variant}-${part}`, grown: cut }, { transfer: cut.flatMap((g) => [g.place.buffer, g.look.buffer, g.index.buffer]) });
    return;
  }
  const grow = (level: number, leafless = false) => (isRuin(kind) ? growRuin(kind, variant, level, leafless) : growTree(kind, variant, level, leafless));
  const grown = (only === undefined ? [0, 1, 2] : [only]).map((level) => grow(level));
  if (apart) grown.push(grow(0, true), grow(1, true));
  self.postMessage({ type: 'shape', shape: `${kind}-${variant}`, grown, twigs: grown[3]?.twigs }, { transfer: grown.flatMap((g) => [g.place.buffer, g.look.buffer, g.index.buffer]) });
};
