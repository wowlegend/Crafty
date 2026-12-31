import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { BREACH } from '../../../world/wreckShape.ts';

async function parts(file) {
  const b = readFileSync(join(dirname(fileURLToPath(import.meta.url)), `models/${file}.glb`));
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '');
  gltf.scene.updateMatrixWorld(true);
  return gltf.scene;
}

describe("the Three Maps' models", () => {
  it('show a way into the wreck where its walls leave one', async () => {
    const hull = (await parts('isles')).getObjectByName('wreck');
    hull.material.side = THREE.DoubleSide;
    for (let x = -0.75; x <= 0.75; x += 0.25) for (let y = 0.15; y <= 2.1; y += 0.2) {
      const ray = new THREE.Raycaster(new THREE.Vector3(BREACH.x + x, y, -5), new THREE.Vector3(0, 0, 1), 0, 4.2);
      expect(ray.intersectObject(hull).length, `a timber across the way in at ${x}, ${y}`).toBe(0);
    }
  });
  it('stay light enough for a phone', async () => {
    const count = async (file) => { let n = 0; (await parts(file)).traverse((o) => { if (o.isMesh) n += o.geometry.index.count / 3; }); return n; };
    expect(await count('isles')).toBeLessThan(40000);
    expect(await count('cove')).toBeLessThan(30000);
  });
});
