// Unpacks the trees' textures and grows their shapes off the main thread: a shape is grown the first time a tree of it
// comes into the world (render/TreeField.jsx).
import { growTree } from './growTree.js';
import type { TreeKind } from './forest.ts';
import { fetchLeafLayers } from './leafLayers.ts';

/** What is asked of it: the leaf and bark layers, or one shape at its three levels. */
type Ask = { type: 'layers' } | { type: 'shape'; kind: TreeKind; variant: number };

self.onmessage = ({ data }: MessageEvent<Ask>) => {
  if (data.type === 'layers') {
    fetchLeafLayers().then((layers) => self.postMessage({ type: data.type, layers }, { transfer: [...layers.detail, ...layers.relief].map((l) => l.data.buffer) }));
    return;
  }
  const { kind, variant } = data;
  const grown = [0, 1, 2].map((level) => growTree(kind, variant, level));
  self.postMessage({ type: 'shape', shape: `${kind}-${variant}`, grown }, { transfer: grown.flatMap((g) => [g.place.buffer, g.look.buffer, g.index.buffer]) });
};
