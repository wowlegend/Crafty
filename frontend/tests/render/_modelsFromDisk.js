// jsdom cannot fetch a model's URL, so a mounted hand would stay empty: here three's own loader parses the file from disk.
import { readFileSync } from 'node:fs';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/** The same GLB without its pictures: jsdom never finishes loading one, and no test reads a texel. */
function unpictured(bytes) {
  const n = bytes.readUInt32LE(12);
  const doc = JSON.parse(bytes.toString('utf8', 20, 20 + n));
  if (!doc.images) return bytes;
  for (const key of ['images', 'textures', 'samplers']) delete doc[key];
  for (const m of doc.materials) {
    for (const key of ['normalTexture', 'occlusionTexture', 'emissiveTexture']) delete m[key];
    if (m.pbrMetallicRoughness) for (const key of ['baseColorTexture', 'metallicRoughnessTexture']) delete m.pbrMetallicRoughness[key];
  }
  for (const key of ['extensionsUsed', 'extensionsRequired']) doc[key] = (doc[key] ?? []).filter((x) => !x.startsWith('EXT_texture'));
  let js = JSON.stringify(doc);
  js += ' '.repeat((4 - (Buffer.byteLength(js) % 4)) % 4);
  const head = Buffer.alloc(20);
  bytes.copy(head, 0, 0, 20);
  head.writeUInt32LE(20 + Buffer.byteLength(js) + bytes.length - 20 - n, 8);
  head.writeUInt32LE(Buffer.byteLength(js), 12);
  return Buffer.concat([head, Buffer.from(js), bytes.subarray(20 + n)]);
}

const parsed = new Map();
export function modelsFromDisk() {
  GLTFLoader.prototype.loadAsync = function loadFromDisk(url) {
    const name = url.split('/').pop().split('?')[0];
    if (!parsed.has(name)) {
      const bytes = unpictured(readFileSync(`src/render/models/${name}`));
      const ab = new ArrayBuffer(bytes.length); // jsdom's own, which is what the loader looks for
      new Uint8Array(ab).set(bytes);
      parsed.set(name, new Promise((resolve, reject) => { this.parse(ab, '', resolve, reject); }));
    }
    return parsed.get(name);
  };
}
