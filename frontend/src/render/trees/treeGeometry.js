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
