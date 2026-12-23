// Pure rules of the arrows archers loose (systems/EnemyProjectileSystem.tsx draws them): where one leaves the bow, its
// flight, what stops it and whom it hits. An arrow's position is its point's, moved in place; nothing is allocated for a
// frame in which none lands.
import type { Vector3 } from 'three';
import { mobLockoutKey } from './mobDamage.ts';
import type { Point, Triple } from '../types/place.ts';
import { MAX_FRAME_STEP_SEC } from './frameStep.js';
import type { Blocked } from './mobHazards.ts';

/** What an archer's arrow is: its damage, the archer, whose lockout it hurts under, and its speed, metres a second. */
export interface ArrowShot {
  damage?: number;
  owner?: number | null;
  speed?: number;
}
export interface Arrow {
  id: number;
  damage: number;
  /** The lockout its hit goes to the store under. */
  key: string;
  age: number;
  /** Seconds it still stands in what it struck; 0 in flight. */
  stuck: number;
  whistled: boolean;
  /** Its point. */
  position: Vector3;
  velocity: Vector3;
}
/** One that met the player, and the point it is shown to come from. */
export interface Landed { arrow: Arrow; from: Triple }

const SPEED_SCALE = 60; // a velocity is what an arrow covers in a sixtieth of a second
/** m/s, three metres a second more than a player runs: from twelve metres off there is time to see it and step aside. */
export const ARROW_SPEED = 17;
export const ARROW_DAMAGE = 15;
/** An arrow this near the line from the player's feet to the top of their head has met them. */
export const ARROW_HIT_RADIUS = 0.75;
/** That line, from the eye the arrow is aimed at: down to the shins, up to the crown. */
const BODY_DOWN = 1.35;
const BODY_UP = 0.1;
export const ENEMY_PROJECTILE_TTL_SEC = 3;
/** How long an arrow stands in the wall or the ground it struck. */
export const ARROW_STUCK_SEC = 2.5;
/** An arrow that comes this near whistles, once. */
export const WHISTLE_M = 5;

/**
 * The longest slice integrated in one go: well under the time an arrow takes to cross the hit radius, so none steps through
 * the player between two samples however long the frame. The frame's own cap keeps a spike from becoming a hundred slices.
 */
export const ENEMY_PROJECTILE_MAX_STEP_SEC = 0.02;
export const ENEMY_PROJECTILE_FRAME_CAP_SEC = MAX_FRAME_STEP_SEC; // the world's one frame step (game/frameStep.js)

const _from = { x: 0, y: 0, z: 0 };
const _mid = { x: 0, y: 0, z: 0 };
const _body = { x: 0, y: 0, z: 0 };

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
export function arrowLaunch(pos: Triple | number[], target: Triple | number[], blocked: Blocked | null = null): { origin: Point; dir: Point } | null {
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
 * An arrow in the air, from arrowLaunch's `shot`. It hurts for its own damage and under its own archer's lockout key: with
 * one key for all of them, two arrows that landed together hurt as one.
 */
export function makeArrow(id: number, shot: { origin: Point; dir: Point }, Vec: typeof Vector3, { damage = ARROW_DAMAGE, owner = null, speed = ARROW_SPEED }: ArrowShot = {}): Arrow {
  return {
    id, damage, key: owner != null ? mobLockoutKey({ id: owner }) : `arrow:${id}`, age: 0, stuck: 0, whistled: false,
    position: new Vec(shot.origin.x, shot.origin.y, shot.origin.z),
    velocity: new Vec(shot.dir.x, shot.dir.y, shot.dir.z).multiplyScalar(speed / SPEED_SCALE),
  };
}

/** The point of the player's body nearest `p`, given their eye. */
function nearestOfBody(p: Point, eye: Point) {
  _body.x = eye.x;
  _body.y = Math.min(eye.y + BODY_UP, Math.max(eye.y - BODY_DOWN, p.y));
  _body.z = eye.z;
  return _body;
}

/** A root, not Math.hypot: that boxes its arguments, and this runs for every slice of every arrow. */
const gap = (a: Point, b: Point) => { const x = a.x - b.x, y = a.y - b.y, z = a.z - b.z; return Math.sqrt(x * x + y * y + z * z); };

/** Put `p`, whose last slice from _from met something solid, with its point just inside it. */
function lodge(p: Arrow, blocked: Blocked) {
  let lo = 0, hi = 1;
  const { x, y, z } = p.position;
  for (let i = 0; i < 4; i++) {
    const m = (lo + hi) / 2;
    _mid.x = _from.x + (x - _from.x) * m; _mid.y = _from.y + (y - _from.y) * m; _mid.z = _from.z + (z - _from.z) * m;
    if (blocked(_from, _mid)) hi = m; else lo = m;
  }
  p.position.x = _from.x + (x - _from.x) * hi; p.position.y = _from.y + (y - _from.y) * hi; p.position.z = _from.z + (z - _from.z) * hi;
  p.stuck = ARROW_STUCK_SEC;
}

const NONE: readonly Landed[] = Object.freeze([]);

/**
 * Advance every arrow by `dt` world seconds, dropping from `list` the ones that are done. `eye` is the player's.
 * `blocked(a, b)`, when given, says whether solid terrain lies on the segment from a to b ({x, y, z} each): an arrow whose
 * slice meets it sticks there for a while and can hurt nobody, and one inside the hit radius lands only with nothing solid
 * between it and the player. `heard(p, 'whistle' | 'stuck')` is told of the two sounds an arrow makes. Returns the arrows
 * that landed, each with the point it came from, a few metres back along its flight, so the hit is shown from its side.
 */
export function stepEnemyProjectiles(list: Arrow[], dt: number, eye: Point, blocked: Blocked | null = null, heard: ((p: Arrow, what: 'whistle' | 'stuck') => void) | null = null): readonly Landed[] {
  let landed: Landed[] | null = null;
  const total = Math.min(Number.isFinite(dt) && dt > 0 ? dt : 0, ENEMY_PROJECTILE_FRAME_CAP_SEC);
  let kept = 0;
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    if (p.stuck > 0) {
      p.stuck -= total;
      if (p.stuck > 0) list[kept++] = p;
      continue;
    }
    let remaining = total;
    let hit = false;
    while (remaining > 1e-9 && !hit && !(p.stuck > 0)) {
      const step = Math.min(remaining, ENEMY_PROJECTILE_MAX_STEP_SEC);
      if (blocked) { _from.x = p.position.x; _from.y = p.position.y; _from.z = p.position.z; }
      p.position.addScaledVector(p.velocity, step * SPEED_SCALE);
      p.age += step;
      if (blocked && blocked(_from, p.position)) { lodge(p, blocked); heard?.(p, 'stuck'); } else {
        const near = gap(p.position, nearestOfBody(p.position, eye));
        if (near < ARROW_HIT_RADIUS && !(blocked && blocked(p.position, _body))) hit = true;
        else if (near < WHISTLE_M && !p.whistled) { p.whistled = true; heard?.(p, 'whistle'); }
      }
      remaining -= step;
    }
    if (hit) {
      const v = Math.hypot(p.velocity.x, p.velocity.y, p.velocity.z) || 1;
      const k = ARROW_SOURCE_BACK_M / v;
      (landed ??= []).push({ arrow: p, from: [p.position.x - p.velocity.x * k, p.position.y - p.velocity.y * k, p.position.z - p.velocity.z * k] });
      continue;
    }
    if (p.stuck > 0 || p.age < ENEMY_PROJECTILE_TTL_SEC) list[kept++] = p;
  }
  list.length = kept;
  return landed ?? NONE;
}
