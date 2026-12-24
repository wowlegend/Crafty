// trauma.ts: the camera's shake. Each blow adds to one number from 0 to 1, which dies away, and the shake is its square: a light tick is hardly seen and a
// great blow is.

/** How long the world stands still for a blow, ms, by its weight. */
export const HITSTOP = { light: 45, heavy: 90, crit: 130, boss: 160 };

export const addTrauma = (trauma: number, amount: number) => Math.min(1, trauma + amount);

/** The heaviest weight anyone passes: blows are weighed from 0.4, a spell that missed, to 1.8, the dragon's roar, and mapped into 0 to 1. */
export const SHAKE_WEIGHT_MAX = 2;

export const traumaFromWeight = (weight: number) => (weight > 0 ? Math.min(1, weight / SHAKE_WEIGHT_MAX) : 0);

/** A second's decay. */
const SHAKE_DECAY_K = 9.749;

/** The shake after `dt` seconds more, the same at any frame rate. Too small to be seen, it is over. */
export function decayTrauma(trauma: number, dt: number) {
  const next = trauma * Math.exp(-dt * SHAKE_DECAY_K);
  return next < 0.01 ? 0 : next;
}

/** -1 to 1, the same for the same `n`. */
function noise1(n: number) {
  const s = Math.sin(n * 12.9898) * 43758.5453;
  return (s - Math.floor(s)) * 2 - 1;
}

/** Where the shake has the camera, off its place: `intensity` at the most, leaning toward (dirX, dirZ); `seed` runs with the time. */
export function shakeOffset(trauma: number, seed: number, dirX = 0, dirZ = 0, intensity = 0.5) {
  const mag = trauma * trauma * intensity;
  if (mag === 0) return { x: 0, y: 0, z: 0 };
  let x = noise1(seed) * mag;
  const y = noise1(seed + 17.3) * mag;
  let z = noise1(seed + 41.7) * mag;
  const dl = Math.hypot(dirX, dirZ);
  if (dl > 0) {
    x += (dirX / dl) * mag * 0.6;
    z += (dirZ / dl) * mag * 0.6;
  }
  return { x, y, z };
}
