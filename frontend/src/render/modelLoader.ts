// modelLoader.ts: a model as the game wants it: its meshes unpacked (EXT_meshopt_compression), its pictures packed for the
// graphics chip, and nothing of its file left behind. three's GLTFLoader rides here, so only lazily loaded modules import this one.
import { DefaultLoadingManager as manager } from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { onGraphicsBack } from './graphicsBack.ts';
import { MeshoptDecoder } from './modelDecoder.ts';
import { packAgain, packedModel } from './packPictures.ts';

const read = async (url: string): Promise<GLTF> => {
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
  (gltf as { parser: unknown }).parser = null; // it holds the whole file, and every piece of it a second time
  return gltf;
};

export function loadModel(url: string): Promise<GLTF> {
  const whole = `${url}#packed`; // three's own count of what is on its way ends with the file; `npm run draw` waits for this
  manager.itemStart(whole);
  return packedModel(url, read).finally(() => manager.itemEnd(whole));
}

onGraphicsBack(() => packAgain(read));
