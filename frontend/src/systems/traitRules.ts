// traitRules.ts: what a trait or a mark (game/traits.ts) does to a fight, with nothing seen or heard of it. A page shows it as it happens
// (systems/traitFight.ts); a server that leads a world has nobody to show it to (open/wild.ts), and runs the same rules.
import type { Mob } from '../ecs/entity.ts';
import { mobsQuery } from '../ecs/world.ts';
import type { DamageKind, DamageSource, Judged } from '../GameMethods.ts';
import { isPlayersBlow } from '../combat/damageSource.ts';
import { castHazard, type HazardSpec } from '../game/mobHazards.ts';
import { GREAT_BLOWS, TRAIT } from '../game/traits.ts';
import { worldNow } from '../game/worldClock.ts';
import { players } from '../net/players.ts';
import { leadsWorld } from '../net/role.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { Point } from '../types/place.ts';

/** Whether a blow of `damage` is a great one for somebody whose light blow takes `light`. It was rounded on its way here. */
export const isGreat = (damage: number, light: number) => damage + 0.5 >= light * GREAT_BLOWS;

/** Its shield is gone for good, and it stands there without it. */
export function breakShield(e: Mob, now: number) {
  e.trait = null;
  e.staggerUntil = Math.max(e.staggerUntil ?? 0, now + TRAIT.staggerMs);
  e.windupUntil = 0;
}
/** Whether a blow that was struck and judged on another page breaks the shield of `e` here. */
export const breaksHere = (e: Mob, damage: number, type: DamageKind, light: number, how: Judged) => e.trait === 'ward' && (how.great ?? (isGreat(damage, light) && type === 'physical'));

const struckBy = new WeakMap<Mob, number>();
/** One of a storm's was struck: now and then the sky answers, where the one who struck it stands. That spot, or null. `cast` puts it on the ground:
 *  nothing steps a page's own list of hazards on a server, and it would be full after a dozen. */
export function stormAnswers(e: Mob, source: DamageSource, cast: (spec: HazardSpec) => unknown = castHazard): Point | null {
  if (e.affix !== 'storm' || e.remote || !isPlayersBlow(source) && source !== 'friend') return null;
  const now = worldNow();
  if (now - (struckBy.get(e) ?? -Infinity) < TRAIT.stormMs) return null;
  struckBy.set(e, now);
  let near: Point | null = null, least = 12;
  for (const p of players()) { if (source === 'friend' && e.hitBy !== undefined && p.id !== e.hitBy) continue; const d = Math.hypot(p.x - e.position.x, p.z - e.position.z); if (p.alive && d < least) { least = d; near = p; } }
  if (!near) return null;
  const spot = { x: near.x, y: near.y - 1.6, z: near.z };
  cast({ kind: 'slam', ...spot, r: TRAIT.stormM, warnMs: TRAIT.stormWarnMs, damage: Math.round(e.damage * 1.3), owner: e.id });
  return spot;
}

/** One that splits has fallen, whoever ran it: two small ones stand up out of it, by the leader's hand. Their ids. */
export function halvesOf(e: Mob): number[] {
  if (e.affix !== 'split' || !leadsWorld()) return [];
  const two: number[] = [], { half } = TRAIT, full = Math.max(1, Math.round((e.maxHealth || 60) * half.hp));
  for (const side of [-1, 1]) {
    const x = e.position.x + Math.cos(e.rotation) * side * 0.9, z = e.position.z - Math.sin(e.rotation) * side * 0.9;
    const id = useGameStore.getState().spawnMob?.(x, z, e.type, e.missionFloor ?? null, { source: 'mission', group: 'split', tag: {
      health: full, maxHealth: full, damage: Math.max(1, Math.round(e.damage * 0.6)), missionSize: half.size, isAggro: true, readyAt: worldNow() + 600, halfOf: true,
      ...(e.siegeRole ? { siegeRole: 'wave', hunts: true } : null), ...(e.holdKey ? { holdKey: e.holdKey } : null), ...(e.mission ? { mission: e.mission, missionFloor: e.missionFloor } : null),
    } });
    if (id != null) two.push(id);
  }
  return two;
}

/** Whether `o` may be mended by one that stands at `by`. */
export const mendable = (o: Mob, by: Mob) => o !== by && !o.passive && !o.isAlly && !o.great && o.health > 0 && !o.dyingUntil && o.trait !== 'mend' && Math.hypot(o.position.x - by.position.x, o.position.z - by.position.z) < TRAIT.mendM;
/** The menders that are run here mend whoever near them is the worst off; `each` is told of one and whom it mended. */
export function mendAll(now: number, each?: (by: Mob, whom: Mob) => void) {
  for (const e of mobsQuery.entities) {
    if (e.trait !== 'mend' || e.remote || !e.isAggro || !(e.health > 0) || e.dyingUntil || (e.staggerUntil ?? 0) > now || now < (e.mendsAt ?? 0)) continue;
    let worst: Mob | null = null, share = 0.92;
    for (const o of mobsQuery.entities) {
      const has = o.health / (o.maxHealth || 1);
      if (has < share && mendable(o, e)) { share = has; worst = o; }
    }
    if (!worst) continue;
    e.mendsAt = now + TRAIT.mendMs;
    worst.health = Math.min(worst.maxHealth, worst.health + Math.round(worst.maxHealth * TRAIT.mends));
    each?.(e, worst);
  }
}
