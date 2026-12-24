// The leaf and bark arrays (leafLayers.js), read and unpacked once for everything that wears them: the forest, the pictures
// of the far trees, the bushes and the fallen leaves.
import type { CompressedArrayTexture } from 'three';
import { LAYERS, type LeafLayers } from './leafLayers.ts';
import { packLevels } from '../packPictures.ts';
import TreeModelsWorker from './treeModels.worker.ts?worker';
import { leafTexture } from './treeGeometry.ts';
import { dataCopy, letGo, parkedCopy, type Copy } from '../letGo.ts';
import { SLOT_RETRIES, SLOT_RETRY_MS } from '../../utils/late.ts';

export type FoliageLayers = LeafLayers;
export interface FoliageTextures { detail: CompressedArrayTexture; relief: CompressedArrayTexture }

const readPlain = () => new Promise<FoliageLayers>((resolve) => {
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
/** Packed by the graphics chip where it can: 14 MB of its memory in place of 56 at the finest. */
async function readLayers(): Promise<FoliageLayers> {
  const plain = await readPlain();
  try {
    const detail = await packLevels(plain.detail, LAYERS.length, false), relief = detail && await packLevels(plain.relief, LAYERS.length, false);
    return detail && relief ? { detail: detail.levels, relief: relief.levels, format: detail.format } : plain;
  } catch (error) { console.error('The leaves stay plain:', error); return plain; }
}
let coming: Promise<FoliageLayers> | null = null;
export const foliageLayers = () => { coming ??= readLayers(); return coming; };

const made = new WeakMap<FoliageLayers, FoliageTextures[]>();
const parked = new WeakMap<FoliageLayers['detail'], Copy>(); // packed levels: another card may not pack them alike
/** The arrays on the card, shared: nobody who asks disposes them. The finest mip is three quarters of the memory, and only
 *  the high tier holds it. */
export function foliageTextures(layers: FoliageLayers, tier: string): FoliageTextures {
  const from = tier === 'high' || layers.detail[0].width < 512 ? 0 : 1;
  const held = made.get(layers) ?? [];
  made.set(layers, held);
  const worn = (name: 'detail' | 'relief', anisotropy?: number) => {
    const all = layers[name], levels = all.slice(from), copy = dataCopy(levels, async () => (await readPlain())[name].slice(from).map((l) => l.data));
    if (layers.format && !parked.has(all)) parked.set(all, parkedCopy(all));
    const { drop, bring } = parked.get(all) ?? { drop: dataCopy(all, () => Promise.resolve([])).drop, bring: copy.bring }; // the finest goes too, where this tier has no use for it
    return letGo(leafTexture(levels, anisotropy, layers.format), { here: copy.here, drop, bring });
  };
  held[from] ??= { detail: worn('detail'), relief: worn('relief', 1) };
  return held[from];
}
