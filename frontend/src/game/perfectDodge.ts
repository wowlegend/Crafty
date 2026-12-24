// perfectDodge.ts — the PERFECT DODGE: the parry role, on the dodge verb players already have.
// Spec: docs/superpowers/specs/2026-09-23-crafty-perfect-dodge-design.md (EXTERNAL-BASELINE: "parry absent").
//
// A dodge pressed in the last PERFECT_WINDOW_MS of a nearby mob's windup is perfect: that mob's strike never lands,
// it is STAGGERED for STAGGER_MS of world time, and it takes RIPOSTE_MULT damage meanwhile. The 380 ms windup
// (game/attackTelegraph.js) was already the tell; this is what reading it well earns.
//
// Pure: the dodge start (player/dodge.ts) calls perfectDodgeTargets, the worker and the strike filter read
// isStaggered, CombatSystem.damageMob applies riposteDamage. All times are the WORLD clock (game/worldClock.js),
// the one the worker stamps windupUntil in — so a hitstop holds the window and the stagger alike.
import { answered } from './greatOnes.ts';
import type { Mob } from '../ecs/entity.ts';
import type { Point } from '../types/place.ts';
import { hops, kindOf } from './mobMoves.ts';
import { huntsMe } from './mobPrey.ts';
import { kindFor } from './traits.ts';
import { LEAP_RANGE } from './mobSenses.ts';
import { HITSTOP } from './trauma.js';
import { isDefeated } from '../combat/targeting.ts';
import { heldByIce } from './freeze.ts';

/** The late part of the windup a dodge must land in: generous, for web input latency. */
export const PERFECT_WINDOW_MS = 220;
/**
 * Reach of the check, across and up. Every such windup starts only when its attack can reach,
 * so this is a sanity bound, and it must cover the LONGEST wound-up attack: the spider's leap (review #7, R8.6 —
 * it was 3.4, the widest melee swing, and a leap from 3.4-6 m could never be perfectly dodged).
 */
export const PERFECT_RANGE = LEAP_RANGE + 0.4;
/** How long a perfectly dodged mob stays staggered, world ms. */
export const STAGGER_MS = 1400;
/** Damage multiplier on a staggered mob — the riposte. */
export const RIPOSTE_MULT = 1.5;
/** The world freeze a perfect dodge lands with: the heavy tier, so the deflection has the weight of a hit. */
export const PERFECT_HITSTOP_MS = HITSTOP.heavy;

/** What a dodge can answer: a mob, or the dragon's record (game/bossCombat.ts). */
type Foe = Pick<Mob, 'passive' | 'health' | 'windupUntil' | 'staggerUntil'> & Partial<Pick<Mob, 'trait' | 'great' | 'balance' | 'balanceAt' | 'downUntil' | 'firmUntil' | 'type' | 'rushing' | 'act' | 'actPhase' | 'actHit' | 'actX' | 'actZ' | 'prey'>> & { position: Point; bodyRadius?: number };
/** How long until a monster already flying at the player gets to them, ms; none where it is not, or has gone by. */
function arrives(m: Foe, player: Point) {
  if (!m.rushing || m.actPhase !== 'go' || m.actHit || !m.act) return NaN;
  const move = kindFor(m.type ?? '', m.trait).moves[m.act];
  if (move?.how !== 'dash') return NaN;
  const x = player.x - m.position.x, z = player.z - m.position.z;
  if (x * (m.actX! - m.position.x) + z * (m.actZ! - m.position.z) <= 0) return NaN;
  return Math.max(1, ((Math.hypot(x, z) - (move.reach ?? 1)) / (move.speed ?? 12)) * 1000);
}

/** Whether what it tells of could meet the player at this browser: not a hop, and of the blows meant for somebody else only the
 *  one that shakes the ground round it. */
export const comesHere = (m: { type?: string; act?: string; prey?: number }) => !hops(m) && (huntsMe(m) || kindOf(m.type ?? '').moves[m.act ?? '']?.how === 'slam');

/** The mobs a dodge pressed at `now` perfectly answers: their strike is due within the window, and they can reach. */
export function perfectDodgeTargets<T extends Foe>(mobs: Iterable<T> | null | undefined, player: Point, now: number): T[] {
  const out: T[] = [];
  for (const m of mobs || []) {
    if (!m || m.passive || !(m.health > 0) || isStaggered(m, now) || !comesHere(m)) continue;
    const due = m.windupUntil ? m.windupUntil - now : arrives(m, player);
    if (!(due > 0 && due <= PERFECT_WINDOW_MS)) continue;
    const dx = m.position.x - player.x, dz = m.position.z - player.z;
    if (Math.hypot(dx, dz) > PERFECT_RANGE + (m.bodyRadius ?? 0)) continue; // a big body is met at its edge
    if (Math.abs(m.position.y - player.y) > PERFECT_RANGE) continue;
    out.push(m);
  }
  return out;
}

/**
 * The dodge start's step (player/dodge.ts): stagger every mob this press perfectly answers and cancel the strike it
 * was winding up. Mutates their staggerUntil and windupUntil; returns them — empty is an ordinary dodge.
 */
export function applyPerfectDodge<T extends Foe>(mobs: Iterable<T> | null | undefined, player: Point, now: number): T[] {
  const targets = perfectDodgeTargets(mobs, player, now);
  for (const m of targets) {
    if (m.great) { answered(m, 'dodge', now); m.windupUntil = 0; continue; }
    m.staggerUntil = now + STAGGER_MS;
    m.windupUntil = 0;
  }
  return targets;
}

/**
 * A staggered mob's pose at world time `now` (MobModel): knocked back, sagging, swaying side to side — so the
 * opening READS from across a fight. On the world clock, so a hitstop holds the sway too.
 */
export function staggerPose(now: number) {
  const sway = Math.sin(now * 0.012); // ~0.5 s a swing
  return { scaleXZ: 1.04, scaleY: 0.9, pitch: -0.28, roll: 0.25 * sway };
}

/** Is `e` staggered at world time `now`? A great one only by what may hold it (game/greatOnes.ts). */
export function isStaggered(e: Pick<Mob, 'staggerUntil' | 'great' | 'downUntil'> | null | undefined, now: number) {
  return !!e && ((e.great ? e.downUntil : e.staggerUntil) ?? 0) > now;
}

/** Damage dealt to `e` at `now`: the riposte multiplier while it is staggered — a whole number, as every hit is (R8.2). */
export function riposteDamage(damage: number, e: Pick<Mob, 'staggerUntil' | 'great' | 'downUntil'> | null | undefined, now: number) {
  return isStaggered(e, now) ? Math.round(damage * RIPOSTE_MULT) : damage;
}

/** Whether `e` can do nothing at world time `now`: it reels, an iceball froze it solid, or its body is not here yet. */
export const isHeld = (e: Mob, now: number) => isStaggered(e, now) || heldByIce(e, now) || !!e.unmade;

/**
 * Keep a held mob's windup cancelled (AIWorkerSystem, after each reply). A reply computed from a payload sent
 * BEFORE the dodge carries the windup the dodge cancelled, and copying it back relit the charge glow and made the
 * mob a perfect-dodge target again (review #7, R8.1). The stagger is main-thread state, so the main thread holds it.
 */
export function holdStagger(e: Mob, now: number) {
  if (isHeld(e, now)) e.windupUntil = 0;
}

/**
 * The strikes from a worker reply that may still land. The reply was computed from a payload sent BEFORE the
 * player's dodge, so a mob the dodge just staggered can arrive with a strike already in it — drop that one. So can a
 * mob killed or dissolving since (a lethal click or key handled between the tick's post and its reply), and one that is
 * no mob any more (bound as an ally, or removed): `entityById` finds only mobs, and those strikes are dropped too.
 */
export function strikesToApply<A extends { id: number }>(attacks: readonly A[] | null | undefined, entityById: (id: number) => Mob | null | undefined, now: number): A[] {
  return (attacks || []).filter((a) => {
    const e = entityById(a.id);
    return !!e && !isDefeated(e) && !isHeld(e, now);
  });
}
