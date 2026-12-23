// Pure stepper for enemy (skeleton) projectiles — extracted so the React system can be a thin
// transient wrapper. The old component called setState EVERY frame (fresh array even when empty),
// re-rendering at render rate forever + cloning velocity per projectile per frame
// (STATE-REVIEW-2026-06-10 BLOCKING #1 — Game-Loop-Isolation breach).
// Mutates position/age IN PLACE (no per-projectile allocation — addScaledVector replaced the old
// velocity.clone(); the per-call survivors[] + result object remain, negligible at these counts).
// Membership changed iff survivors.length !== list.length — the caller's only setState transition.
import type { Vector3 } from 'three';
import type { Blocked } from '../world/segmentProbe.ts';
import type { Point, Triple } from '../types/place.ts';
import { MAX_FRAME_STEP_SEC } from './frameStep.ts';

/** Whose arrow it is and how hard it hits: its archer's own blow, so a stronger archer's arrow is a stronger one. */
export interface Shot { damage: number; /** The archer's lockout key (game/mobDamage.ts): two archers are two attackers. */ key?: string }
export interface Arrow extends Shot { id: number; position: Vector3; velocity: Vector3; age: number }

export const ENEMY_PROJECTILE_SPEED_SCALE = 60; // legacy tuning: velocity is per-frame-at-60fps units
export const ENEMY_PROJECTILE_HIT_RADIUS = 1.5;
export const ENEMY_PROJECTILE_TTL_SEC = 3;

/**
 * Largest slice integrated in one go, and the ceiling on a single frame's worth.
 *
 * This is the twin of hurl.js and had the defect hurl.js was rewritten to fix. An arrow travels
 * 0.4 * 60 = 24 u/s against a 1.5 u hit radius, tested by a SINGLE post-advance point sample -- so a
 * dead-centre pass is missed entirely once dt exceeds ~0.125 s, and a 1.4 u grazing pass (chord 1.08 u)
 * needs only ~0.045 s. R3F does not clamp: @react-three/fiber 9.5.0 passes `clock.getDelta()` straight
 * through with no cap, EnemyProjectileSystem forwards it raw, and there is no project-level clamp -- and
 * hurl.js's own header records dt = 0.50 s OBSERVED in this repo at nearly identical geometry.
 *
 * The step is well under the time to cross the hit radius; the frame cap stops a tab-restore spike from
 * turning one frame into a hundred substeps.
 */
export const ENEMY_PROJECTILE_MAX_STEP_SEC = 0.02;
export const ENEMY_PROJECTILE_FRAME_CAP_SEC = MAX_FRAME_STEP_SEC; // the world's one frame step (game/frameStep.js)

const _from = { x: 0, y: 0, z: 0 };

/** How far above a mob's position (its feet plus half a metre, systems/AIWorkerSystem.jsx) an archer draws: its chest. */
export const ARCHER_DRAW_HEIGHT = 0.8;

/** How far back along its flight a landed arrow's source point sits: far enough that the hit reads from the arrow's
 * side even when it lands at the player's centre. */
export const ARROW_SOURCE_BACK_M = 4;

/**
 * Where an archer at `pos` ([x, y, z], a mob's position) looses at `target` ([x, y, z]): { origin, dir }, the arrow a
 * metre out from its chest along the unit `dir`, or null when `blocked(a, b)` finds solid ground between its chest and
 * the target, so an archer holds its arrow at a player behind a wall rather than loosing into it.
 */
export function arrowLaunch(pos: Triple, target: Triple, blocked: Blocked | null = null): { origin: Point; dir: Point } | null {
  const from = { x: pos[0], y: pos[1] + ARCHER_DRAW_HEIGHT, z: pos[2] };
  const to = { x: target[0], y: target[1], z: target[2] };
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
  const len = Math.hypot(dx, dy, dz);
  if (!(len > 1e-6)) return null;
  if (blocked && blocked(from, to)) return null;
  const dir = { x: dx / len, y: dy / len, z: dz / len };
  return { origin: { x: from.x + dir.x, y: from.y + dir.y, z: from.z + dir.z }, dir };
}

/**
 * Advance every arrow by `dt` world seconds. `blocked(a, b)`, when given, says whether solid terrain lies on the segment
 * from a to b ({x, y, z} each): an arrow whose slice meets it is spent where it struck, and one inside the hit radius
 * lands only with nothing solid between it and the player, so a wall or a shelter stops arrows. `landed` holds each
 * arrow that landed and the point it came from, a few metres back along its flight, so the hit can be shown from its side.
 */
export function stepEnemyProjectiles<A extends Pick<Arrow, 'position' | 'velocity' | 'age'>>(list: readonly A[], dt: number, playerPos: Vector3, blocked: Blocked | null = null) {
  const survivors: A[] = [];
  const landed: { arrow: A; from: Triple }[] = [];
  // SUBSTEPPED. Each projectile is advanced in slices small enough that it cannot pass through the
  // player between two samples. Hits are counted at most ONCE per projectile -- a substepped loop that
  // counted per slice would turn one arrow into several hits on a long frame, which is the opposite
  // error and just as invisible.
  const total = Math.min(Number.isFinite(dt) && dt > 0 ? dt : 0, ENEMY_PROJECTILE_FRAME_CAP_SEC);
  for (const p of list) {
    let remaining = total;
    let hit = false;
    let spent = false;
    while (remaining > 1e-9 && !hit && !spent) {
      const step = Math.min(remaining, ENEMY_PROJECTILE_MAX_STEP_SEC);
      if (blocked) { _from.x = p.position.x; _from.y = p.position.y; _from.z = p.position.z; }
      p.position.addScaledVector(p.velocity, step * ENEMY_PROJECTILE_SPEED_SCALE);
      p.age += step;
      if (blocked && blocked(_from, p.position)) spent = true;
      else if (p.position.distanceTo(playerPos) < ENEMY_PROJECTILE_HIT_RADIUS && !(blocked && blocked(p.position, playerPos))) hit = true;
      remaining -= step;
    }
    if (hit) {
      const v = Math.hypot(p.velocity.x, p.velocity.y, p.velocity.z) || 1;
      const k = ARROW_SOURCE_BACK_M / v;
      landed.push({ arrow: p, from: [p.position.x - p.velocity.x * k, p.position.y - p.velocity.y * k, p.position.z - p.velocity.z * k] });
      continue;
    }
    if (spent) continue;
    if (p.age < ENEMY_PROJECTILE_TTL_SEC) survivors.push(p);
  }
  return { survivors, landed };
}
