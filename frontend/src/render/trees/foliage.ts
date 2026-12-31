// The leaf and bark arrays (leafLayers.ts), read and unpacked once for everything that wears them: the forest, the pictures
// of the far trees, the bushes and the fallen leaves.
import type { CompressedArrayTexture } from 'three';
import { LAYERS, type LeafLayers } from './leafLayers.ts';
import { arraysOnce, packLevels } from '../packPictures.ts';
import { keepPictures } from '../keptPictures.ts';
import detailFile from './leaves/detail.avif?url';
import reliefFile from './leaves/relief.avif?url';
import { helper } from '../../utils/helpers.ts';
import { leafTexture } from './treeGeometry.ts';
import { dataCopy, letGo, parkedCopy, together } from '../letGo.ts';
import { SLOT_RETRIES, SLOT_RETRY_MS, onceRetrying } from '../../utils/late.ts';

export type FoliageLayers = LeafLayers;
export interface FoliageTextures { detail: CompressedArrayTexture; relief: CompressedArrayTexture }

const readPlain = () => new Promise<FoliageLayers>((resolve, reject) => {
  // Its script or its pictures can fail to come: asked for again as a lost chunk is (ui/panels/lazyPanels.ts).
  const ask = (lost: number) => {
    const worker = helper('trees');
    worker.onmessage = ({ data: { layers } }: MessageEvent<{ layers: FoliageLayers }>) => {
      worker.terminate();
      // Round dabs for leaves, all visit long: How it ran says why, for a phone's browser that may not take pictures so tall.
      if (layers.lost) import('../thisRun.ts').then(({ diary }) => { diary.trouble(`The leaf pictures could not be read: ${layers.lost}`); }).catch(() => {});
      resolve(layers);
    };
    worker.onerror = () => {
      worker.terminate();
      if (lost < SLOT_RETRIES) setTimeout(ask, SLOT_RETRY_MS * 2 ** lost, lost + 1); else reject(new Error('the leaves did not come'));
    };
    worker.postMessage({ type: 'layers' });
  };
  ask(0);
});
const KEPT = `leaves ${detailFile} ${reliefFile}`;
/** Packed by the graphics chip where it can: 14 MB of its memory in place of 56 at the finest. */
async function readLayers(): Promise<FoliageLayers> {
  const [leaves, theirRelief] = await arraysOnce(KEPT, ['detail', 'relief']) ?? [];
  if (leaves && theirRelief) return { detail: leaves.levels, relief: theirRelief.levels, format: leaves.format };
  const plain = await readPlain();
  try {
    const [detail, relief] = await Promise.all([plain.detail, plain.relief].map((levels) => packLevels(levels, LAYERS.length, false)));
    if (detail && relief && !plain.lost) keepPictures(KEPT, detail.format, { detail: detail.levels, relief: relief.levels });
    return detail && relief ? { detail: detail.levels, relief: relief.levels, format: detail.format } : plain;
  } catch (error) { console.error('The leaves stay plain:', error); return plain; }
}
/** Each who wears them asks once (the forest, the far trees, the bushes and stones), so they are asked for until they come. */
const untilRead = (): Promise<FoliageLayers> => readLayers().catch(async () => { await new Promise((r) => { setTimeout(r, SLOT_RETRY_MS); }); return untilRead(); });
export const foliageLayers = onceRetrying(untilRead);
/** Unpacking the two takes over 100 MB, so a card that comes back has them from one read. */
const readBoth = together(readPlain);

const made = new WeakMap<FoliageLayers, FoliageTextures>();
/** The arrays on the card, shared: nobody who asks disposes them. The finest mip is three quarters of the memory, and only
 *  a game that began in the high tier holds it: a tier that changes in play keeps the ones that are there, as the forest does. */
export function foliageTextures(layers: FoliageLayers, tier: string): FoliageTextures {
  const had = made.get(layers);
  if (had) return had;
  const from = tier === 'high' || layers.detail[0].width < 512 ? 0 : 1;
  const worn = (name: 'detail' | 'relief', anisotropy?: number) => {
    // What the graphics chip packed is kept outside the page: another card may not pack it alike.
    const all = layers[name], levels = all.slice(from);
    // What stands in is small, and what comes when it is asked for again is another picture.
    if (layers.lost) return leafTexture(levels, anisotropy);
    const copy = layers.format ? parkedCopy(levels) : dataCopy(levels, async () => (await readBoth())[name].slice(from).map((l) => l.data));
    return letGo(leafTexture(levels, anisotropy, layers.format), { ...copy, drop: dataCopy(all, () => Promise.resolve([])).drop }); // the finest too, where this tier has no use for it
  };
  const textures = { detail: worn('detail'), relief: worn('relief', 1) };
  made.set(layers, textures);
  return textures;
}
