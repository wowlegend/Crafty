// mobTones.ts: what tells one mob from another and a threat from a neighbour: a hostile's eyes are the only part of it that glows, red
// past the bloom's threshold, a settler's are plain, and every mob has a lighter head and darker legs.
import * as THREE from 'three';
import { BLOOM_THRESHOLD, hdrGain } from './hdrGain.js';

const WHITE = new THREE.Color(1, 1, 1);
const HEAD_LIFT = 0.22; // the head's step toward white, in linear light
const LEG_SHADE = 0.7; // the legs' share of the body colour

/** A body colour's head and leg tones, as sRGB hex. */
export function mobTones(hex: string) {
  const c = new THREE.Color(hex);
  return { head: `#${c.clone().lerp(WHITE, HEAD_LIFT).getHexString()}`, leg: `#${c.multiplyScalar(LEG_SHADE).getHexString()}` };
}

/** A hostile's eyes: red at 1.25x the bloom threshold's luminance. So hot a red burns out like a flame (render/toneCurve.ts): the
 *  core is a pale gold, about sRGB (1, 0.85, 0.7), and the red is its halo's. */
export const HOSTILE_EYE = new THREE.Color('#ff0000').multiplyScalar(hdrGain('#ff0000', BLOOM_THRESHOLD, 1.25));
