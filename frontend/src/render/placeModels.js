// placeModels.js: the painted models of places (scripts/art/placekit.py: the landmarks and the Hearth's buildings),
// loaded and unpacked. three's GLTFLoader rides here, so only lazily loaded modules import this one.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

/** The loader the place models need: they are packed with EXT_meshopt_compression. */
export const placeLoader = () => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

/**
 * A model file's meshes by name, each one indexed geometry in metres, Y up, standing on its origin:
 *   position, normal, color (rgb the square root of the painted linear colour, a the baked occlusion), fx (stone, glow,
 *   wind, when it glows). The mesh named `solid` has positions alone: what the player bumps into.
 */
export async function loadPlace(url, load = (u) => placeLoader().loadAsync(u)) {
  const { scene } = await load(url);
  scene.updateMatrixWorld(true);
  const out = {};
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const src = o.geometry;
    const n = src.getAttribute('position').count;
    const g = new THREE.BufferGeometry();
    const p = new Float32Array(n * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < n; i++) v.fromBufferAttribute(src.getAttribute('position'), i).applyMatrix4(o.matrixWorld).toArray(p, i * 3);
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setIndex(new THREE.BufferAttribute(src.index.array.slice(), 1));
    const packed = (name, to, Type, size) => {
      const a = src.getAttribute(name);
      if (!a) return;
      const max = Type === Float32Array ? 1 : 255;
      const arr = new Type(n * size);
      for (let i = 0; i < n; i++) for (let k = 0; k < size; k++) arr[i * size + k] = max === 1 ? a.getComponent(i, k) : Math.round(a.getComponent(i, k) * max);
      g.setAttribute(to, new THREE.BufferAttribute(arr, size, max !== 1));
    };
    packed('normal', 'normal', Float32Array, 3);
    packed('color', 'color', Uint8Array, 4);
    packed('_fx', 'fx', Uint8Array, 4);
    g.computeBoundingSphere();
    out[o.name] = g;
  });
  return out;
}

/** The painted colour as the classic material reads it: linear rgb, no alpha (the node material unpacks it itself). */
export function classicColours(g) {
  const c = g.getAttribute('color');
  const n = c.count;
  const rgb = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) rgb[i * 3 + k] = c.getComponent(i, k) ** 2;
  g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  return g;
}

// How far under a wide top the hollow of `roofed` lies: a spawn asks for ground this deep (game/mobFloor.js
// SPAWN_SOLID_DEPTH, 4), so with a slit there it reads a roof and stands nothing on it.
const HOLLOW = [3.85, 4.15];

/**
 * A `solid` mesh as a Rapier trimesh's arrays, { positions, indices }. Under every top that stands more than 5 m up runs
 * a slit too low for anything to enter, so a mob is never spawned on a statue's head or a roof's ridge.
 */
export function colliderArrays(g) {
  const p = g.getAttribute('position').array;
  const ix = g.index.array;
  const P = Array.from(p), I = Array.from(ix);
  for (let t = 0; t < ix.length; t += 3) {
    const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3;
    const ux = p[b] - p[a], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vz = p[c + 2] - p[a + 2];
    if (uz * vx - ux * vz <= 0.02 || Math.min(p[a + 1], p[b + 1], p[c + 1]) < 5) continue;
    for (const [k, d] of HOLLOW.entries()) {
      const o = P.length / 3;
      for (const q of [a, b, c]) P.push(p[q], p[q + 1] - d, p[q + 2]);
      I.push(...(k === 0 ? [o, o + 2, o + 1] : [o, o + 1, o + 2]));
    }
  }
  return { positions: new Float32Array(P), indices: new Uint32Array(I) };
}
