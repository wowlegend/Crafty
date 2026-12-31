// mobSlide.ts: a struck monster thrown back over a few frames, fast at first and slower at the end, and off its feet by the blows that lift. A blow with
// weight has to be followed by the eye; a nudge moves in one frame (game/shove.ts drainKnockback). While it lasts, what an older reply of the mind says
// of its place is not taken (systems/AIWorkerSystem.tsx).
import type { Mob } from '../ecs/entity.ts';
import { GameMethods } from '../GameMethods.ts';
import type { Triple } from '../types/place.ts';
import { shoveAgainstWalls } from './shove.ts';
import type { FloorAt } from './mobFloor.ts';
import { isFrozen } from './frost.ts';
import { MOB_TYPES } from './mobTypes.ts';

/** A mob's body, `[wide, high, deep]` in metres: its own (a hybrid's), else its kind's. */
const MAN: Triple = [0.8, 1.5, 0.6];
type Sized = Pick<Mob, 'bodySize' | 'type' | 'missionSize' | 'smallUntil'>;
/** What one a wonder has made small is of itself: its size, and how hard it hits. */
const SMALL = { size: 0.42, hurts: 0.3 };
export const smallness = (e: Pick<Mob, 'smallUntil'>, of: keyof typeof SMALL) => (e.smallUntil ? SMALL[of] : 1);
export const bodySizeOf = (e: Sized): Readonly<Triple> => {
  const own = e.bodySize || MOB_TYPES[e.type]?.bodySize || MAN, k = (e.missionSize || 1) * smallness(e, 'size');
  return k !== 1 ? [own[0] * k, own[1] * k, own[2] * k] : own;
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
/** How much further one goes in `ms` that is thrown anew in every frame of them, as a hole draws at it, than one thrown once and let run out. */
export const drawnOver = (ms: number) => (RATE * ms / 1000) / (1 - Math.exp(-RATE * ms / 1000));

/** Whom the player's own blade is on its way to (fight/edge.ts), and what has thrown them since: it waits for the blade, which would
 *  else cut the air where they stood. */
const due = new Map<Mob, { x: number; z: number; toss: number } | null>();
export const bladeDue = (e: Mob) => { due.set(e, null); };
/** The blade is there: what waited for it. */
export function bladeMet(e: Mob) { const t = due.get(e); due.delete(e); return t ?? null; }
/** The blade is through: whoever it has not met after all is thrown now. */
export function bladeThrough(now: number) {
  for (const [e, t] of [...due]) { due.delete(e); if (t) slideMob(e, t.x, t.z, Math.hypot(t.x, t.z), now, t.toss); }
}

/** Throw `e` `metres` along (dx, dz) from world time `now`; `toss` metres up for the blows that lift it. */
export function slideMob(e: Mob | null | undefined, dx: number, dz: number, metres: number, now: number, toss = 0) {
  if (!e || e.isStatic || e.isNPC || e.crusted || isFrozen(e, now) || !(metres > 0)) return;
  const d = Math.hypot(dx, dz);
  if (d < 1e-3) return;
  if (due.has(e) && e.health > 0) {
    const t = due.get(e);
    if (!t || metres >= Math.hypot(t.x, t.z)) due.set(e, { x: (dx / d) * metres, z: (dz / d) * metres, toss });
    e.knockback = null;
    return;
  }
  const m = metres * heft(e);
  throwMob(e, (dx / d) * m, (dz / d) * m);
  // Thrown, not drawn along: a hole that pulls at a body every frame does not beat it against the wall between them.
  if (toss > 0 && e.slide) e.slide.hard = true;
  if (toss > 0) e.toss = { at: now, h: toss * heft(e), ms: 380 + 160 * toss * heft(e) };
}

/** Set `e` sliding by (x, z) metres, no further than `most`. */
export function throwMob(e: Mob, x: number, z: number, most = Infinity) {
  const c = Math.min(1, most / (Math.hypot(x, z) || 1));
  e.slide = { x: x * c, z: z * c };
  e.knockback = null;
  if (e.rushing) e.foiledAt = e.actAt; // struck out of the air, a leap bites nobody
}

export const isSliding = (e: Mob) => !!e.slide;

/** How high a tossed mob is over its feet at world time `now`, 0 when it is down (MobModel draws it there). */
export function tossHeight(e: Pick<Mob, 'toss'>, now: number) {
  if (!e.toss) return 0;
  const t = (now - e.toss.at) / e.toss.ms;
  if (t >= 1 || t < 0) return 0;
  return 4 * e.toss.h * t * (1 - t);
}

/** Hears of a body thrown against a wall: how many metres it still had to go, and the way it went, a unit. */
export const slams: { hear: ((e: Mob, left: number, way: { x: number; z: number }) => void) | null } = { hear: null };
/** With more than this still to go it is a slam, metres. */
const SLAM_M = 0.55;
/** A stone is asked for so far over a body's own point, metres: over the steps and the altar of an old place. A monster stands in those up to its waist, for its
 *  floor is the land's (world/groundIndex.ts), and is thrown over their edge. Asked from the point itself, the steps are a wall round every one of them. */
export const OVER_STEPS_M = 0.9;

/** One frame of every slide: `dt` world seconds, `floorAt` the mob floor probe. */
export function stepSlides(entities: Iterable<Mob>, dt: number, floorAt: FloorAt | null = null) {
  if (!(dt > 0)) return;
  const k = 1 - Math.exp(-RATE * dt);
  for (const e of entities) {
    const s = e?.slide;
    if (!s || (e.heldUntil ?? 0) > performance.now()) continue; // held where it was struck, then thrown
    if (e.remote && !e.dyingUntil) continue; // whoever runs it is told, and moves it (net/mobSync.ts)
    // A corpse is thrown too: the blow that kills is the one to see.
    const mx = s.x * k, mz = s.z * k;
    if (floorAt) { // a spider too: who is thrown does not climb
      const { x, z } = e.position, y = e.position.y + OVER_STEPS_M, asked = Math.hypot(mx, mz), r = bodyRadius(e), on = 1 + r / asked;
      // An arch or a tower is not ground (world/structureColliders.ts), and stops it at its face all the same.
      const stone = GameMethods.wallBetween?.({ x, y, z }, { x: x + mx * on, y, z: z + mz * on }) ?? null, part = stone === null ? 1 : Math.max(0, stone - r) / asked;
      shoveAgainstWalls(e.position, x + mx * part, z + mz * part, floorAt);
      const left = Math.hypot(s.x, s.z), went = ((e.position.x - x) * mx + (e.position.z - z) * mz) / (asked || 1);
      if (s.hard && left > SLAM_M && asked > 0.02 && went < asked * 0.35) { e.slide = null; e.snapSync = true; slams.hear?.(e, left, { x: s.x / left, z: s.z / left }); continue; }
    }
    else { e.position.x += mx; e.position.z += mz; }
    e.snapSync = true;
    s.x -= mx;
    s.z -= mz;
    if (Math.hypot(s.x, s.z) < 0.03) e.slide = null;
  }
}
