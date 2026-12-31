// carried.ts: what a friend's body is about when it neither walks nor fights: it rides, climbs or hangs from a hook. Read off what their own
// page tells of it (net/ways.ts), and followed between one word of it and the next.
import { MOUNTS, RIDDEN, type MountKind } from '../../pets/mounts.ts';
import { HOLDS } from '../../travel/travel.ts';
import { DANCES, type Dancing } from '../../game/dances.ts';
import { bearerOf, bodyYaw } from '../carry.ts';
import { soon, turned, type Ways } from '../ways.ts';

export interface Carried {
  /** The loop their body is in (motion/life.ts Told.doing); nothing while they are on their own feet, in the water or under a kite. */
  doing: '' | 'ride' | 'climb' | 'hang' | Dancing;
  /** While they dance, how long its tune has played, ms (Friends.tsx). */
  beat?: number;
  /** What they sit on, how high that seats them, metres, and its heading. */
  on: MountKind | null;
  lift: number;
  heading: number;
  /** Which way they face, as a camera's yaw: along the saddle, into the wall or after the hook. */
  yaw: number;
  /** They sit on somebody's shoulders. */
  perched: boolean;
}
export const makeCarried = (): Carried => ({ doing: '', on: null, lift: 0, heading: 0, yaw: 0, perched: false });

const NONE: Ways = {};
/** Further off than any hook reaches (travel/hook.ts), or any line, what they say they hold is nothing. */
const REACH_M = 60;
/** Where the friend's hook has bitten or flies to, or null. */
export function hookOf(f: { x: number; y: number; z: number; ways?: Ways }): { x: number; y: number; z: number; bitten: boolean } | null {
  const w = f.ways?.hook;
  if (!w || w.length < 4) return null;
  const at = { x: w[0] / 100, y: w[1] / 100, z: w[2] / 100, bitten: w[3] === 1 };
  return Math.hypot(at.x - f.x, at.y - f.y, at.z - f.z) < REACH_M ? at : null;
}

/** The Tidewyrm on the friend's line: where the line leads, which way that lies from them and what it is about (fishing/line.ts DOES), or null. */
export function wyrmOf(f: { x: number; z: number; ways?: Ways }): { x: number; z: number; yaw: number; does: number } | null {
  const w = f.ways?.wyrm;
  if (!w || w.length < 4) return null;
  const at = { x: w[0] / 100, z: w[1] / 100, yaw: w[2] / 100, does: w[3] };
  return Math.hypot(at.x - f.x, at.z - f.z) < REACH_M ? at : null;
}

/** One frame on, `dt` seconds. */
export function stepCarried(c: Carried, f: { id?: number; x: number; y: number; z: number; yaw: number; alive?: boolean; away?: boolean; ways?: Ways }, dt: number): Carried {
  const { ride, hold, dance } = f.ways ?? NONE, told = dance && DANCES[dance[0]!], was = c.doing, kind = f.alive !== false && ride ? RIDDEN[ride[0]] ?? null : null, k = soon(dt, 14);
  if (kind) {
    const to = (ride![2] ?? 0) / 100, lift = Math.min(MOUNTS[kind].eye, Math.max(0, (ride![1] ?? 0) / 100));
    if (!c.on) { c.heading = to; c.lift = 0; }
    c.heading = turned(c.heading, to, k);
    c.lift += (lift - c.lift) * k;
  } else c.lift *= 1 - k;
  c.on = kind;
  const bearer = kind || f.alive === false || f.id === undefined ? null : bearerOf(f.id);
  c.perched = bearer !== null;
  c.doing = f.alive === false ? '' : kind || c.perched ? 'ride' : hold?.[0] === HOLDS.climb ? 'climb' : hold?.[0] === HOLDS.hang ? 'hang' : told && !f.away ? `dance.${told.id}` : '';
  const at = c.doing === 'hang' ? hookOf(f) : null;
  const to = c.doing === 'ride' && kind ? c.heading : bearer !== null ? bodyYaw.get(bearer) ?? f.yaw : c.doing === 'climb' ? (hold![1] ?? 0) / 100 : at && Math.hypot(at.x - f.x, at.z - f.z) > 0.3 ? Math.atan2(f.x - at.x, f.z - at.z) : f.yaw;
  c.yaw = c.doing && was ? turned(c.yaw, to, k) : to;
  return c;
}
