// jsdom cannot fetch a model's URL, so a mounted hand would stay empty: here three's own loader parses the file from disk.
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

// What unpacks the models is compiled off this thread, which takes as long as the machine is busy: before the first test.
await MeshoptDecoder.ready;

/** The file without its pictures, which neither node nor jsdom can decode; what each material wears is still `json.materials`. */
export function withoutPictures(bytes) {
  const length = bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.subarray(20, 20 + length).toString('utf8'));
  const bin = bytes.subarray(20 + length);
  const bare = { ...json, extensionsRequired: json.extensionsRequired?.filter((e) => e !== 'EXT_texture_webp') };
  for (const key of ['materials', 'textures', 'images', 'samplers']) delete bare[key];
  bare.meshes = json.meshes.map((m) => ({ ...m, primitives: m.primitives.map((p) => { const q = { ...p }; delete q.material; return q; }) }));
  let text = JSON.stringify(bare);
  while (Buffer.byteLength(text) % 4) text += ' ';
  const head = Buffer.alloc(20);
  head.write('glTF', 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(20 + Buffer.byteLength(text) + bin.length, 8);
  head.writeUInt32LE(Buffer.byteLength(text), 12); head.write('JSON', 16);
  const out = Buffer.concat([head, Buffer.from(text), bin]);
  const ab = new ArrayBuffer(out.length); // jsdom's own, which is what the loader looks for
  new Uint8Array(ab).set(out);
  return { json, ab };
}

const parsed = new Map();
export function modelsFromDisk() {
  const { fetch } = globalThis;
  globalThis.fetch = (url, ...rest) => { // a body's recorded moves (motion/pack.ts)
    const pack = /motion\/packs\/[^?]+/.exec(String(url))?.[0];
    return pack ? Promise.resolve(new Response(readFileSync(`src/${pack}`))) : fetch(url, ...rest);
  };
  GLTFLoader.prototype.loadAsync = function loadFromDisk(url) {
    const name = url.split('/').pop().split('?')[0];
    if (!parsed.has(name)) {
      const { json, ab } = withoutPictures(readFileSync(`src/render/models/${name}`));
      parsed.set(name, new Promise((resolve, reject) => { this.parse(ab, '', resolve, reject); }).then((gltf) => {
        // A baked body still says it is one: blank maps where its pictures were.
        if (json.materials?.length) {
          const blank = () => new THREE.Texture();
          const like = new THREE.MeshStandardMaterial({ map: blank(), normalMap: blank(), aoMap: blank(), roughnessMap: blank(), metalnessMap: blank() });
          gltf.scene.traverse((o) => { if (o.isMesh && !/-glow$/.test(o.name)) o.material = like; });
        }
        return gltf;
      }));
    }
    return parsed.get(name);
  };
}
