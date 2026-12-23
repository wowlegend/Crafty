// hurl.ts — S2-B2-M3: the PURE hurl/slam core (twin of enemyProjectiles.js — no React/Three/
// Rapier/store, node-testable, gate-clean). Mobs are COLLIDER-LESS, so impact is proximity math
// over the caller's mob snapshot, never physics contacts. The hit event carries pos + normalized
// flight dir — the seam M4's base-as-anvil wall ray consumes. The ground ends a flight too, by the caller's `solid`.
import type { DamageKind } from '../GameMethods.ts';
import type { EntityId, Mob } from '../ecs/entity.ts';
import type { Point } from '../types/place.ts';
import type { HurlRequest, SlamRequest } from './hurlChannel.ts';
import { canPlayerDamage } from '../combat/targeting.ts';
import { MAX_FRAME_STEP_SEC } from './frameStep.ts';
import { bossTargets, type BossCombat } from './bossCombat.ts';

export const HURL_SPEED = 22;        // m/s along camera-forward (M2 stand-in ballpark)
const HURL_LIFT = 2;          // small initial vy lift -> readable arc (module-internal)
const HURL_GRAVITY = 9;       // mild pull-down (full 30 reads like a brick) (module-internal)
export const HURL_TTL_SEC = 1.5;     // max flight
export const HURL_HIT_RADIUS = 1.4;  // 0.85 cube + mob body
export const HURL_DAMAGE = 30;       // base; element type re-skins via damageMob's spark switch
export const HURL_KNOCK = 12;        // entity.knockback magnitude (leap precedent = 15)
export const SLAM_RADIUS = 3;        // AoE around the phantom's orbit point
export const SLAM_DAMAGE_MULT = 1.3;

/** A thrown block in the air. */
export interface Hurl { position: Point; velocity: Point; age: number }
/** What it may hit: a mob is a point, the dragon (game/bossCombat.ts) a body. */
type Hittable = { readonly id: EntityId; readonly position: Point; readonly bodyRadius?: number; readonly health?: number; readonly dyingUntil?: number; readonly isNPC?: boolean };
/** Where it struck, and the way it was going. */
export interface HurlHit { id: EntityId; pos: Point; dir: Point }
export interface HurlStep { done: boolean; hit: HurlHit | null }

export function makeHurl(origin: Point, dir: Point): Hurl {
  return {
    position: { x: origin.x, y: origin.y, z: origin.z },
    velocity: { x: dir.x * HURL_SPEED, y: dir.y * HURL_SPEED + HURL_LIFT, z: dir.z * HURL_SPEED },
    age: 0,
  };
}

/** A block thrown with the player's nose at a doorpost clears it: the ground is not asked before this far out, metres. */
const HURL_CLEAR_M = 0.5;
/** Whether the land or a building fills a point. */
type Solid = ((p: Point) => boolean) | null;

/** Advance one frame: something it can hurt, then `solid(pos)`, ends the flight. Mutates h in place (GLI). */
export function stepHurl(h: Hurl, dt: number, mobs: readonly Hittable[], solid: Solid = null): HurlStep {
  h.velocity.y -= HURL_GRAVITY * dt;
  h.position.x += h.velocity.x * dt;
  h.position.y += h.velocity.y * dt;
  h.position.z += h.velocity.z * dt;
  h.age += dt;

  // A mob is a point; a body with a bodyRadius (the dragon, game/bossCombat.js) is hit at its surface, not its centre.
  let nearest: Hittable | null = null;
  let nearestD = HURL_HIT_RADIUS;
  for (const m of mobs) {
    if (!canPlayerDamage(m)) continue; // a corpse or a neighbour is flown past
    const dx = m.position.x - h.position.x;
    const dy = m.position.y - h.position.y;
    const dz = m.position.z - h.position.z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz) - (m.bodyRadius || 0);
    if (d < nearestD) { nearestD = d; nearest = m; }
  }
  if (nearest) {
    const vmag = Math.hypot(h.velocity.x, h.velocity.y, h.velocity.z) || 1;
    return {
      done: true,
      hit: {
        id: nearest.id,
        pos: { x: h.position.x, y: h.position.y, z: h.position.z },
        dir: { x: h.velocity.x / vmag, y: h.velocity.y / vmag, z: h.velocity.z / vmag },
      },
    };
  }
  return { done: h.age >= HURL_TTL_SEC || (!!solid && h.age * HURL_SPEED > HURL_CLEAR_M && solid(h.position)), hit: null };
}

const HURL_MAX_STEP_SEC = 0.025;  // 0.55 m a substep at HURL_SPEED: past no mob, and past no wall one block thick
const HURL_FRAME_CAP_SEC = MAX_FRAME_STEP_SEC; // the world's one frame step (game/frameStep.js)

/**
 * Frame-spike-safe stepping: integrates in substeps of ≤ HURL_MAX_STEP_SEC so a long frame
 * (chunk re-mesh hitch, headless stall — observed dt=0.50s tunneled 11m through a 1.4m radius)
 * can never skip past a mob. The frame's dt is capped at HURL_FRAME_CAP_SEC (the flight slows
 * under a multi-second stall instead of teleporting). Returns the first terminal result.
 */
export function stepHurlChunked(h: Hurl, dt: number, mobs: readonly Hittable[], solid: Solid = null): HurlStep {
  let remaining = Math.min(dt, HURL_FRAME_CAP_SEC);
  let r: HurlStep = { done: false, hit: null };
  while (remaining > 1e-9 && !r.done) {
    const step = Math.min(remaining, HURL_MAX_STEP_SEC);
    r = stepHurl(h, step, mobs, solid);
    remaining -= step;
  }
  return r;
}

export const ANVIL_RANGE = 3; // wall within this along the hurl line past the impact
export const ANVIL_MULT = 3;  // total damage multiplier (spec §3e — "rewards day-building directly")

/** Base-as-anvil: castRay(origin, dir, maxToi) -> {toi}|null (the caller binds the real Rapier
 *  ray, range-capped at ANVIL_RANGE). Pure decision; the gold label + wall flash are M7 look. */
export function resolveAnvil(castRay: (origin: Point, dir: Point, maxToi: number) => { toi: number } | null, hit: Pick<HurlHit, 'pos' | 'dir'>): number {
  const r = castRay(hit.pos, hit.dir, ANVIL_RANGE);
  return r && r.toi <= ANVIL_RANGE ? ANVIL_MULT : 1;
}

/** SLAM: radial horizontal knock events for mobs within radius of the orbit point. */
export function resolveSlam(center: Point, mobs: readonly Hittable[], radius = SLAM_RADIUS): { id: EntityId; dir: Point }[] {
  const events: { id: EntityId; dir: Point }[] = [];
  for (const m of mobs) {
    if (!canPlayerDamage(m)) continue;
    const dx = m.position.x - center.x;
    const dy = m.position.y - center.y;
    const dz = m.position.z - center.z;
    if (Math.sqrt(dx * dx + dy * dy + dz * dz) > radius + (m.bodyRadius || 0)) continue;
    const hmag = Math.hypot(dx, dz);
    // directly-under fallback: push +x (deterministic, finite)
    const dir = hmag > 1e-6 ? { x: dx / hmag, y: 0, z: dz / hmag } : { x: 1, y: 0, z: 0 };
    events.push({ id: m.id, dir });
  }
  return events;
}

/**
 * A slam's whole effect on what it hits: every mob in `mobs`, and the dragon while it fights (bossCombat bossTargets:
 * the slam reaches it in the air too), takes the slam's damage through `damageMob(id, amount, element)`, and a mob
 * entity is knocked out from the centre. The dragon's record takes no knockback, since it is not an entity in `mobs`.
 */
export function applySlam(slam: Pick<SlamRequest, 'center'>, mobs: readonly Mob[], { radius = SLAM_RADIUS, element, damageMob, rec }: {
  radius?: number; element?: DamageKind; damageMob?: (id: EntityId, damage: number, element?: DamageKind) => unknown; rec?: BossCombat;
} = {}) {
  const hits = resolveSlam(slam.center, bossTargets(mobs, rec), radius);
  for (const ev of hits) {
    // What slides off a guardian's crust moves it no more than it hurts it.
    if (damageMob?.(ev.id, Math.round(HURL_DAMAGE * SLAM_DAMAGE_MULT), element) === null) continue;
    const entity = mobs.find((e) => e.id === ev.id);
    if (entity) entity.knockback = [ev.dir.x * HURL_KNOCK, 2, ev.dir.z * HURL_KNOCK];
  }
  return hits;
}

export interface Flight { h: Hurl; color: string }
/**
 * Turn a hurl request into a live flight, unconditionally. The channel nulls its slot on read and the producer has
 * already spent the grab's ember and let go of the block, so a request the consumer declined would be a paid throw
 * that never flew. It takes no current-flight argument, so declining is not a decision the consumer can make.
 */
export function adoptHurlRequest(req: HurlRequest | null): Flight | null {
  if (!req || !req.origin || !req.dir) return null;
  return { h: makeHurl(req.origin, req.dir), color: req.color || '#A9966E' };
}

/**
 * The most blocks in the air at once: the HurlSystem's mesh pool. A grab holds at most five blocks (Twin Grasp adds one,
 * and Lodestone one a tier, three at the Forge's top tier; game/verbMods.js grabThrows) and throws them as fast as the
 * player clicks, and the next grab commits GRAB_COOLDOWN_SEC + GRAB_CHARGE_SEC after the last throw, inside one
 * HURL_TTL_SEC flight, so two grabs' blocks can be up together. hurl.test.js derives that bound from the trees and the
 * relics. A mesh is hidden while its slot is idle, so a slot costs no draw until its block flies.
 */
export const MAX_FLIGHTS = 10;

/**
 * The pool slot a new flight takes: a free one, else the one flying longest. A flight ages on the world clock and the
 * grab's cooldown and charge on R3F's, which runs through a hitstop and a pause, so pausing between grabs can fill the
 * pool; then the oldest block leaves and the paid throw still flies.
 */
export function flightSlot(slots: readonly (Flight | null)[]): number {
  let oldest = 0, age = -1;
  for (let i = 0; i < slots.length; i++) {
    const f = slots[i];
    if (!f) return i;
    if (f.h.age > age) { oldest = i; age = f.h.age; }
  }
  return oldest;
}
