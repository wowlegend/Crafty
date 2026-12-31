// listenerWay.ts: how the old white wyrm under a frozen bay (world/frozenBays.ts) goes: it swims a way, and its body follows along the very same way, joint by joint. Pure, but for the way it remembers.
import * as THREE from 'three';
import { HOLE_R, ICE_FACE, type FrozenBay } from '../../world/frozenBays.ts';
import { SEA_LEVEL } from '../../world/oceanProfile.ts';

/** What it is about: it swims by, it comes when it is called, it dives away under the middle, it breaks the ice and stands over whoever called, it goes. */
export type Does = 'by' | 'comes' | 'dives' | 'stands' | 'goes';
/** How long each of its acts lasts, seconds. */
export const DIVES_S = 2.6, STANDS_S = 9.5, GOES_S = 5;
/** How far down it swims by, metres; and once it is called. */
const DEEP_M = 7.2, NEAR_M = 5.1, FAST = 7.5, SLOW = 3.4, FINE_M = 0.4, KEPT = 170;
type V = THREE.Vector3;
const smooth = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };

export interface Swims { head: V; way: V; /** Where its head was, newest first, FINE_M apart. */ trail: V[]; n: number; since: number; turn: number }
export function makeSwims(bay: FrozenBay): Swims {
  const s: Swims = { head: new THREE.Vector3(bay.x + 14, SEA_LEVEL - DEEP_M, bay.z), way: new THREE.Vector3(0, 0, 1), trail: Array.from({ length: KEPT }, () => new THREE.Vector3()), n: 0, since: 0, turn: 0 };
  for (let i = 0; i < KEPT; i++) { const a = (-i * FINE_M) / 14; s.trail[i]!.set(bay.x + Math.cos(a) * 14, SEA_LEVEL - DEEP_M, bay.z + Math.sin(a) * 14); }
  return s;
}
const to = new THREE.Vector3(), want = new THREE.Vector3();
/** Where its head goes `t` seconds into breaking out and standing over somebody at `by`: up through the hole, over, and down to look at them. */
export function standsAt(out: V, bay: FrozenBay, by: { x: number; z: number }, t: number) {
  const dx = by.x - bay.x, dz = by.z - bay.z, l = Math.hypot(dx, dz) || 1, up = smooth(t / 1.15), over = smooth((t - 0.75) / 1.9), sway = Math.sin(t * 0.9) * 0.5 * over, lean = Math.min(l - 2.6, 5.4) * over;
  return out.set(bay.x + (dx / l) * (lean - 1.2) - (dz / l) * sway, SEA_LEVEL - 7 + up * 17.2 - over * (4.7 + 1.1 * smooth((t - 4) / 2)) + 0.25 * Math.sin(t * 1.3) * over, bay.z + (dz / l) * (lean - 1.2) + (dx / l) * sway);
}
/** One step of `dt` seconds; `by` is who it swims under. */
export function swim(s: Swims, bay: FrozenBay, does: Does, by: { x: number; z: number } | null, t: number, dt: number) {
  s.turn += dt;
  const old = s.head.clone(), a = s.turn * (does === 'comes' ? 0.75 : 0.22), wide = does === 'comes' ? 5.5 : 9 + 6 * Math.sin(s.turn * 0.11), mx = by && does !== 'by' ? by.x : by ? bay.x + (by.x - bay.x) * 0.6 : bay.x, mz = by && does !== 'by' ? by.z : by ? bay.z + (by.z - bay.z) * 0.6 : bay.z;
  if (does === 'stands') { standsAt(to, bay, by ?? bay, t); s.head.lerp(to, 1 - Math.exp(-dt * 9)); }
  else {
    if (does === 'dives') to.set(bay.x, SEA_LEVEL - 8.5 - 2 * smooth(t / DIVES_S), bay.z);
    // It goes as it came: over the far lip of the hole and down, its neck after it.
    else if (does === 'goes' && t < 1.7) { const k = smooth(t / 1.7), l = Math.hypot(s.head.x - bay.x, s.head.z - bay.z) || 1; to.set(bay.x - ((s.head.x - bay.x) / l) * 2.4, SEA_LEVEL + 7 * (1 - k * k) - 6 * k, bay.z - ((s.head.z - bay.z) / l) * 2.4); }
    else to.set(mx + Math.cos(a) * wide, SEA_LEVEL - (does === 'comes' ? NEAR_M : DEEP_M) + Math.sin(s.turn * 0.5) * 0.7, mz + Math.sin(a) * wide);
    const fast = does === 'by' ? SLOW : does === 'goes' && t < 1.7 ? 11 : FAST;
    want.copy(to).sub(s.head);
    const far = want.length();
    s.way.lerp(want.normalize(), 1 - Math.exp(-dt * (does === 'goes' ? 6 : 2.2))).normalize();
    s.head.addScaledVector(s.way, Math.min(fast, far * 2.5 + 0.8) * dt);
    if (does !== 'goes' || t > 1.7) s.head.y = Math.min(s.head.y, SEA_LEVEL - 3.2 + Math.max(0, HOLE_R - Math.hypot(s.head.x - bay.x, s.head.z - bay.z)) * 0.2);
  }
  s.since += old.distanceTo(s.head);
  while (s.since > FINE_M) { s.since -= FINE_M; s.trail.unshift(s.trail.pop()!); s.trail[0]!.copy(s.head); s.n++; }
}
/** Where its joints are: `step` metres apart along the way it came. */
export function alongTrail(out: V[], s: Swims, step: number) {
  out[0]!.copy(s.head);
  let i = 0, left = Math.max(1e-3, s.head.distanceTo(s.trail[0]!)), a = s.head, b = s.trail[0]!, need = step, gone = 0;
  for (let k = 1; k < out.length; k++) {
    while (gone + left < need && i < s.trail.length - 1) { gone += left; i++; a = b; b = s.trail[i]!; left = Math.max(1e-3, a.distanceTo(b)); }
    out[k]!.copy(a).lerp(b, Math.min(1, (need - gone) / left));
    need += step;
  }
  return out;
}
/** How far it turns its head aside `t` seconds into standing over somebody, radians: its eyes sit on the sides of its head, so it looks with the one, and then with the other. */
export const aside = (t: number) => 0.68 * smooth((t - 1.6) / 1.1) - 1.32 * smooth((t - 5.4) / 1.3);
/** How high over the ice its head stands. */
export const over = (s: Swims) => s.head.y - ICE_FACE;
