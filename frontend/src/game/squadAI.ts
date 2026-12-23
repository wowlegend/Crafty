/**
 * squadAI.ts — S2-B3-M5: the pure squad brain (the voidhand/soulbind purity discipline).
 * stepSquad(allies, hostiles, playerPos, now, playerAlive, ground) -> { moves, attacks, teleports, faces }.
 * v1 auto-assist (design §2): FOLLOW a 3-5m ring · ENGAGE the nearest hostile within
 * ENGAGE_RADIUS of the PLAYER (the leash anchor — squads never chase the horizon) ·
 * attack at <=ATTACK_RANGE on a per-ally cooldown (entity.lastAllyAttack, written by the
 * bridge) · LEASH-teleport at >LEASH_DIST, or when it stands on another floor than a player it has
 * caught up with (underground, on a tower) and there is room beside them. The brain ORDERS; the SquadAISystem bridge
 * APPLIES (positions ground-snapped, damage via damageMob(...,'ally'), isAggro set).
 * Player dead -> empty orders (atomic disengage, the §4 edge contract).
 */
import type { Ally, EntityId, Mob } from '../ecs/entity.ts';
import type { Point, Flat } from '../types/place.ts';
import { bossTargets, ON_THE_GROUND, type createBossCombat } from './bossCombat.ts';
import { APART_M } from './beside.ts';

/** What the squad fights: a mob, or the dragon's record (game/bossCombat.js), whose body reaches `bodyRadius` from its middle. */
export interface Target { id: EntityId; position: Point; health: number; passive?: boolean; maxHealth?: number; bodyRadius?: number }
interface Step { id: EntityId; x: number; z: number }
export interface SquadOrders { moves: Step[]; attacks: { id: EntityId; targetId: EntityId }[]; teleports: (Step & { y?: number })[]; faces: Step[] }

export const FOLLOW_RING = { min: 3, max: 5 };
export const ENGAGE_RADIUS = 18;   // hostiles must be near the PLAYER to be squad targets
export const ATTACK_RANGE = 2.2;
export const ATTACK_COOLDOWN_SEC = 1.5;
export const LEASH_DIST = 40;
export const ALLY_DPS_HIT = 12;    // per swing (Kevin-tunable; ~the design's DPS-assist stance)
const PACE = 4.2;                  // m/s, a brisk follow
/** A blow reaches this far up and down; a foe further off than that is worth a walk only as steep as a hillside. */
const REACH_UP = 3;

const d2 = (ax: number, az: number, bx: number, bz: number) => (ax - bx) * (ax - bx) + (az - bz) * (az - bz);

/** What the bridge knows of the land. */
export interface SquadGround {
  /** The player's feet. */
  feet?: Point | null;
  /** A place to stand near them, or null; given only while the player has settled on a floor. */
  beside?: ((ally: Ally) => Point | null) | null;
  /** Whether a blow of the ally's gets to the foe. */
  reaches?: ((ally: Ally, foe: Target) => boolean) | null;
  /** The time this tick covers, seconds. */
  tickSec?: number;
}
export function stepSquad(allies: readonly Ally[], hostiles: readonly Target[], playerPos: Flat, now: number, playerAlive: boolean, { feet = null, beside = null, reaches = null, tickSec = 1 / 15 }: SquadGround = {}): SquadOrders {
  const moves: Step[] = [], attacks: SquadOrders['attacks'] = [], teleports: SquadOrders['teleports'] = [], faces: Step[] = [];
  const orders = { moves, attacks, teleports, faces };
  if (!playerAlive) return orders;
  const step = PACE * tickSec;
  for (const a of allies) {
    if (!a || !a.position) continue;
    const dPlayer = Math.sqrt(d2(a.position.x, a.position.z, playerPos.x, playerPos.z));
    const lost = dPlayer > LEASH_DIST;
    if (lost || (beside && feet && dPlayer <= FOLLOW_RING.max + 1 && Math.abs(a.position.y - 0.5 - feet.y) > APART_M)) {
      const at = beside?.(a);
      if (at) { teleports.push({ id: a.id, x: at.x, y: at.y, z: at.z }); continue; }
      if (lost) {
        // left behind: rejoin at the outer ring edge along the player->ally bearing
        const k = FOLLOW_RING.max / Math.max(dPlayer, 1e-6);
        teleports.push({ id: a.id, x: playerPos.x + (a.position.x - playerPos.x) * k, z: playerPos.z + (a.position.z - playerPos.z) * k });
        continue;
      }
    }
    // nearest live hostile NEAR THE PLAYER, and not on another floor than the ally
    let target: Target | null = null, tD2 = Infinity;
    for (const h of hostiles) {
      if (!h || h.passive || h.health <= 0) continue;
      if (d2(h.position.x, h.position.z, playerPos.x, playerPos.z) > ENGAGE_RADIUS * ENGAGE_RADIUS) continue;
      const dd = d2(a.position.x, a.position.z, h.position.x, h.position.z);
      if (dd >= tD2) continue;
      const near = ATTACK_RANGE + (h.bodyRadius || 0), dist = Math.sqrt(dd);
      if (Math.abs(h.position.y - a.position.y) > REACH_UP + (h.bodyRadius || 0) + Math.max(0, dist - near)) continue;
      if (dist <= near && reaches && !reaches(a, h)) continue;
      tD2 = dd; target = h;
    }
    if (target) {
      const dist = Math.sqrt(tD2);
      // A body with a bodyRadius (the dragon, game/bossCombat.js) is struck from its edge, not walked into.
      if (dist <= ATTACK_RANGE + (target.bodyRadius || 0)) {
        faces.push({ id: a.id, x: target.position.x, z: target.position.z });
        if (now - (a.lastAllyAttack || 0) >= ATTACK_COOLDOWN_SEC) attacks.push({ id: a.id, targetId: target.id });
      } else {
        const k = step / dist;
        moves.push({ id: a.id, x: a.position.x + (target.position.x - a.position.x) * k, z: a.position.z + (target.position.z - a.position.z) * k });
      }
      continue;
    }
    // FOLLOW: outside the band -> step toward the ring; inside -> hold
    if (dPlayer > FOLLOW_RING.max) {
      const k = step / dPlayer;
      const nx = a.position.x + (playerPos.x - a.position.x) * k;
      const nz = a.position.z + (playerPos.z - a.position.z) * k;
      // never step INSIDE the inner ring (no player-crowding)
      const nd = Math.sqrt(d2(nx, nz, playerPos.x, playerPos.z));
      if (nd >= FOLLOW_RING.min) moves.push({ id: a.id, x: nx, z: nz });
    }
    // dPlayer < min: backing off is v2 polish; holding is fine (no thrash either way)
  }
  return orders;
}

// Allies fight on foot, so the dragon is their target only when it is down where they can reach it (bossCombat).
/** stepSquad over `mobs` and the dragon's record while it fights on the ground: what the bridge runs each tick. */
export function squadOrders(allies: readonly Ally[], mobs: readonly Mob[], playerPos: Flat, now: number, playerAlive: boolean, rec?: ReturnType<typeof createBossCombat>, ground?: SquadGround): SquadOrders {
  return stepSquad(allies, bossTargets(mobs, rec, ON_THE_GROUND), playerPos, now, playerAlive, ground);
}
