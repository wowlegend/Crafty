// Paints the trees' texture and grows their shapes off the main thread: a shape is grown the first time a tree of it
// comes into the world (render/TreeField.jsx).
import { growTree } from './growTree.js';
import { paintLeafLayers } from './leafLayers.js';

self.onmessage = ({ data: { type, kind, variant } }) => {
  if (type === 'layers') {
    const levels = paintLeafLayers();
    self.postMessage({ type, levels }, levels.map((l) => l.data.buffer));
    return;
  }
  const grown = [0, 1, 2].map((level) => growTree(kind, variant, level));
  self.postMessage({ type: 'shape', shape: `${kind}-${variant}`, grown }, grown.flatMap((g) => [g.place.buffer, g.look.buffer, g.index.buffer]));
};
