// modelLoader.ts: a model as the game wants it: its meshes unpacked (EXT_meshopt_compression), its pictures packed for the
// graphics chip, and nothing of its file left behind. three's GLTFLoader rides here, so only lazily loaded modules import this one.
import { DefaultLoadingManager as manager, type Texture } from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from './modelDecoder.ts';
import { packPictures } from './packPictures.ts';

interface Pictured { textures?: { source?: number; extensions?: Record<string, { source?: number }> }[] }

export async function loadModel(url: string): Promise<GLTF> {
  const whole = `${url}#packed`; // three's own count of what is on its way ends with the file; `npm run draw` waits for this
  manager.itemStart(whole);
  try {
    const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url), { associations, json } = gltf.parser;
    (gltf as { parser: unknown }).parser = null; // it holds the whole file, and every piece of it a second time
    await packPictures(gltf, url, (t: Texture) => {
      const { source, extensions } = (json as Pictured).textures![associations.get(t)!.textures!]!;
      return Object.values(extensions ?? {}).find((e) => e.source !== undefined)?.source ?? source!;
    });
    return gltf;
  } finally { manager.itemEnd(whole); }
}
