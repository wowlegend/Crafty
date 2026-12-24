// The leaf and bark arrays (leafLayers.js), read and unpacked once for everything that wears them: the forest, the pictures
// of the far trees, the bushes and the fallen leaves.
import type { CompressedArrayTexture } from 'three';
import type { LeafLayers } from './leafLayers.ts';
import TreeModelsWorker from './treeModels.worker.ts?worker';
import { leafTexture } from './treeGeometry.ts';
import { dataCopy, letGo, together } from '../letGo.ts';
import { SLOT_RETRIES, SLOT_RETRY_MS } from '../../utils/late.ts';

export type FoliageLayers = LeafLayers;
export interface FoliageTextures { detail: CompressedArrayTexture; relief: CompressedArrayTexture }

const readLayers = () => new Promise<FoliageLayers>((resolve) => {
  // Its script or its pictures can fail to come: asked for again as a lost chunk is (ui/panels/lazyPanels.js).
  const ask = (lost: number) => {
    const worker = new TreeModelsWorker();
    worker.onmessage = ({ data }: MessageEvent) => { worker.terminate(); resolve(data.layers); };
    worker.onerror = () => {
      worker.terminate();
      if (lost < SLOT_RETRIES) setTimeout(ask, SLOT_RETRY_MS * 2 ** lost, lost + 1);
    };
    worker.postMessage({ type: 'layers' });
  };
  ask(0);
});
let coming: Promise<FoliageLayers> | null = null;
export const foliageLayers = () => { coming ??= readLayers(); return coming; };
/** Unpacking the two takes over 100 MB, so a card that comes back has them from one read. */
const readBoth = together(readLayers);

const made = new WeakMap<FoliageLayers, FoliageTextures[]>();
/** The arrays on the card, shared: nobody who asks disposes them. The finest mip is three quarters of the memory, and only
 *  the high tier holds it. */
export function foliageTextures(layers: FoliageLayers, tier: string): FoliageTextures {
  const from = tier === 'high' || layers.detail[0].width < 512 ? 0 : 1;
  const held = made.get(layers) ?? [];
  made.set(layers, held);
  const worn = (name: keyof FoliageLayers, anisotropy?: number) => {
    const all = layers[name], levels = all.slice(from), copy = dataCopy(levels, async () => (await readBoth())[name].slice(from).map((l) => l.data));
    return letGo(leafTexture(levels, anisotropy), { ...copy, drop: dataCopy(all, () => Promise.resolve([])).drop }); // the finest too, where this tier has no use for it
  };
  held[from] ??= { detail: worn('detail'), relief: worn('relief', 1) };
  return held[from];
}
