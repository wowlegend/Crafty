// cloudField.ts: what the hour makes of the clouds (render/cloudFieldNode.ts and cloudMapNode.ts draw them): their colour, and how much of the sun
// they keep from the ground.
import * as THREE from 'three';
import type { SkyFrame } from './mood.ts';

/** How much of the SUN's light a full cloud removes from the ground under it (0..1). Ambient is untouched. */
export const CLOUD_SHADOW_STRENGTH = 0.6;

const WHITE = new THREE.Color(1, 1, 1);
// A night cloud is its sky's colour lifted this many times: enough to read as a shape (at least twice the sky).
const NIGHT_CLOUD_LIFT = 2.6;
/** How much a full storm darkens a cloud's sunlit body: an overcast cloud is lit through itself. */
export const STORM_CLOUD_DIM = 0.8;
const _night = new THREE.Color();
const _day = new THREE.Color();

/**
 * The clouds' colour in a sampled sky, written into `out`: by day the sky's mid colour carried most of the way to white, by night
 * the sky's own colour lifted enough to read as a shape (NIGHT_CLOUD_LIFT), never a glow. Blended by `daylight` cubed, so that the
 * horizon is already night: linearly, night clouds are six times as bright as their sky. A storm darkens the sunlit body alone.
 */
export function cloudTint(m: Pick<SkyFrame, 'daylight' | 'storm' | 'skyMid'>, out: THREE.Color) {
  const day = THREE.MathUtils.clamp(m.daylight, 0, 1);
  const storm = THREE.MathUtils.clamp(Number(m.storm) || 0, 0, 1);
  _night.copy(m.skyMid).multiplyScalar(NIGHT_CLOUD_LIFT);
  _day.copy(m.skyMid).lerp(WHITE, 0.72).multiplyScalar(1 - STORM_CLOUD_DIM * storm);
  out.copy(_day).lerp(_night, 1 - day * day * day);
  out.r = Math.min(1, out.r); out.g = Math.min(1, out.g); out.b = Math.min(1, out.b);
  return out;
}
