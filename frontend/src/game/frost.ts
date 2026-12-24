// frost.ts — a mob frozen solid, and the blow that breaks it (Everfrost, game/weapons.js FROST).
//
// Frozen is one stamp on the mob, `frozenUntil` on the world clock (a hitstop and a pause hold it), beside the stagger it
// rides on: a staggered mob neither walks nor strikes (workers/ai.worker.ts), so the brain needs no word for ice. The
// next direct hit shatters it: a common monster dies of it, a ranked one loses a share of its health. Pure.
import type { Mob } from '../ecs/entity.ts';
import { isHostile } from '../combat/tiers.ts';

/** The share of a ranked monster's health a shatter takes, on top of the blow. */
const RANKED_SHARE: Record<string, number> = { ember: 0.4, captain: 0.3, blood: 0.4, bloodlord: 0.25 };
/** And of a mission's guardian or a body with a boss's health, which carry no rank: one blow used to end their fight. */
const GUARDIAN_SHARE = 0.12;
const GUARDIAN_HEALTH = 600;
/** How far the shards of a shattered monster fly, and the share of its health they deal to one that is not frozen. */
export const SHARD_RADIUS = 4.2;
export const SHARD_SHARE = 0.25;
/** A frozen neighbour a shard reaches breaks this long after, so a crowd goes one after another. */
export const SHARD_DELAY_MS = 110;

export const isFrozen = (e: Pick<Mob, 'frozenUntil'> | null | undefined, now: number) => !!e && (e.frozenUntil ?? 0) > now;

/** Freeze `e` for `ms` from world time `now`; a longer hold it is already under stays. False for what does not freeze. */
export function freezeMob(e: Mob, now: number, ms: number): boolean {
  if (!isHostile(e) || e.crusted) return false;
  if (e.great) { e.spellSlowMult = 0.45; e.spellSlowUntil = now + ms; return false; }
  e.frozenUntil = Math.max(e.frozenUntil || 0, now + ms);
  e.staggerUntil = Math.max(e.staggerUntil || 0, e.frozenUntil);
  e.windupUntil = 0;
  e.knockback = null;
  return true;
}

/** The share of its health that breaking the ice on `e` takes, whoever froze it. What else a mission places is a monster like any other (powers/elements.ts). */
export const iceShareOf = (e: Mob): number => (e.missionBoss || e.keeper || e.warden ? GUARDIAN_SHARE : e.elite ? RANKED_SHARE[e.elite] ?? 0.4 : (e.maxHealth || 0) >= GUARDIAN_HEALTH ? GUARDIAN_SHARE : e.iceShare ?? 1);

/** The blow of `damage` that breaks frozen `e`, which is no longer frozen after it. */
export function shatter(e: Mob, damage: number): number {
  e.frozenUntil = 0;
  e.staggerUntil = 0;
  const share = iceShareOf(e);
  e.iceShare = undefined;
  return Math.max(damage, Math.round((e.maxHealth || e.health) * share + (share < 1 ? damage : 0)));
}
