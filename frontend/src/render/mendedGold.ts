// Mended in gold: the cracks of anything stone, filled with gold that glows and lights the stone beside it. The land was
// broken; gold is where it has been put back together, or where old magic still holds it, and nowhere else: never on a
// house, a tool, a coin, a warning or a button.
//
// HOW TO WEAR IT. surface('rock', { color, gold: true }) (render/surface.ts), or the places' own material, or any node
// material through mendedGoldNode.ts `wearGold`. Then each mesh says how far it has mended, every frame if you like:
//   mesh.userData.mended = 0      broken: dark hairlines where the gold will run
//   mesh.userData.mended = 0.4    the gold has risen this far, from the foot up, its front burning brighter
//   mesh.userData.mended = 1      whole, and breathing slowly
//   (not set)                     no crack at all, and nothing to pay but one test a pixel
// It rises from the lowest point of the mesh's shape to the highest; `mendFoot` and `mendTop`, metres in the mesh's own
// frame, say otherwise, for a shape made of several meshes. Light on what stands near is a light like any other: one or two
// <PooledLight color={GOLD_LIGHT}>, dimmer by day than by night (missions/mend/Seal.tsx has it).
//
// THE CRACKS are one small block of numbers, how far each point is from the nearest crack, that repeats through space: a
// shape of any form is cut by it as a real stone is, all the way round, for one read a pixel and no picture of its own.
import * as THREE from 'three';
import { SIDE, crackBlock } from './crackBlock.ts';
import { sureWorker } from '../utils/sureWorker.ts';

/** Metres before the cracks repeat, and the furthest distance the block tells. */
export const CRACK_TILE = 1.9;
/** The block rounds off the very bottom of a crack: how far, metres. */
export const CRACK_BLUNT = (0.4 * CRACK_TILE) / SIDE;
export const CRACK_REACH = 0.2;
export const GOLD_LIGHT = '#FF9A3A';

let block: THREE.Data3DTexture | null = null;
/** The block, worked out on another thread; until it is here there are no cracks. */
export function crackField(): THREE.Data3DTexture {
  if (block) return block;
  const t = block = new THREE.Data3DTexture(new Uint8Array(SIDE * SIDE * SIDE * 2).fill(255), SIDE, SIDE, SIDE);
  t.format = THREE.RGFormat;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.needsUpdate = true;
  const here = (data: Uint8Array) => { t.image.data = data as typeof t.image.data; t.needsUpdate = true; };
  if (typeof Worker === 'undefined') { here(crackBlock(CRACK_TILE, CRACK_REACH)); return t; }
  const worker = sureWorker(() => new Worker(new URL('./crackWorker.ts', import.meta.url), { type: 'module' }));
  worker.onmessage = ({ data }: MessageEvent<Uint8Array>) => { here(data); worker.terminate(); };
  worker.postMessage([CRACK_TILE, CRACK_REACH]);
  return t;
}

/** What of a mesh its gold reads: how far it has mended (-1: it wears none), and where its foot and its top are. */
export function mendOf(object: THREE.Object3D, out: THREE.Vector3): THREE.Vector3 {
  const { mended, mendFoot, mendTop } = object.userData as { mended?: number; mendFoot?: number; mendTop?: number };
  if (mended === undefined) return out.set(-1, 0, 1);
  let foot = mendFoot, top = mendTop;
  if (foot === undefined || top === undefined) {
    const g = (object as THREE.Mesh).geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    foot ??= g.boundingBox!.min.y;
    top ??= g.boundingBox!.max.y;
  }
  return out.set(mended, foot, Math.max(top, foot + 1e-3));
}
