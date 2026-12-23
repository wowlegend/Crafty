// modelLoader.ts: a model as the game wants it: its meshes unpacked (EXT_meshopt_compression), its pictures packed for the
// graphics chip. three's GLTFLoader rides here, so only lazily loaded modules import this one.
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from './modelDecoder.ts';
import { packPictures } from './packPictures.ts';

export const loadModel = (url: string) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url).then(packPictures);
