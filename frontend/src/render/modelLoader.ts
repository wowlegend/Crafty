// modelLoader.ts: a model as the game wants it: its meshes unpacked (EXT_meshopt_compression), its pictures packed for the
// graphics chip. three's GLTFLoader rides here, so only lazily loaded modules import this one.
import { DefaultLoadingManager as manager } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from './modelDecoder.ts';
import { packPictures } from './packPictures.ts';

export function loadModel(url: string) {
  const whole = `${url}#packed`; // three's own count of what is on its way ends with the file; `npm run draw` waits for this
  manager.itemStart(whole);
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url).then(packPictures).finally(() => manager.itemEnd(whole));
}
