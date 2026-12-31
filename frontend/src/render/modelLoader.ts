// modelLoader.ts: a model as the game wants it: its meshes unpacked (render/readModel.ts), its pictures packed for the graphics chip.
import { DefaultLoadingManager as manager } from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { packPictures, wearKept } from './packPictures.ts';
import { dropPictures, keptPictures, type Kept } from './keptPictures.ts';
import { readModel } from './readModel.ts';
import { modelFile } from './smallModels.ts';
import { shown, turn, type Rank } from '../utils/turns.ts';

/** Models under way at once, from a file that has come to pictures on the card. A village's all together lay plain in memory, 12 MB each, and
 *  took every core from the land. */
const AT_ONCE = 2; // and none before the world shows: the land needs the page, the cores and the card
let free = AT_ONCE;
const queue: (() => void)[] = [];
const place = (rank: Rank) => (free > 0 || rank !== 'body' ? (free--, Promise.resolve()) : new Promise<void>((go) => { queue.push(go); }));
const leave = () => { const go = free < 0 ? undefined : queue.shift(); if (go) go(); else free++; };

/** Null where its `kept` pictures are lost, or not for this card. */
async function load(url: string, rank: Rank, kept?: Kept): Promise<GLTF | null> {
  const whole = `${url}#packed`; // three's own count of what is on its way ends with the file; `npm run draw` waits for this
  let placed = 0;
  const asked = performance.now();
  manager.itemStart(whole);
  try {
    const gltf = await readModel(url, () => (rank === 'picture' ? Promise.resolve() : shown().then(() => (rank === 'body' ? turn(rank) : undefined))).then(() => place(rank)).then(() => { placed = performance.now(); }), rank, kept);
    const read = performance.now();
    delete (gltf as { parser?: unknown }).parser; // it holds the whole file, and all that was read out of it on the way
    if (!kept) await packPictures(gltf, rank, url);
    else if (!await wearKept(gltf, kept, rank)) return null;
    const packed = performance.now();
    await turn(rank);
    performance.measure('a model', { start: asked, detail: { name: url.split('/').at(-1), placed, read, packed } }); // tests/phone/first-visit.mjs says where a body's wait went
    return gltf;
  } finally { if (placed) leave(); manager.itemEnd(whole); }
}
/** `first`: comes at once, however many are under way. `picture`: and before the world shows, under the recorded opening. */
export async function loadModel(great: string, rank: Rank = 'body'): Promise<GLTF> {
  const url = modelFile(great), kept = await keptPictures(url), model = await load(url, rank, kept);
  if (model) return model;
  await dropPictures(url);
  return (await load(url, rank))!;
}
