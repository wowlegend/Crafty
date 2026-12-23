// seaFace.ts — where the sea's face stands at a place, for whatever floats on it. The waves are drawn on the graphics card
// (render/Ocean.jsx) from oceanProfile.js WAVES; this is the same sum read the other way: a wave carries its water
// sideways too, so the drop now over (x, z) started somewhere else, and is found by stepping back twice.
//
// `sea` is the clock and the calm the surface was last drawn with: Ocean.jsx writes both, so a ship sits in the water one
// sees and not in another moment's.
import { SEA_LEVEL, STEEPNESS, WAVES } from './oceanProfile.js';
import { depthHere } from './seaDepth.ts';

/** The drawn sea now: its wave clock in seconds, and the harbour where it lies calm (`near` metres, open sea by `far`). */
export const sea = { time: 4, calm: { x: 0, z: 0, near: 0, far: 0 } };
/** How high the waves stand in the calm, as a share of the open sea's. */
export const CALM_WAVES = 0.22;
/** The same at the water's edge, and the metres of depth by which a shoal no longer holds them down. */
export const SHOAL_WAVES = 0.2;
export const SHOAL_TO = 6;
const ease = (t: number) => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };

const T = (WAVES as number[][]).map(([dx, dz, length, amp, speed]) => {
  const l = Math.hypot(dx, dz), k = (Math.PI * 2) / length;
  return { nx: dx / l, nz: dz / l, k, amp, rate: speed * k };
});

/** How high the waves stand at a place, 0 to 1. */
export function swellAt(x: number, z: number) {
  const { calm } = sea, shoal = SHOAL_WAVES + (1 - SHOAL_WAVES) * ease(depthHere(x, z) / SHOAL_TO);
  if (!(calm.far > 0)) return shoal;
  return shoal * (CALM_WAVES + (1 - CALM_WAVES) * ease((Math.hypot(x - calm.x, z - calm.z) - calm.near) / (calm.far - calm.near)));
}

/** The sea's face over (x, z) now, world y. */
export function seaFaceAt(x: number, z: number, time = sea.time) {
  const swell = swellAt(x, z);
  let px = x, pz = z, h = 0;
  for (let pass = 0; pass < 3; pass++) {
    let dx = 0, dz = 0;
    h = 0;
    for (const w of T) {
      const phase = w.k * (w.nx * px + w.nz * pz) + time * w.rate;
      const c = Math.cos(phase) * w.amp * STEEPNESS;
      dx += w.nx * c; dz += w.nz * c;
      h += w.amp * Math.sin(phase);
    }
    px = x - dx * swell; pz = z - dz * swell;
  }
  return SEA_LEVEL + h * swell;
}
