// modelLoader.ts: a model as the game wants it: its meshes unpacked (render/readModel.ts), its pictures packed for the graphics chip.
import { DefaultLoadingManager as manager } from 'three';
import { packPictures } from './packPictures.ts';
import { readModel } from './readModel.ts';
import { turn } from '../utils/turns.ts';

export const loadModel = async (url: string) => {
  const whole = `${url}#packed`; // three's own count of what is on its way ends with the file; `npm run draw` waits for this
  manager.itemStart(whole);
  try {
    const gltf = await readModel(url);
    delete (gltf as { parser?: unknown }).parser; // it holds the whole file, and all that was read out of it on the way
    await packPictures(gltf);
    await turn();
    return gltf;
  } finally { manager.itemEnd(whole); }
};
