// shots.ts — balls from the bow gun that are only seen: a friend's, on every screen but the one that decides what it broke
// (the leader's, where it is a true one: gun.ts), so a shot hurts and breaks once however many watch it.
import * as THREE from 'three';
import { BALL_MPS, DROP, fall, gun, type Ball } from './gun.ts';

export const seen: Ball[] = Array.from({ length: 4 }, () => ({ on: false, at: new THREE.Vector3(), v: new THREE.Vector3(), left: 0 }));
const _v = new THREE.Vector3();

function showBall(at: THREE.Vector3, v: THREE.Vector3, left: number) {
  const b = seen.find((x) => !x.on);
  if (!b) return;
  b.at.copy(at); b.v.copy(v); b.left = left; b.on = true;
}
/** The shot that comes down at `mark` from the gun's mouth `at`. */
export function showShot(at: THREE.Vector3, mark: { x: number; y: number; z: number }) {
  const t = Math.max(0.3, Math.hypot(mark.x - at.x, mark.y - at.y, mark.z - at.z) / BALL_MPS);
  _v.set(mark.x, mark.y, mark.z).sub(at).divideScalar(t);
  _v.y += 0.5 * DROP * t;
  showBall(at, _v, t + 0.6);
}
export function stepSeen(dt: number) {
  for (const b of seen) {
    if (!b.on) continue;
    const met = fall(b, dt);
    if (!met) continue;
    b.on = false;
    gun.landed.push({ x: b.at.x, y: b.at.y, z: b.at.z, water: met === 'water' });
  }
}
