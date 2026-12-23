// The leaf and bark arrays (leafLayers.js), read and unpacked once for everything that wears them: the forest, the pictures
// of the far trees, the bushes and the fallen leaves.
import type { CompressedArrayTexture } from 'three';
import TreeModelsWorker from './treeModels.worker.js?worker';
import { leafTexture } from './treeGeometry.js';
import { SLOT_RETRIES, SLOT_RETRY_MS } from '../../ui/panels/lazyPanels.js';

interface Level { data: Uint8Array; width: number; height: number }
export interface FoliageLayers { detail: Level[]; relief: Level[] }
export interface FoliageTextures { detail: CompressedArrayTexture; relief: CompressedArrayTexture }

let coming: Promise<FoliageLayers> | null = null;
export function foliageLayers(): Promise<FoliageLayers> {
  coming ??= new Promise((resolve) => {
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
  return coming;
}

const made = new WeakMap<FoliageLayers, FoliageTextures[]>();
/** The arrays on the card, shared: nobody who asks disposes them. The finest mip is three quarters of the memory, and only
 *  the high tier holds it. */
export function foliageTextures(layers: FoliageLayers, tier: string): FoliageTextures {
  const from = tier === 'high' || layers.detail[0].width < 512 ? 0 : 1;
  const held = made.get(layers) ?? [];
  made.set(layers, held);
  held[from] ??= { detail: leafTexture(layers.detail.slice(from)), relief: leafTexture(layers.relief.slice(from), 1) };
  return held[from];
}
