import * as THREE from 'three';
import type { growTree } from './growTree.js';
import { LAYERS, type LeafLevel } from './leafLayers.ts';

/** The arrays of one grown tree. */
export type Grown = Pick<ReturnType<typeof growTree>, 'place' | 'look' | 'index'>;

/** A shape has three levels, near to far, and from this one on its near two again without their leaves: those come together, with the twigs they grow on (render/sward). */
export const LEAFLESS = 3;

/** One of the two arrays (leafLayers.ts) as a texture, its own mips and all. */
export function leafTexture(levels: LeafLevel[], anisotropy = 4, format: number = THREE.RGBAFormat) {
  // CompressedArrayTexture is the one array texture three uploads with caller-made mips; RGBAFormat goes up as it is.
  const t = new THREE.CompressedArrayTexture(levels, levels[0].width, levels[0].height, LAYERS.length, format as THREE.CompressedPixelFormat, THREE.UnsignedByteType);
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
