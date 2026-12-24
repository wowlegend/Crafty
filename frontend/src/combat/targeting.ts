// targeting.ts: whom the player's blows, spells and powers may touch. The hub's people (`isNPC`) are never hurt by anything: with them the shop, the Forge and
// the healer would be gone for good. Livestock and wild Settlers (`passive`) are hurt by what is aimed at them, and nothing picks them by itself. Everything
// else is fair game. Whose a body is, is tiers.ts.
import type { Mob } from '../ecs/entity.ts';
import type { Point } from '../types/place.ts';
import { bodySizeOf } from '../game/mobSlide.ts';
import type { FloorAt } from '../game/mobFloor.ts';
import { blowLands, feetOf, feetUnderSwing, lineOpen } from './blowPath.ts';
import { isPointInCone } from './cone.ts';
import { isDefeated, isHostile, isProtected } from './tiers.ts';

export { isDefeated, isHostile, isProtected };

/** Whether an attack of the player's may land on it at all. Never on one that is dying: the nearest body would be that one, and it would eat the spell. */
export function canPlayerDamage(e: Partial<Pick<Mob, 'isNPC' | 'health' | 'dyingUntil'>> | null | undefined) {
  return !!(e && !isProtected(e) && !isDefeated(e));
}

const girth = (e: Mob) => { const [w, , d] = bodySizeOf(e); return Math.max(0, (w + d) / 4 - 0.35); };

/** Everything the player's swing may legitimately connect with, inside the cone, with no wall of the ground `floorAt`
 *  reads (the store's getMobFloor) between their chest at `playerPos` and it. */
export function damageableInCone(entities: readonly Mob[] | null | undefined, playerPos: Point, lookDir: Point, range: number, angleRad: number, floorAt: FloorAt | null = null): Mob[] {
  return (entities || []).filter(
    // To its near side: a brute's arm in reach is a brute in reach.
    (e) => canPlayerDamage(e) && e.position && isPointInCone(playerPos, lookDir, e.position, range + girth(e), angleRad)
      && blowLands(floorAt, playerPos, feetUnderSwing(playerPos.y), e.position, feetOf(e))
  );
}

/** The nearest within `range` that can be hurt; with `floorAt` (the store's getMobFloor), none that is behind a wall. */
export function nearestDamageable(entities: readonly Mob[] | null | undefined, pos: Point, range = 3, floorAt: FloorAt | null = null): Mob | null {
  let best: Mob | null = null;
  let bestDist = Infinity;
  for (const e of entities || []) {
    if (!canPlayerDamage(e) || !e.position) continue;
    const dx = e.position.x - pos.x;
    const dy = e.position.y - pos.y;
    const dz = e.position.z - pos.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (dist < range && dist < bestDist && lineOpen(floorAt, pos.x, pos.y, pos.z, e.position.x, e.position.y + 0.6, e.position.z)) {
      best = e;
      bestDist = dist;
    }
  }
  return best;
}
