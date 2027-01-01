// grain.ts: the noise every flame, ring and puff is torn by (powers/fx, the monsters' fire), worked out once and kept in a picture. Worked out for each
// dot on the screen it was two dozen sines a dot, for as many layers of flame as lie over it: most of what a great fight's powers cost the card.
import * as THREE from 'three';
import { abs, float, pow, texture } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { painted } from './ahead/ahead.ts';
import { GRAIN_SIDE, SPAN } from './ahead/smoke.ts';

export { GRAIN_SIDE, SPAN };
let made: THREE.DataTexture | null = null;
/** Red: one layer of noise. Green: three of them, each finer and fainter. Blue: cracks. Alpha: the pieces between them. All by a place over `SPAN`. */
export function grain(): THREE.DataTexture {
  if (made) return made;
  made = painted('grain', GRAIN_SIDE, GRAIN_SIDE);
  made.wrapS = made.wrapT = THREE.RepeatWrapping;
  made.magFilter = made.minFilter = THREE.LinearFilter;
  return made;
}
/** The three layers at a place, metres. */
export const fbm = (p: Node<'vec2'>) => texture(grain(), p.div(SPAN)).level(0).g;
/** Bright along the noise's middle height: a crack. `thin` sharpens it. */
export const cracks = (n: Node<'float'>, thin: number) => pow(float(1).sub(abs(n.mul(2).sub(1))), thin);
