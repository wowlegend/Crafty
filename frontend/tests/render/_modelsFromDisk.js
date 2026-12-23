// jsdom cannot fetch a model's URL, so a mounted hand would stay empty: here three's own loader parses the file from disk.
import { readFileSync } from 'node:fs';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const parsed = new Map();
export function modelsFromDisk() {
  GLTFLoader.prototype.loadAsync = function loadFromDisk(url) {
    const name = url.split('/').pop().split('?')[0];
    if (!parsed.has(name)) {
      const bytes = readFileSync(`src/render/models/${name}`);
      const ab = new ArrayBuffer(bytes.length); // jsdom's own, which is what the loader looks for
      new Uint8Array(ab).set(bytes);
      parsed.set(name, new Promise((resolve, reject) => { this.parse(ab, '', resolve, reject); }));
    }
    return parsed.get(name);
  };
}
