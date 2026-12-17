import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { loadTreeGeometries } from './TreeField.jsx';
import { TREE_KINDS } from '../world/treeKinds.js';

// THE TREES' TRIANGLE BUDGET. Every standing tree in the loaded world is an instance of one of these geometries, drawn
// again into the shadow map, so a model's triangles are paid hundreds of times a frame. With a leaf mass at icosphere
// level 3 (oak 2988 triangles) the e2e suite ran 34% slower on the CI's software renderer, up to 4x in forest scenes;
// at level 2 the oak is 828 and reads the same at play distance. The geometries are the ones the game draws:
// loadTreeGeometries, fed the committed models through three's GLTFLoader.
const APP = join(dirname(fileURLToPath(import.meta.url)), '../..');
const BUDGET = 2600;

function load(url) {
  const path = url.startsWith('/@fs/') ? url.slice(4) : join(APP, url.replace(/^\//, ''));
  const b = readFileSync(path);
  return new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '');
}

describe('tree models', () => {
  it(`each kind the game draws has at most ${BUDGET} triangles`, async () => {
    const geometries = await loadTreeGeometries(load);
    for (const kind of TREE_KINDS) {
      const g = geometries[kind];
      expect(g, `${kind} loaded`).toBeTruthy();
      const triangles = g.getAttribute('position').count / 3;
      expect(triangles, kind).toBeGreaterThan(0);
      expect(triangles, `${kind}: ${triangles} triangles`).toBeLessThanOrEqual(BUDGET);
    }
  });
});
