/**
 * xpOrbStepper.ts: how what a monster leaves moves, one frame at a time. Pure: no three, no React, a plain object will do.
 *
 * A wisp (experience) is drawn out of the body, hangs in the air a moment, curls, and rushes to whoever is near, faster the longer it
 * flies. A drop or a coin is thrown up, falls, bounces and lies still; then it lifts off and flies in too. One that nobody comes for
 * waits where it is, over the floor of the gap it is in (`groundYAt` is asked with its own height, so one under a tree is not put on
 * the leaves).
 *
 * A pickup is a pool entry with a lifetime: past PICKUP_LIFETIME_S of world time, or past PICKUP_CULL_RANGE from the player, one that is
 * OUTSIDE ITS REACH answers `{ collected: true, expired: true }`: what it carries is owed to the player, so the system banks it without a
 * word rather than dropping it. One within reach is the player's to collect in hand, whatever its age. The pools' bounds (MAX_XP_ORBS,
 * MAX_LOOT_DROPS) are kept by cutXPOrbs and cutLootDrops, which bank the ones out of reach first.
 */
import type { Point } from '../types/place.ts';

/** What lies on the ground to be picked up: an XP orb, a coin or a drop (ecs/entity.ts). */
interface Pickup {
  /** Seconds since it was let go; below zero it is still in the body. */
  age: number;
  position: Point;
  velocity: Point;
  /** It flies to the player from wherever it lies (the Ember Rift, between waves). */
  called?: boolean;
  /** Its own turn, radians: which way a wisp curls. */
  spin?: number;
  /** Seconds it has been flying to the player. */
  flying?: number;
  /** Its age when it came to lie still. */
  landedAt?: number;
  /** The floor under it, and its age when that was last asked. */
  floor?: number;
  askedAt?: number;
  /** The place of the body a wisp is drawn out of, and how high in it. */
  body?: Point;
  rise?: number;
}
export interface Step { readonly collected: boolean; readonly expired?: boolean; /** It struck the ground this frame, for the first time. */ readonly landed?: boolean }
export interface StepCtx { playerPos: Point; groundYAt?: ((x: number, z: number, y: number) => number | null) | null; /** How old one out of reach may grow, when not PICKUP_LIFETIME_S. */ life?: number }

/** World seconds a pickup waits for the player (it ages on the world clock, so a pause or a hitstop does not spend it). */
export const PICKUP_LIFETIME_S = 90;
/** Metres from the player past which a pickup outside its reach is banked at once: the mobs' own cull range (SpawnerSystem maxDistance). */
export const PICKUP_CULL_RANGE = 100;
/** Pickups alive at once: wisps with coins, and drops. A kill is at most six wisps and three coins. */
export const MAX_XP_ORBS = 64;
const MAX_LOOT_DROPS = 32;

/** From this near it comes to a player: a wisp and a coin, and a drop. One on its way keeps coming until they are so many times further off. */
const WISP_REACH = 12, DROP_REACH = 7, CHASE = 2.5;
/** A pickup within this of the player is in their hands. */
const COLLECT_DIST = 1.1;
/** How long a wisp hangs before it goes, and how high over the ground it waits. */
const HANG_S = 0.55, WAIT_M = 0.6;
/** A thing lies this high (its middle), and this long before it lifts off. */
const LIE_M = 0.16, REST_S = 0.12;
/** Ground this much higher than where a thrown thing was is a wall. */
const WALL_M = 0.8;
/** With no ground known under it, it is taken to have landed after this; and however it bounces, it lies where it next strikes after so long. */
const AIR_S = 1.2, BOUNCES_S = 2.5;
/** The floor under one that lies or waits is asked again this often: somebody may dig it away. */
const ASK_S = 0.5;

const WAITING: Step = Object.freeze({ collected: false });
const LANDED: Step = Object.freeze({ collected: false, landed: true });
/** Owed to the player, banked quietly. */
const BANKED: Step = Object.freeze({ collected: true, expired: true });
/** An ordinary collect, with its light and its sound. */
const IN_HAND: Step = Object.freeze({ collected: true });

// How far the player is from a pickup: the distance its reach and the collect are both read at (their chest, half a metre under the eye).
function distanceToPlayer(orb: Pick<Pickup, 'position'>, pp: Point): number {
  const p = orb.position;
  return Math.hypot(pp.x - p.x, pp.y - 0.5 - p.y, pp.z - p.z);
}

/**
 * The pickups to cut so that at most `max` stay, each with what the cut does to it, or null while the pool is within its
 * bound (the frame that needs no cut allocates nothing). The pickups out of reach go first, the oldest first: they are the
 * ones the player is not about to collect, and banking them is silent. If the overflow is larger than they are, the oldest
 * within reach are cut too and COLLECTED IN HAND: a pickup the player is standing in is theirs with its sound and its light.
 */
type Lying = Pick<Pickup, 'age' | 'position'>;
function cutOverBound<P extends Lying>(entities: readonly P[], max: number, playerPos: Point, reach: number): Map<P, Step> | null {
  const over = entities.length - max;
  if (over <= 0) return null;
  const ranked = entities.map((e) => ({ e, near: distanceToPlayer(e, playerPos) < reach }));
  ranked.sort((a, b) => (a.near === b.near ? 0 : a.near ? 1 : -1) || b.e.age - a.e.age);
  const cut = new Map<P, Step>();
  for (let i = 0; i < over; i++) cut.set(ranked[i].e, ranked[i].near ? IN_HAND : BANKED);
  return cut;
}
/** The wisps and coins to cut past MAX_XP_ORBS, with what the cut does to each (see cutOverBound). */
export const cutXPOrbs = <P extends Lying>(entities: readonly P[], playerPos: Point) => cutOverBound(entities, MAX_XP_ORBS, playerPos, WISP_REACH);
/** The loot drops to cut past MAX_LOOT_DROPS, with what the cut does to each (see cutOverBound). */
export const cutLootDrops = <P extends Lying>(entities: readonly P[], playerPos: Point) => cutOverBound(entities, MAX_LOOT_DROPS, playerPos, DROP_REACH);

/** The floor under it, asked anew at most every `every` seconds of its age. */
function floorOf(o: Pickup, ctx: StepCtx, every: number): number | undefined {
  if (o.askedAt === undefined || o.age - o.askedAt >= every || o.age < o.askedAt) {
    const y = ctx.groundYAt?.(o.position.x, o.position.z, o.position.y);
    o.askedAt = o.age;
    if (y !== null && y !== undefined && Number.isFinite(y)) o.floor = y;
  }
  return o.floor;
}

/** Flies it to the player's chest: gently off, then faster and straighter, so that nobody outruns it. True when it is in their hands. */
function flyIn(o: Pickup, dt: number, pp: Point, curl: number): boolean {
  const p = o.position, v = o.velocity;
  const dx = pp.x - p.x, dy = pp.y - 0.5 - p.y, dz = pp.z - p.z, dist = Math.hypot(dx, dy, dz) || 1e-6;
  if (o.flying === undefined) {
    // It swings out to its own side and up before it turns in.
    o.flying = 0;
    v.x = -dz / dist * curl; v.z = dx / dist * curl; v.y = 1.6;
  }
  const t = o.flying += dt, speed = Math.min(34, 2.5 + 52 * t * t), turn = 1 - Math.exp(-(2.5 + 26 * t) * dt);
  v.x += (dx / dist * speed - v.x) * turn; v.y += (dy / dist * speed - v.y) * turn; v.z += (dz / dist * speed - v.z) * turn;
  p.x += v.x * dt; p.y += v.y * dt; p.z += v.z * dt;
  return dist < COLLECT_DIST || Math.hypot(v.x, v.y, v.z) * dt >= dist;
}

/** One step of a wisp: out of the body, hanging, and in. */
export function stepXPOrb(o: Pickup, delta: number, ctx: StepCtx): Step {
  const p = o.position, v = o.velocity, dist = distanceToPlayer(o, ctx.playerPos);
  o.age += delta;
  if (dist > PICKUP_CULL_RANGE && !o.called) return BANKED;
  if (o.age < 0) {
    if (o.body) { p.x = o.body.x; p.y = o.body.y + (o.rise ?? 0); p.z = o.body.z; }
    return WAITING;
  }
  if (o.age < HANG_S) {
    const slow = Math.exp(-3.4 * delta);
    v.x *= slow; v.y *= slow; v.z *= slow;
    p.x += v.x * delta; p.y += v.y * delta; p.z += v.z * delta;
    const y = floorOf(o, ctx, HANG_S);
    if (y !== undefined && p.y < y + 0.2) p.y = y + 0.2;
    return WAITING;
  }
  if (o.called || dist < WISP_REACH * (o.flying === undefined ? 1 : CHASE)) return flyIn(o, delta, ctx.playerPos, 3.4 * Math.sin((o.spin ?? 0) * 7)) ? IN_HAND : WAITING;
  if (o.age >= (ctx.life ?? PICKUP_LIFETIME_S)) return BANKED;
  o.flying = undefined;
  const y = floorOf(o, ctx, ASK_S);
  if (y !== undefined) p.y += (y + WAIT_M - p.y) * (1 - Math.exp(-5 * delta));
  return WAITING;
}

function stepThing(o: Pickup, delta: number, ctx: StepCtx, reach: number): Step {
  const p = o.position, v = o.velocity, dist = distanceToPlayer(o, ctx.playerPos);
  o.age += delta;
  if (dist > PICKUP_CULL_RANGE && !o.called) return BANKED;
  if (o.age < 0) return WAITING; // still in what it comes out of
  if (o.landedAt === undefined && o.flying === undefined) {
    v.y -= 15 * delta;
    const { x, y: from, z } = p;
    p.x += v.x * delta; p.y += v.y * delta; p.z += v.z * delta;
    let y = floorOf(o, ctx, 0);
    // In the rock, whose top may be the hill overhead: down the near side of the wall, or off the ceiling.
    if (y !== undefined && y > from + WALL_M) { p.x = x; p.z = z; v.x = v.z = 0; y = floorOf(o, ctx, 0); }
    if (y !== undefined && y > from + WALL_M) { p.y = from; v.y = 0; y = floorOf(o, ctx, 0); }
    if (y === undefined) { if (o.age > AIR_S) o.landedAt = o.age; return WAITING; }
    if (p.y > y + LIE_M || v.y > 0) return WAITING;
    p.y = y + LIE_M;
    if (v.y < -2.2 && o.age < BOUNCES_S) { v.y *= -0.38; v.x *= 0.5; v.z *= 0.5; return bounced(o); }
    v.x = v.y = v.z = 0;
    o.landedAt = o.age;
    return bounced(o);
  }
  const rested = o.flying !== undefined || o.age - o.landedAt! >= REST_S;
  if (rested && (o.called || dist < reach * (o.flying === undefined ? 1 : CHASE))) return flyIn(o, delta, ctx.playerPos, 1.4 * Math.sin((o.spin ?? 0) * 7)) ? IN_HAND : WAITING;
  if (dist >= reach && o.age >= (ctx.life ?? PICKUP_LIFETIME_S)) return BANKED;
  o.flying = undefined;
  o.landedAt ??= o.age;
  const y = floorOf(o, ctx, ASK_S);
  if (y !== undefined) p.y += (y + LIE_M - p.y) * (1 - Math.exp(-14 * delta));
  return WAITING;
}
const struck = new WeakSet<object>();
/** The first time it meets the ground is the one that is heard. */
function bounced(o: Pickup): Step {
  if (struck.has(o)) return WAITING;
  struck.add(o);
  return LANDED;
}

/** One step of a coin: thrown, fallen, and in from as far as a wisp. */
export const stepCoin = (o: Pickup, delta: number, ctx: StepCtx): Step => stepThing(o, delta, ctx, WISP_REACH);
/** One step of a drop. */
export const stepLootDrop = (o: Pickup, delta: number, ctx: StepCtx): Step => stepThing(o, delta, ctx, DROP_REACH);
