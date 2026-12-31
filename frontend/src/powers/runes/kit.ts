// kit.ts: what every rune is written with: what a rune may answer, and the few things most of them do.
import * as THREE from 'three';
import type { Mob } from '../../ecs/entity.ts';
import type { Flat, Point } from '../../types/place.ts';
import type { BossCombat } from '../../game/bossCombat.ts';
import { HITSTOP } from '../../game/trauma.js';
import type { Moves } from '../../game/weapons.ts';
import { useGameStore } from '../../store/useGameStore.jsx';
import { runsTo } from '../../world/onTheGround.ts';
import { lightUp, mayHold, mayStrike, onOpenGround, woundDragon, world } from '../deeds.ts';
import { floorAt, playerBody, type Quarry } from '../spells.ts';
import type { Cast, Element } from '../elements.ts';
import type { By, Way } from '../states.ts';

/** One coming down of the blade: the heavy, or a step of the string. */
export interface Blow { heavy: boolean; finisher: boolean; step: number; /** How the blade leans as it cuts, radians, up to the right. */ slant?: number; moves: Moves; from: Point; dir: THREE.Vector3; /** It broke something that held an element. */ burst?: boolean }

/** What a rune answers; `n` is how great it is, 1 to 3. */
export interface Deed {
  /** The blade comes down, before anyone is met. True: the rune has taken the blow for its own, which one can: `taken` says that another has. */
  down?(b: Blow, n: number, taken: boolean): boolean | void;
  /** It meets one, before the wound; `burst` says whether the break burst anything out of it. */
  meets?(e: Mob, way: Way, b: Blow, burst: boolean, n: number): void;
  /** And after it. */
  met?(e: Mob, way: Way, b: Blow, n: number): void;
  /** The swing is over. */
  done?(b: Blow, landed: boolean, n: number): void;
  /** A quick spell leaves the hand: true when the rune throws it in its own way. */
  thrown?(el: Cast, n: number): boolean;
  /** Whether it takes the great spell of `el` for its own, and what it makes of it when it is let go at `on`. */
  replaces?(el: Cast): boolean;
  /** Whether it does so with nobody in view, too. */
  alone?(el: Cast): boolean;
  sent?(el: Cast, on: Quarry | null, n: number): void;
  /** A heavy met the dragon, which holds nothing that a break could burst out of it. */
  onDragon?(n: number): void;
  /** A dodge begins, going `way`, goes on, and ends. */
  rolls?(n: number, way?: Flat): void;
  rolling?(n: number): void;
  rolled?(n: number): void;
  /** A blow was parried, or dodged at the last moment; by whom, when that is known, else `from` where it came from (an arrow, a flame). */
  parried?(by: Mob | null, n: number, from?: Flat | null): void;
  /** One got through. */
  hurt?(by: Mob | BossCombat | null, amount: number, n: number): void;
  /** Something fell that the player had a hand in. It still holds what it held. */
  killed?(e: Mob, n: number): void;
  step?(dt: number, n: number): void;
  clear?(): void;
}

export const S = () => useGameStore.getState();
/** What is of use before anybody comes is called with nobody there, but not in place of what carries the player: the ridge is a bridge and the step a leap. */
export const early = (el: Cast) => el === 'fire' || el === 'void';
export const me = () => playerBody()?.translation() ?? null;
/** The ground under a place, a little over it, or the place itself. */
export const onFloor = (p: Point): Point => ({ x: p.x, y: (floorAt(p.x, p.z, p.y + 0.6) ?? p.y) + 0.02, z: p.z });
export const shake = (k: number, stop = false) => {
  const s = S();
  s.triggerCameraShake?.(k);
  if (stop) s.triggerHitstop?.(HITSTOP.heavy * (s.juiceIntensity ?? 1));
};
export const flat = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

/** What goes along the ground goes up a block or a steep slope, and up no wall: this much at a stride, and no stride is longer than a metre. */
const CLIMB_M = 1.35;
/** The ground `m` metres from `p` the way of `dir`, or as far that way as it goes without a wall; `end` for null in place of that. */
export function ahead(p: Point, dir: Flat, m: number): Point;
export function ahead(p: Point, dir: Flat, m: number, end: true): Point | null;
export function ahead(p: Point, dir: Flat, m: number, end = false): Point | null {
  let at = onFloor({ x: p.x, y: p.y - 0.6, z: p.z });
  for (let i = 1, n = Math.ceil(m); i <= n; i++) {
    const d = (m * i) / n, to = onFloor({ x: p.x + dir.x * d, y: at.y + CLIMB_M - 0.6, z: p.z + dir.z * d });
    // Asked from inside a wall, the floor is the wall's top.
    if (to.y - at.y > CLIMB_M || !runsTo(at, to)) return end ? null : at;
    at = to;
  }
  return at;
}

/** Hurt and touch everyone within `r` of a place on the ground whom no wall hides from it, thrown outward; how many there were. */
export function wave(at: Point, r: number, worth: number, el: Element | null, o: { force?: number; toss?: number; stagger?: number; touch?: number; but?: Mob; by?: By; up?: number; arm?: boolean } = {}) {
  const by = o.by ?? 'player', blow = world.blow(by), hit = onOpenGround(at, r, o.but, o.up ?? 4, !el || o.arm ? mayStrike : mayHold);
  for (const e of hit) {
    if (worth) world.hurt(e, blow * worth, { el, by, arm: o.arm, force: o.force ?? 3, from: at, toss: o.toss, stagger: o.stagger ?? 500 });
    if (el && (o.touch ?? 1) > 0) lightUp(e, el, by, o.touch ?? 1);
  }
  if (worth && woundDragon(at, r, blow * worth, el ?? 'steel')) return hit.length + 1;
  return hit.length;
}
