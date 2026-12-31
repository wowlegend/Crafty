// stroll.ts: how one of the family's house gets about the village: up from where they squat or kneel, round its walls, slower into a turn and at
// the end of the way.
import type { Flat } from '../types/place.ts';
import { wayBetween } from '../world/villageGround.ts';

export interface Walker extends Flat {
  /** The pace, metres a second, and the way the body is to face. */
  v: number; toward: number;
  /** What the body does where it stands (render/folk.ts). */
  doing: string | undefined;
  way: Flat[]; goal: Flat | null;
  /** Seconds until the feet are free. */
  busy: number;
}
export const RISE_S = 0.6;
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export const off = (a: Flat, b: Flat) => Math.hypot(a.x - b.x, a.z - b.z);

/** One step to `at`, then round to `yaw` (null: as they came). True once there with nothing in hand. */
export function stroll(c: Walker, at: Flat, yaw: number | null, pace: number, dt: number): boolean {
  if (!c.goal || off(at, c.goal) > 0.35) {
    c.goal = { x: at.x, z: at.z };
    c.way = off(c, at) > 0.35 ? wayBetween(c, at) : [];
  }
  if (c.way.length && c.doing) { c.doing = undefined; c.busy = RISE_S; }
  let want = 0, face = yaw;
  if (c.way.length) {
    if (off(c, c.way[0]) < 0.14) c.way.shift();
    const to = c.way[0];
    if (to) {
      const left = off(c, to);
      face = Math.atan2(to.x - c.x, to.z - c.z);
      const turn = Math.abs(wrap(face - c.toward)), last = c.way.length === 1 ? left : Infinity;
      if (c.busy === 0) want = Math.min(pace * (1 - 0.4 * Math.min(1, turn)), 0.2 + last * 2.4);
      const step = Math.min(left, c.v * dt);
      c.x += ((to.x - c.x) / (left || 1)) * step;
      c.z += ((to.z - c.z) / (left || 1)) * step;
    }
  }
  c.v = c.way.length ? c.v + Math.max(-9 * dt, Math.min(6 * dt, want - c.v)) : 0;
  if (face !== null) c.toward += Math.max(-7 * dt, Math.min(7 * dt, wrap(face - c.toward)));
  return !c.way.length && c.busy <= 0;
}
