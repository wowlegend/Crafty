import * as THREE from 'three';
import type { growTree } from './growTree.js';
import { LAYER_SIZE, LAYERS, type LeafLevel } from './leafLayers.ts';

/** The arrays of one grown tree. */
export type Grown = Pick<ReturnType<typeof growTree>, 'place' | 'look' | 'index'>;

/** The painted layers (leafLayers.ts) as one texture, its own mips and all. */
export function leafTexture(levels: LeafLevel[]) {
  // CompressedArrayTexture is the one array texture three uploads with caller-made mips; RGBAFormat goes up uncompressed.
  const t = new THREE.CompressedArrayTexture(levels, LAYER_SIZE, LAYER_SIZE, LAYERS.length, THREE.RGBAFormat as unknown as THREE.CompressedPixelFormat, THREE.UnsignedByteType);
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

/** What a tree's place in the world takes: its foot and size, its heading and lean, its look (render/treeField.js). */
export const INSTANCE_FLOATS = 12;

/**
 * One grown tree (growTree.js) as an instanced geometry with room for `capacity` trees, in three vertex buffers: WebGPU
 * allows eight, and an attribute each would take nine. `g.userData.trees` is the array the field writes.
 */
export function treeGeometry(a: Grown, capacity: number) {
  const g = new THREE.InstancedBufferGeometry();
  const place = new THREE.InterleavedBuffer(a.place, 5), look = new THREE.InterleavedBuffer(a.look, 16);
  g.setAttribute('position', new THREE.InterleavedBufferAttribute(place, 3, 0));
  g.setAttribute('uv', new THREE.InterleavedBufferAttribute(place, 2, 3));
  ['facing', 'tint', 'sway', 'skin'].forEach((name, i) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(look, 4, i * 4, true)));
  g.setIndex(new THREE.BufferAttribute(a.index, 1));
  setCapacity(g, capacity);
  g.instanceCount = 0;
  return g;
}

/** Room for `capacity` trees. */
export function setCapacity(g: THREE.BufferGeometry, capacity: number) {
  const trees = new THREE.InstancedInterleavedBuffer(new Float32Array(capacity * INSTANCE_FLOATS), INSTANCE_FLOATS);
  ['treeAt', 'treeTurn', 'treeLook'].forEach((name, i) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(trees, 4, i * 4)));
  g.userData.trees = trees;
}
