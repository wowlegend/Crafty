import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { DECK, MAST, RAIL, STEPS, STERN_Z, BOW_Z, deckAt, halfBeam } from './shipShape.js';
import { COILS, SOLIDS } from './shipRig.js';
import { makeCloth, moveCloth } from './sailCloth.js';

// The deck a player walks on is shipShape.ts's formula; the deck they see is the model. Where the two part, they sink into
// the planks or stand on air, and no other check would say so.
/** The boom under the mainsail: clear over every head on the quarterdeck. */
const BOOM_Y = 5.5;
const file = join(dirname(fileURLToPath(import.meta.url)), 'models/ship.glb');

async function ship() {
  const b = readFileSync(file);
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '');
  gltf.scene.updateMatrixWorld(true);
  return gltf.scene;
}
const ray = new THREE.Raycaster();
const DOWN = new THREE.Vector3(0, -1, 0);
function highest(mesh, x, z, from) {
  mesh.material.side = THREE.DoubleSide;
  ray.set(new THREE.Vector3(x, from, z), DOWN);
  return ray.intersectObject(mesh)[0]?.point.y ?? null;
}
const onSteps = (x, z) => STEPS.some((s) => x > s.x[0] - 0.15 && x < s.x[1] + 0.15 && z > s.z[0] - 0.2 && z < s.z[1] + 0.2);
const onThing = (x, z) => SOLIDS.some((s) => x > s.x[0] - 0.12 && x < s.x[1] + 0.12 && z > s.z[0] - 0.12 && z < s.z[1] + 0.12) || Math.hypot(x - MAST.x, z - MAST.z) < 0.6 || COILS.some(([cx, cz, r]) => Math.hypot(x - cx, z - cz) < r + 0.06);

describe("the ship's model", () => {
  it('has its decks where the player walks', async () => {
    const body = (await ship()).getObjectByName('body');
    let seen = 0;
    for (let z = BOW_Z + 0.9; z < STERN_Z - 0.35; z += 0.37) for (let x = -2.6; x <= 2.6; x += 0.31) {
      const y = deckAt(x, z);
      const nearBreak = Math.abs(z - DECK.foreZ) < 0.15 || Math.abs(z - DECK.quarterZ) < 0.15;
      if (y === null || nearBreak || onSteps(x, z) || onThing(x, z) || Math.abs(x) > halfBeam(z) - RAIL.thick - 0.3 || Math.abs(x) > halfBeam(z - 0.4) - RAIL.thick - 0.3) continue;
      const at = highest(body, x, z, y + 0.7);
      expect(Math.abs(at - y), `deck at ${x.toFixed(2)}, ${z.toFixed(2)}: ${at?.toFixed(2)} for ${y}`).toBeLessThan(0.06);
      seen++;
    }
    expect(seen).toBeGreaterThan(300);
  });

  it('has a tread under every foot on the steps', async () => {
    const body = (await ship()).getObjectByName('body');
    for (const s of STEPS) for (let i = 1; i < 12; i++) {
      const x = (s.x[0] + s.x[1]) / 2, z = s.z[0] + (s.z[1] - s.z[0]) * i / 12, y = deckAt(x, z);
      expect(Math.abs(highest(body, x, z, y + 0.6) - y), `step at ${z.toFixed(2)}`).toBeLessThan(0.16);
    }
  });

  it('keeps the boom and the furled sail over every head', async () => {
    const box = new THREE.Box3().setFromObject((await ship()).getObjectByName('boom'));
    expect(box.min.y).toBeGreaterThan(BOOM_Y - 0.3);
    const c = makeCloth('main');
    for (const [set, fill] of [[0, 0], [0.5, 0.5], [1, 0], [1, 1]]) {
      moveCloth(c, set, fill, 1, 3);
      for (let i = 0; i < c.pos.length; i += 3) {
        expect(Number.isFinite(c.pos[i] + c.pos[i + 1] + c.pos[i + 2] + c.nrm[i])).toBe(true);
        expect(c.pos[i + 1]).toBeGreaterThan(BOOM_Y);
      }
    }
  });
});
