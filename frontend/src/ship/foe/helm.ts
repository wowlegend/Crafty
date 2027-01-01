// helm.ts: who steers a ship that fights, and where her guns' shots fall. Pure: the keys a sailor would press (ship/sail.ts), from
// where she is, what she is after and how deep the water lies; and a volley, the same on every screen that has its numbers.
import { headway, type HelmKeys, type Hull, type Waters } from '../sail.ts';

export interface Spot { x: number; z: number }
export interface Mark extends Spot { vx: number; vz: number }
/** The ring she sails about the reef, and how far from its middle she will follow anyone. */
export const RING_M = 98, LEASH_M = 175;
/** The distance she likes to fight at, and the nearest and furthest she fires from. */
export const STAND_OFF_M = 46, NEAR_M = 20, FAR_M = 78;
/** Water she will not sail in: shallower than this, metres. */
const SHOAL_M = 3.4;
const LOOKS = [5, 11, 17, 24, 32, 41, 50];
/** How far off her course she looks for water, radians, nearest first. */
const TURNS = [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.45, -1.45, 1.9, -1.9, 2.4, -2.4, Math.PI];

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** The yaw whose bow points along (x, z). */
export const yawTo = (x: number, z: number) => Math.atan2(-x, -z);

/** How far ahead of her the water stays deep along `yaw`, metres. */
export function roomAhead(h: Readonly<Hull>, yaw: number, deep: Waters['depth']) {
  const dx = -Math.sin(yaw), dz = -Math.cos(yaw);
  for (const d of LOOKS) {
    for (const side of [-4.5, 0, 4.5]) if (deep(h.x + dx * d - dz * side, h.z + dz * d + dx * side) < SHOAL_M) return d;
  }
  return 60;
}

/** Of the ways near `course`, the one with the most water under it. */
export function clearest(h: Readonly<Hull>, course: number, deep: Waters['depth']) {
  let best = course, bestScore = -Infinity;
  for (const t of TURNS) {
    const yaw = course + t, score = roomAhead(h, yaw, deep) * 1.4 - Math.abs(t) * 14 - Math.abs(wrap(yaw - h.yaw)) * 5;
    if (score > bestScore) { bestScore = score; best = yaw; }
  }
  return best;
}

/** Where she means to go: which way, how fast, and how far ahead of her the water stays deep. */
export interface Course { yaw: number; pace: number; ahead: number }

/**
 * Her course from here. With `prey` she comes alongside it at STAND_OFF_M, broadside on, going its way; without, or once it
 * has run past her leash, she goes round `reef`. It sounds the water in some three hundred places: not one for every frame.
 */
export function lookOut(h: Readonly<Hull>, reef: Spot, prey: Mark | null, deep: Waters['depth']): Course {
  const strayed = Math.hypot(h.x - reef.x, h.z - reef.z);
  const about: Mark = prey && strayed < LEASH_M ? prey : { ...reef, vx: 0, vz: 0 };
  const far = about === prey ? STAND_OFF_M : RING_M;
  const dx = h.x - about.x, dz = h.z - about.z, d = Math.hypot(dx, dz) || 1;
  const fx = -Math.sin(h.yaw), fz = -Math.cos(h.yaw);
  // Round it, whichever way she is already going, and in or out as she is too far or too near.
  const way = fx * -dz + fz * dx >= 0 ? 1 : -1;
  const off = Math.max(-1.2, Math.min(1.2, (d - far) / 24));
  const tx = (-dz / d) * way - (dx / d) * off, tz = (dx / d) * way - (dz / d) * off;
  const course = yawTo(tx, tz);
  const best = clearest(h, course, deep);
  const ahead = roomAhead(h, h.yaw, deep);
  const pace = Math.min(ahead < 12 ? 0 : ahead < 25 ? 4 : ahead < 42 ? 7 : 20, about === prey ? Math.max(8, Math.min(17, Math.hypot(prey.vx, prey.vz) * (d > far + 14 ? 1.4 : 0.95))) : 7.5);
  return { yaw: best, pace, ahead };
}

/** The keys that keep her to it at this moment: `keys` is rewritten and answered. */
export function steer(h: Readonly<Hull>, { yaw, pace, ahead }: Course, keys: HelmKeys = {}): HelmKeys {
  const turn = wrap(yaw - h.yaw), v = headway(h);
  keys.left = turn > 0.05;
  keys.right = turn < -0.05;
  keys.go = v < pace;
  keys.back = v > pace + (ahead < 25 ? 0.5 : 2.5);
  return keys;
}

/** Whether her side is to the mark, near enough and not on top of it. */
export function broadside(h: Readonly<Hull>, m: Spot): boolean {
  const dx = m.x - h.x, dz = m.z - h.z, d = Math.hypot(dx, dz);
  if (d < NEAR_M || d > FAR_M) return false;
  return Math.abs((dx / d) * Math.sin(h.yaw) + (dz / d) * Math.cos(h.yaw)) < 0.74;
}

// ---- A volley ---------------------------------------------------------------------------------------------------------------

/** Seconds from the flash to the splash: the rings close on the water for as long. */
export const FLIGHT_S = 1.8;
/** A shot this near a ship's middle, or a swimmer, is a hit, metres. */
export const SHIP_HIT_M = 6, SWIM_HIT_M = 3;
/** One volley as plain numbers, so a friend's browser works out the same shots: which it was, where the mark was and how it went,
 *  where she lay, and how many shots. */
export interface Volley { n: number; at: Mark; from: Spot; shots: number }

/**
 * Where its shots land. The first falls where the mark was when the guns went off, so whoever lies still is hit; the others
 * fall to its sides, never where a ship that holds its course and keeps some way on will be: a player who sails is missed.
 */
export function shotsOf({ n, at, from, shots }: Volley): Spot[] {
  const out: Spot[] = [{ x: at.x, z: at.z }];
  const dx = at.x - from.x, dz = at.z - from.z;
  const speed = Math.hypot(at.vx, at.vz);
  for (let i = 1; i < shots; i++) {
    // Over and under, then wide to both sides, each volley a little turned from the last.
    const a = Math.atan2(dz, dx) + (i % 2 ? 0 : Math.PI) + Math.floor((i - 1) / 2) * 1.35 + 0.5 * Math.sin(n * 2.4 + i);
    const r = 10.5 + 2 * Math.sin(n * 1.7 + i * 2.1);
    const p = { x: at.x + Math.cos(a) * r, z: at.z + Math.sin(a) * r };
    if (speed > 3) {
      // Keep clear of the water she will be in when they land.
      const mx = at.x + at.vx * FLIGHT_S, mz = at.z + at.vz * FLIGHT_S, ox = p.x - mx, oz = p.z - mz, o = Math.hypot(ox, oz);
      const clear = SHIP_HIT_M + 3.5;
      if (o < clear) {
        // Straight back toward where the mark was: behind her, a near miss she can see.
        p.x = at.x - (at.vx / speed) * (i * 3.5); p.z = at.z - (at.vz / speed) * (i * 3.5);
      }
    }
    out.push(p);
  }
  return out;
}

/** The nearest of a volley's shots to a place, metres. */
export const nearestShot = (shots: readonly Spot[], p: Spot) => shots.reduce((m, s) => Math.min(m, Math.hypot(s.x - p.x, s.z - p.z)), Infinity);
