import * as THREE from 'three';
import { LAYERS } from './leafLayers.js';

/** One of the two arrays (leafLayers.js) as a texture, its own mips and all. */
export function leafTexture(levels, anisotropy = 4) {
  // CompressedArrayTexture is the one array texture three uploads with caller-made mips; RGBAFormat goes up uncompressed.
  const t = new THREE.CompressedArrayTexture(levels, levels[0].width, levels[0].height, LAYERS.length, /** @type {any} */ (THREE.RGBAFormat), THREE.UnsignedByteType);
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = anisotropy;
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
export function treeGeometry(a, capacity) {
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
export function setCapacity(g, capacity) {
  const trees = new THREE.InstancedInterleavedBuffer(new Float32Array(capacity * INSTANCE_FLOATS), INSTANCE_FLOATS).setUsage(THREE.DynamicDrawUsage);
  ['treeAt', 'treeTurn', 'treeLook'].forEach((name, i) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(trees, 4, i * 4)));
  g.userData.trees = trees;
}
