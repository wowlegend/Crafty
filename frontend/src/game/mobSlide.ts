// mobSlide.ts — a struck monster thrown back over a few frames, and tossed off its feet by the blows that lift.
//
// The knockback field (game/captureRest.js drainKnockback) moves a mob in one frame, which is right for a nudge and wrong
// for a blow with weight: the eye needs to follow the body. A slide is metres still to go, spent fast at first and slower
// at the end, through the same wall rule. While it lasts, the main thread owns the position (systems/AIWorkerSystem.jsx
// keeps a worker's older one out). A spider's leap is one too.
import type { Mob } from '../ecs/entity.ts';
import type { Triple } from '../types/place.ts';
import { shoveAgainstWalls } from './captureRest.ts';
import type { FloorAt } from './mobFloor.ts';
import { CLIMBERS } from './localPath.ts';
import { isFrozen } from './frost.ts';
import { MOB_TYPES } from './mobTypes.ts';

/** A mob's body, `[wide, high, deep]` in metres: its own (a hybrid's), else its kind's. */
const MAN: Triple = [0.8, 1.5, 0.6];
type Sized = Pick<Mob, 'bodySize' | 'type' | 'missionSize'>;
export const bodySizeOf = (e: Sized): Readonly<Triple> => {
  const own = e.bodySize || MOB_TYPES[e.type]?.bodySize || MAN, k = e.missionSize;
  return k ? [own[0] * k, own[1] * k, own[2] * k] : own;
};
/** How far its sides stand from its middle, metres. */
export const bodyRadius = (e: Sized) => { const [w, , d] = bodySizeOf(e); return Math.max(w, d) / 2; };

/** A big body moves less: metres thrown, x this. */
export function heft(e: Mob) {
  const [w, h, d] = bodySizeOf(e);
  const size = Math.cbrt(w * h * d);
  const rank = e.elite === 'captain' || e.elite === 'bloodlord' ? 0.45 : e.elite ? 0.75 : 1;
  return rank * Math.min(1.5, Math.max(0.35, 0.85 / size));
}

const RATE = 11; // the share of what is left, a second

/** Throw `e` `metres` along (dx, dz) from world time `now`; `toss` metres up for the blows that lift it. */
export function slideMob(e: Mob | null | undefined, dx: number, dz: number, metres: number, now: number, toss = 0) {
  if (!e || e.isStatic || e.isNPC || e.crusted || isFrozen(e, now) || !(metres > 0)) return;
  const d = Math.hypot(dx, dz);
  if (d < 1e-3) return;
  const m = metres * heft(e);
  e.slide = { x: (dx / d) * m, z: (dz / d) * m };
  e.pounce = null; // struck out of the air, a leap bites nobody
  e.knockback = null;
  if (toss > 0) e.toss = { at: now, h: toss * heft(e), ms: 380 + 160 * toss * heft(e) };
}

/** A mob springs at (x, z) under its own power, off the ground, to come down `short` metres before it. */
export function leapAt(e: Mob, x: number, z: number, short: number, now: number) {
  const dx = x - e.position.x, dz = z - e.position.z, d = Math.hypot(dx, dz), m = d - short;
  e.slide = m > 0 ? { x: (dx / d) * m, z: (dz / d) * m } : null;
  e.toss = { at: now, h: 0.9, ms: 420 };
  e.knockback = null;
}

export const isSliding = (e: Mob) => !!e.slide;

/** How high a tossed mob is over its feet at world time `now`, 0 when it is down (MobModel draws it there). */
export function tossHeight(e: Mob, now: number) {
  if (!e.toss) return 0;
  const t = (now - e.toss.at) / e.toss.ms;
  if (t >= 1 || t < 0) return 0;
  return 4 * e.toss.h * t * (1 - t);
}

/** One frame of every slide: `dt` world seconds, `floorAt` the mob floor probe. */
export function stepSlides(entities: Iterable<Mob>, dt: number, floorAt: FloorAt | null = null) {
  if (!(dt > 0)) return;
  const k = 1 - Math.exp(-RATE * dt);
  for (const e of entities) {
    const s = e?.slide;
    if (!s) continue;
    // A corpse is thrown too: the blow that kills is the one to see.
    const mx = s.x * k, mz = s.z * k;
    const tx = e.position.x + mx, tz = e.position.z + mz;
    if (floorAt && !CLIMBERS.has(e.type)) shoveAgainstWalls(e.position, tx, tz, floorAt);
    else { e.position.x = tx; e.position.z = tz; }
    e.snapSync = true;
    s.x -= mx;
    s.z -= mz;
    if (Math.hypot(s.x, s.z) < 0.03) e.slide = null;
  }
}
