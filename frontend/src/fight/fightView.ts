// fightView.ts: the eye in a fight. What a blow does to the view is laid on the camera at the end of the controller's frame and taken off
// again at the start of the next, so nothing that reads or turns the camera ever meets it. Seen from behind, the eye stands off the right
// shoulder, and comes in for any wall that is in its way.
import type { PerspectiveCamera } from 'three';
import { playerFight } from './playerFight.ts';
import type { Off } from './shake.ts';

export type View = 'eyes' | 'shoulder';
const KEY = 'crafty-fight-view';
const asked = (): View | null => { try { return new URLSearchParams(location.search).get('fight') === 'shoulder' ? 'shoulder' : localStorage.getItem(KEY) as View | null; } catch { return null; } };
export const fightLook = {
  view: (typeof location === 'undefined' ? null : asked()) ?? 'eyes' as View,
  /** Where the head has gone from where it rests, body space, metres: a crouch and a lunge carry the eye with them. */
  head: { x: 0, y: 0, z: 0 },
  /** How far the eye stands off now, 0 in the head to 1 at the shoulder. */
  out: 0,
  /** How far round the hero it has come from where the player looks, so that hero and foe stand side by side: what "ahead" means turns with it. */
  round: 0,
};
export function setView(view: View) { fightLook.view = view; try { localStorage.setItem(KEY, view); } catch { /* a private window keeps it for the visit */ } }

const laid: Off = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, fov: 0 };
/** Takes the last frame's blow off the camera. */
export function unseeFight(camera: PerspectiveCamera) {
  camera.position.x -= laid.x; camera.position.y -= laid.y; camera.position.z -= laid.z;
  camera.rotation.y -= laid.yaw; camera.rotation.x -= laid.pitch; camera.rotation.z -= laid.roll;
  camera.fov -= laid.fov;
  laid.x = laid.y = laid.z = laid.yaw = laid.pitch = laid.roll = laid.fov = 0;
}

const BACK = 2.45, SIDE = 0.92, UP = -0.08, ROUND = 0.42;
interface Sweep { (from: { x: number; y: number; z: number }, dir: { x: number; y: number; z: number }, far: number): number | null }
let boom = BACK, roundV = 0;

/** Lays this frame's on. `on`: the player is on foot and in the new fight. `sweep`: how far a ball goes that way before it meets rock. */
export function seeFight(camera: PerspectiveCamera, on: boolean, dt: number, juice: number, sweep: Sweep) {
  const { shake } = playerFight;
  shake.amount = juice;
  const o = shake.step(dt), want = on && fightLook.view === 'shoulder' ? 1 : 0;
  fightLook.out += (want - fightLook.out) * (1 - Math.exp(-dt * 9));
  if (Math.abs(want - fightLook.out) < 0.002) fightLook.out = want;
  if (!on && !fightLook.out) return;
  const { rotation } = camera, k = fightLook.out, near = 1 - k, h = fightLook.head, foe = playerFight.target, p = camera.position;
  // Close to someone, the eye goes round to the right, or the hero's back would hide who they fight.
  const gap = foe ? Math.hypot(foe.x - p.x, foe.z - p.z) : 9, wantRound = foe && !foe.dead && gap < 4.5 ? ROUND * k : 0;
  roundV += ((wantRound - fightLook.round) * 3.4 - roundV) * (1 - Math.exp(-dt * 7));
  fightLook.round += roundV * dt;
  const heading = rotation.y + fightLook.round, c = Math.cos(heading), s = Math.sin(heading);
  // The view's right is (c, -s), its ahead (-s, -c); the body's left is the view's -right.
  let right = o.x - h.x * near, up = o.y + h.y * near, ahead = o.z + h.z * near;
  if (k > 0) {
    // Back along the look and off to the side, from the head.
    const cp = Math.cos(rotation.x), sp = Math.sin(rotation.x);
    const from = { x: p.x, y: p.y + UP, z: p.z }, side = sweep(from, { x: c, y: 0, z: -s }, SIDE), across = Math.min(SIDE, side ?? SIDE);
    const at = { x: from.x + c * across, y: from.y, z: from.z - s * across };
    // One who comes close is not let fill the picture.
    const far = BACK + Math.max(0, Math.min(0.9, (2 - gap) * 0.9));
    const wall = sweep(at, { x: s * cp, y: -sp, z: c * cp }, far), room = Math.min(far, wall ?? far);
    boom += (room - boom) * (room < boom ? 1 : 1 - Math.exp(-dt * 6));
    right += across * k; up += (UP + (boom - BACK) * 0.3 - sp * boom) * k; ahead -= cp * boom * k;
  }
  laid.x = c * right - s * ahead; laid.y = up; laid.z = -s * right - c * ahead;
  laid.yaw = o.yaw + fightLook.round - 0.06 * k; laid.pitch = o.pitch - 0.05 * k; laid.roll = o.roll;
  laid.fov = o.fov - 18 * k;
  camera.position.x += laid.x; camera.position.y += laid.y; camera.position.z += laid.z;
  rotation.y += laid.yaw; rotation.x += laid.pitch; rotation.z += laid.roll;
  camera.fov += laid.fov;
  camera.updateProjectionMatrix();
}
