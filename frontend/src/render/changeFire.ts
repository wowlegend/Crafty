// changeFire.ts: the fire of whoever turns into a beast or comes back from the dead, one's own hero (render/BeastAvatar.tsx) and a friend (net/ui/Friends.tsx).
import * as THREE from 'three';
import type { Triple } from '../types/place.ts';
import { ELEMENT_COLOR } from './beastForms.ts';
import type { makeFire } from './puffFire.tsx';

const _hue = new THREE.Color();
export const tintOf = (el: keyof typeof ELEMENT_COLOR): Triple | undefined => { const { r, g, b } = _hue.set(ELEMENT_COLOR[el].glow); return el === 'fire' ? undefined : [r, g, b]; };
type Fire = ReturnType<typeof makeFire>;
/** One frame of the fire drawn in: from a ring about the feet at (x, y, z), up and round and into the chest. */
export function drawnIn(fire: Fire, { x, y, z }: THREE.Vector3, tint: Triple | undefined, dt: number, k: number) {
  for (let n = Math.random() + dt * (110 + 120 * k); n >= 1; n--) {
    const a = Math.random() * 6.283, r = 1.5 + Math.random() * 0.9, c = Math.cos(a), s = Math.sin(a), h = Math.random() * 2.1, v = 5 + Math.random() * 2;
    fire.spark(x + c * r, y + h, z + s * r, (-c * 0.75 - s * 0.9) * v, (1.1 - h) * 3, (-s * 0.75 + c * 0.9) * v, 0.7 + 0.3 * k, 0.34, 'flame', 1.5, tint);
    if (Math.random() < 0.6) fire.spark(x + c * r, y + h, z + s * r, -c * v, 2, -s * v, 0.07, 0.35, 'ember', 3, tint);
  }
}
/** And let go: a ring of it along the ground, a crown of it over them, sparks and the dust of where they stood. `k`, how much of it. */
export function letGo(fire: Fire, { x, y, z }: THREE.Vector3, tint: Triple | undefined, k: number) {
  for (let i = 0; i < 26 * k; i++) {
    const a = (i + Math.random() * 0.7) / (26 * k) * 6.283, c = Math.cos(a), s = Math.sin(a), v = (7.5 + Math.random() * 3) * k;
    fire.spark(x + c * 0.7, y + 0.35, z + s * 0.7, c * v, 0.5, s * v, 1.5, 0.55, 'flame', 2.5, tint);
    if (i % 2) fire.spark(x + c * 1.2, y + 0.25, z + s * 1.2, c * v * 0.7, 0.8, s * v * 0.7, 2.2, 1.1, 'dust', 0.3);
  }
  fire.burst(x, y + 0.9, z, 16 * k, 6.5, 1.5, 0.5, 'flame', 2, tint);
  fire.burst(x, y + 1, z, 30 * k, 9, 0.11, 1, 'ember', -8, tint);
}

/** One frame of the fallen made again by the light they rise at, which stands at (lx, lz): its fire runs to them low over the ground and goes up round them. `left`, how much is still to come. */
export function madeAgain(fire: Fire, { x, y, z }: THREE.Vector3, lx: number, lz: number, dt: number, left: number) {
  const dx = x - lx, dz = z - lz, far = Math.hypot(dx, dz), c = dx / (far || 1), s = dz / (far || 1), from = Math.min(far, 9), T = 0.5;
  if (far > 1) for (let n = Math.random() + dt * 170 * left; n >= 1; n--) {
    const u = Math.random(), side = (Math.random() - 0.5) * 0.7, back = from * u, v = (back / T) * 1.25;
    fire.spark(x - c * back - s * side, y + 0.25 + Math.random() * 0.9, z - s * back + c * side, c * v, (Math.random() - 0.3) * 1.2, s * v, 0.08, T, 'ember', 1, FIRELIGHT);
    if (Math.random() < 0.16) fire.spark(x - c * back, y + 0.16, z - s * back, c * v * 0.9, 0.3, s * v * 0.9, 0.3, 0.3, 'flame', 1.5);
  }
  for (let n = Math.random() + dt * 190 * left; n >= 1; n--) {
    const a = Math.random() * 6.283, ca = Math.cos(a), sa = Math.sin(a), r = 0.55 + Math.random() * 0.25;
    fire.spark(x + ca * r, y + Math.random() * 0.5, z + sa * r, -sa * 1.6, 2.2 + Math.random() * 1.6, ca * 1.6, 0.06 + Math.random() * 0.05, 0.8, 'ember', 0.5, FIRELIGHT);
  }
}
const FIRELIGHT: Triple = [1, 0.62, 0.22];
/** How long the light takes to make them again. */
export const RISES_SEC = 1.6;
