// The life in the first-person hands between gestures (render/playerRender.jsx): they lag behind a turn of the head, bob
// with each stride, lift as the player falls and dip on landing, and breathe. Pure, on the world clock.

import type { Point } from '../types/place.ts';

const LAG_S = 0.09;       // how far behind the eye the hands run
const LAG_M = 0.028;      // metres of drift at a radian a second
const LAG_MAX = 0.055;
const STRIDE_M = 2.3;     // two steps
const FULL_BOB_MPS = 5;
const FALL_M = 0.006;     // metres of lift at a metre a second of fall
const FALL_MAX = 0.07;

const clamp = (v: number, m: number) => Math.min(m, Math.max(-m, v));

export const makeSway = () => ({ yaw: NaN, pitch: 0, x: 0, y: 0, z: 0, lagX: 0, lagY: 0, fall: 0, fallV: 0, bob: 0, phase: 0, breath: 0, out: { x: 0, y: 0, z: 0, roll: 0, pitch: 0 } });

/**
 * One frame of `dt` world seconds, for an eye looking `yaw`, `pitch` (radians) at world `p`. Returns the offset of both
 * hands, metres and radians. `amount` scales it (0 for a player who turned motion down). Allocates nothing.
 */
export function stepSway(s: ReturnType<typeof makeSway>, dt: number, yaw: number, pitch: number, p: Point, amount = 1) {
  const out = s.out;
  if (!(dt > 0)) return out;
  if (Number.isNaN(s.yaw)) { s.yaw = yaw; s.pitch = pitch; s.x = p.x; s.y = p.y; s.z = p.z; }
  const turn = Math.atan2(Math.sin(yaw - s.yaw), Math.cos(yaw - s.yaw)) / dt;
  const nod = (pitch - s.pitch) / dt;
  const moved = Math.hypot(p.x - s.x, p.z - s.z);
  // A step up a block or a teleport is not a fall.
  const vy = Math.abs(p.y - s.y) > 1.5 ? 0 : (p.y - s.y) / dt;
  const mps = moved > 1.5 ? 0 : moved / dt;
  s.yaw = yaw; s.pitch = pitch; s.x = p.x; s.y = p.y; s.z = p.z;

  const k = 1 - Math.exp(-dt / LAG_S);
  s.lagX += (clamp(turn * LAG_M, LAG_MAX) - s.lagX) * k;
  s.lagY += (clamp(-nod * LAG_M, LAG_MAX) - s.lagY) * k;
  // A soft spring, so a landing dips the hands past their rest and lets them settle.
  const h = Math.min(dt, 1 / 30);
  const grounded = Math.abs(vy) < 1.2;
  s.fallV += ((grounded ? 0 : clamp(-vy * FALL_M, FALL_MAX)) - s.fall) * 160 * h - s.fallV * 16 * h;
  s.fall += s.fallV * h;
  s.bob += ((grounded ? Math.min(1, mps / FULL_BOB_MPS) : 0) - s.bob) * (1 - Math.exp(-dt / 0.12));
  s.phase = (s.phase + (Math.min(moved, 0.5) / STRIDE_M) * Math.PI * 2) % (Math.PI * 2);
  s.breath = (s.breath + dt * 1.5) % (Math.PI * 2);

  const side = Math.sin(s.phase) * s.bob;
  const step = Math.abs(Math.cos(s.phase)) * s.bob;
  out.x = (s.lagX + side * 0.014) * amount;
  out.y = (s.lagY + s.fall - step * 0.016 + Math.sin(s.breath) * 0.0035) * amount;
  out.z = step * 0.01 * amount;
  out.roll = (s.lagX * -1.1 + side * 0.018) * amount;
  out.pitch = (s.lagY * 0.9 + s.fall * 0.6) * amount;
  return out;
}
