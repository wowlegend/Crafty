// carried.ts: what a friend's body is about when it neither walks nor fights: it rides. Read off what their own
// page tells of it (net/ways.ts), and followed between one word of it and the next.
import { MOUNTS, RIDDEN, type MountKind } from '../../pets/ride.ts';
import { soon, turned, type Ways } from '../ways.ts';

export interface Carried {
  /** The loop their body is in (motion/life.ts Told.doing); nothing while they are on their own feet, in the water or under a kite. */
  doing: '' | 'ride';
  /** What they sit on, how high that seats them, metres, and its heading. */
  on: MountKind | null;
  lift: number;
  heading: number;
  /** Which way they face, as a camera's yaw: along the saddle. */
  yaw: number;
}
export const makeCarried = (): Carried => ({ doing: '', on: null, lift: 0, heading: 0, yaw: 0 });

const NONE: Ways = {};

/** One frame on, `dt` seconds. */
export function stepCarried(c: Carried, f: { x: number; y: number; z: number; yaw: number; alive?: boolean; ways?: Ways }, dt: number): Carried {
  const { ride } = f.ways ?? NONE, was = c.doing, kind = f.alive !== false && ride ? RIDDEN[ride[0]] ?? null : null, k = soon(dt, 14);
  if (kind) {
    const to = (ride![2] ?? 0) / 100, lift = Math.min(MOUNTS[kind].eye, Math.max(0, (ride![1] ?? 0) / 100));
    if (!c.on) { c.heading = to; c.lift = 0; }
    c.heading = turned(c.heading, to, k);
    c.lift += (lift - c.lift) * k;
  } else c.lift *= 1 - k;
  c.on = kind;
  c.doing = f.alive === false ? '' : kind ? 'ride' : '';
  const to = c.doing ? c.heading : f.yaw;
  c.yaw = c.doing && was ? turned(c.yaw, to, k) : to;
  return c;
}
