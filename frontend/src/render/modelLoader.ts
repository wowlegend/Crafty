// modelLoader.ts: a model as the game wants it: its meshes unpacked (EXT_meshopt_compression), its pictures packed for the
// graphics chip. three's GLTFLoader rides here, so only lazily loaded modules import this one.
import { DefaultLoadingManager as manager } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from './modelDecoder.ts';
import { packPictures } from './packPictures.ts';

export const loadModel = async (url: string) => {
  const whole = `${url}#packed`; // three's own count of what is on its way ends with the file; `npm run draw` waits for this
  manager.itemStart(whole);
  try {
    const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
    delete (gltf as { parser?: unknown }).parser; // it holds the whole file, and all that was read out of it on the way
    return await packPictures(gltf);
  } finally { manager.itemEnd(whole); }
};
