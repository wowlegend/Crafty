// placeModels.ts: the painted models of places (scripts/art/placekit.py: the landmarks and the Hearth's buildings),
// loaded and unpacked. three's GLTFLoader rides here, so only lazily loaded modules import this one.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from './modelDecoder.ts';

/** What a whole step of `_LOC` is, metres (scripts/art/placekit.py LAID_M). */
const LAID_M = 16;

/** The loader the place models need: they are packed with EXT_meshopt_compression. */
export const placeLoader = () => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

/**
 * A model file's meshes by name, each one indexed geometry in metres, Y up, standing on its origin:
 *   position, normal, color (rgb the square root of the painted linear colour, a the baked occlusion), fx (surface, glow,
 *   wind, when it glows); in the village also loc, where each vertex lies on its photograph. The mesh named `solid` has positions alone: what the player bumps into.
 */
export async function loadPlace(url: string, load = (u: string) => placeLoader().loadAsync(u)) {
  const { scene } = await load(url);
  scene.updateMatrixWorld(true);
  const out = {};
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const src = /** @type {THREE.Mesh} */ (o).geometry;
    const n = src.getAttribute('position').count;
    const g = new THREE.BufferGeometry();
    const p = new Float32Array(n * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < n; i++) v.fromBufferAttribute(src.getAttribute('position'), i).applyMatrix4(o.matrixWorld).toArray(p, i * 3);
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setIndex(new THREE.BufferAttribute(src.index.array.slice(), 1));
    const packed = (name: string, to: string, Type, size: number) => {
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
    const laid = src.getAttribute('_loc');
    if (laid) g.setAttribute('loc', new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i: number) => laid.getComponent(Math.floor(i / 3), i % 3) * LAID_M), 3));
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
