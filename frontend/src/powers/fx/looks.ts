// looks.ts: the five materials everything here is drawn with, for whichever renderer draws: fx/node.ts for WebGPU, fx/classic.ts
// for WebGL. Each is one draw however many there are of it: every one's place, colour and age are instance attributes, and
// the card works out where it is now from `uTime`. All of them write light already weighed by its alpha, so one draw holds
// both what glows (alpha 0: added) and what hides (alpha 1: laid over), and a flame still reads over sunlit grass.
//
//   motes   aPos (place, born)  aVel (speed, life)  aTint (colour, size)  aHow (gravity, drag, stretch, kind)
//   flames  aAt (foot, seed)    aLook (width, height, heat, lean)         aTint (colour of its edge, how blue its heart is)
//   rings   aAt (middle, reach) aTint (colour, 0..1 of its life)          aHow (seed, normal x, normal z, kind)
//   beams   a strip in the world: aUv (across -1..1, along), aTint (colour, how bright)
//   star    aAt (middle, size)  aHow (age 0..1, seed)
//   blade   uTint, uCore        uHow (how strongly, kind: 0 fire, 1 frost, 2 storm, 3 void)
import type * as THREE from 'three';

export interface Looks {
  motes(): THREE.Material & { uTime: { value: number } };
  flames(): THREE.Material & { uTime: { value: number } };
  rings(): THREE.Material & { uTime: { value: number } };
  beams(): THREE.Material & { uTime: { value: number } };
  star(): THREE.Material & { uTime: { value: number } };
  /** The element about a blade in the hand: planes through it, uv x across and y from the guard to past the point. */
  blade(): THREE.Material & { uTime: { value: number }; uTint: { value: THREE.Color }; uCore: { value: THREE.Color }; uHow: { value: THREE.Vector2 } };
  /** The fire that streams off a blade: a sheet in the world, uv x away from the steel and y along it. */
  stream(): THREE.Material & { uTime: { value: number }; uTint: { value: THREE.Color }; uCore: { value: THREE.Color }; uHow: { value: THREE.Vector2 } };
}

/** The kinds of mote, in `aHow.w`. */
export const MOTE = Object.freeze({ glow: 0, spark: 1, ember: 2, flake: 3, puff: 4, drop: 5 });
/** The kinds of ring, in `aHow.w`. */
export const RING = Object.freeze({ wave: 0, burn: 1, crackle: 2, pull: 3, frost: 4 });
