// modelLoader.ts: a model as the game wants it: its meshes unpacked (EXT_meshopt_compression), its pictures packed for the
// graphics chip. three's GLTFLoader rides here, so only lazily loaded modules import this one.
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from './modelDecoder.ts';
import { packPictures } from './packPictures.ts';

export const loadModel = async (url: string) => {
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
  delete (gltf as { parser?: unknown }).parser; // it holds the whole file, and all that was read out of it on the way
  return packPictures(gltf);
};
