// placeModels.ts: the painted models of places (scripts/art/placekit.py: the landmarks and the Hearth's buildings),
// loaded and unpacked.
import * as THREE from 'three';
import { modelReader, numbersOf, readModel } from './readModel.ts';
import { askAgain } from '../utils/askAgain.ts';
import { turn, type Rank } from '../utils/turns.ts';

/** What a whole step of `_LOC` is, metres (scripts/art/placekit.py LAID_M). */
const LAID_M = 16;

export const placeLoader = modelReader;

/**
 * A model file's meshes by name, each one indexed geometry in metres, Y up, standing on its origin:
 *   position, normal, color (rgb the square root of the painted linear colour, a the baked occlusion), fx (surface, glow,
 *   wind, when it glows); in the village also loc, where each vertex lies on its photograph. The mesh named `solid` has positions alone: what the player bumps into.
 */
export type Place = Partial<Record<string, THREE.BufferGeometry>>;
export async function loadPlace(url: string, load?: ((url: string) => Promise<{ scene: THREE.Object3D }>) | null, rank?: Rank): Promise<Place> {
  const { scene } = await (load ? load(url) : askAgain(() => readModel(url, undefined, rank)));
  scene.updateMatrixWorld(true);
  const out: Place = {}, meshes: THREE.Mesh[] = [];
  scene.traverse((o) => { if (o.isMesh) meshes.push(o as THREE.Mesh); });
  for (const mesh of meshes) {
    await turn(rank);
    const src = mesh.geometry, g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(numbersOf(src.getAttribute('position'), 3), 3).applyMatrix4(mesh.matrixWorld));
    g.setIndex(new THREE.BufferAttribute(src.index!.array.slice(), 1));
    const normal = src.getAttribute('normal'), laid = src.getAttribute('_loc');
    if (normal) g.setAttribute('normal', new THREE.BufferAttribute(numbersOf(normal, 3), 3));
    for (const [name, to] of [['color', 'color'], ['_fx', 'fx']] as const) {
      const a = src.getAttribute(name);
      if (a) g.setAttribute(to, new THREE.BufferAttribute(Uint8Array.from(numbersOf(a, 4), (v) => Math.round(v * 255)), 4, true));
    }
    if (laid) g.setAttribute('loc', new THREE.BufferAttribute(numbersOf(laid, 3).map((v) => v * LAID_M), 3));
    g.computeBoundingSphere();
    out[mesh.name] = g;
  }
  return out;
}

