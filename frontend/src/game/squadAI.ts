// squadAI.ts: what the squad does. Each follows the player at a side of their own, out of the middle of what they see, goes for the nearest foe near them (near the player, so none runs off after one), and
// is set down beside them when it is left behind or stands on another floor. It only gives orders; world/SquadAISystem.tsx carries them out.
import type { Ally, EntityId, Mob } from '../ecs/entity.ts';
import type { Point, Flat } from '../types/place.ts';
import { bossTargets, ON_THE_GROUND, type createBossCombat } from './bossCombat.ts';
import { APART_M } from './beside.ts';
import { HYBRIDS } from './hybrids.ts';
import { MOB_TYPES } from './mobTypes.ts';

/** What the squad fights: a mob, or the dragon's record (game/bossCombat.ts), whose body reaches `bodyRadius` from its middle. */
export interface Target { id: EntityId; position: Point; health: number; passive?: boolean; maxHealth?: number; bodyRadius?: number }
interface Step { id: EntityId; x: number; z: number }
export interface SquadOrders { moves: Step[]; attacks: { id: EntityId; targetId: EntityId }[]; teleports: (Step & { y?: number })[]; faces: Step[] }

export const FOLLOW_RING = { min: 3, max: 5 };
/** How near the player a foe must be, metres. */
export const ENGAGE_RADIUS = 18;
export const ATTACK_RANGE = 2.2;
export const LEASH_DIST = 40;
/** What an ally of its kind is in a fight. A husk is the middling one; its blow is SHARE of the player's own light one. */
const SHARE = 0.55, HUSK = MOB_TYPES.zombie.damage, EVERY_SEC = 1.4;
/** At this damage and more a kind has a heavy hand: what it strikes reels. */
const HEAVY_HAND = 18;
/** Behind by this much it runs, metres. */
const BEHIND_M = 9;
export interface Nature {
  /** Its blow, times the player's own light one. */
  blow: number;
  /** Seconds between two of them. */
  every: number;
  /** Metres a second at the player's side. */
  pace: number;
  heavy: boolean;
}
/**
 * How `a` fights for the player: what it was when it fought against them. A brute's blow is slow and lands like one, a
 * skitterling nips and nips, a hound is on a foe before a husk has turned round. Read from its kind and not from the body: one bound on
 * a hard night was made stronger for that night.
 */
export function natureOf(a: Pick<Ally, 'type' | 'damage' | 'speed'>): Nature {
  const kind = MOB_TYPES[a.type ?? ''] ?? a;
  const weight = Math.min(3, Math.max(0.5, (kind.damage || HUSK) / HUSK));
  const own = { blow: SHARE * weight ** 0.75, every: EVERY_SEC * weight ** 0.4, pace: 2.3 + 0.95 * (kind.speed || 2), heavy: (kind.damage ?? 0) >= HEAVY_HAND };
  const both = Object.values(HYBRIDS).find((h) => h.id === a.type)?.of;
  if (!both) return own;
  // Two in one: it does what both did, so what a fusion costs is nothing and what it gives is a place in the squad.
  const did = both.reduce((sum, type) => { const n = natureOf({ type, damage: 0, speed: 0 }); return sum + n.blow / n.every; }, 0);
  return { ...own, blow: did * own.every, heavy: true };
}
/** A blow reaches this far up and down; a foe further off than that is worth a walk only as steep as a hillside. */
const REACH_UP = 3;

/** The middle of the picture, which is the hero's and what they fight: this far to each side of the line the player looks along, from behind the lens to a
 *  few steps ahead. Nobody of the squad stands there ("my ox is standing on my face", playtest, 31 Dec 2026). */
const CLEAR_M = 1.5, BACK_M = 5.6, AHEAD_M = 5.5;
/** Where each keeps to at the player's side: the angle off the way they look, and how far off. */
const SIDES = [[1.45, 3.8], [-1.45, 3.8], [2.1, 4.8], [-2.1, 4.8]] as const;
const THERE_M = 0.9;
/** Its half width, metres. */
const halfOf = (a: Pick<Ally, 'type' | 'bodySize'>) => ((a.bodySize ?? MOB_TYPES[a.type ?? '']?.bodySize)?.[0] ?? 0.8) / 2;
/** How far `p` has to go to the right of `look` (to the left where negative) to be out of the middle of the picture; 0 where it is out. `turn`: which way, for one right in it. */
function inTheWay(p: Flat, hero: Flat, look: Flat, half: number, turn: number): number {
  const dx = p.x - hero.x, dz = p.z - hero.z, along = dx * look.x + dz * look.z, side = -dx * look.z + dz * look.x, left = CLEAR_M + half - Math.abs(side);
  return along < -BACK_M || along > AHEAD_M || left <= 0.05 ? 0 : (Math.abs(side) < 0.2 ? turn : Math.sign(side)) * left;
}

const d2 = (ax: number, az: number, bx: number, bz: number) => (ax - bx) * (ax - bx) + (az - bz) * (az - bz);

/** What the bridge knows of the land. */
export interface SquadGround {
  /** The player's feet. */
  feet?: Point | null;
  /** A place to stand near them, or null; given only while the player has settled on a floor. */
  beside?: ((ally: Ally) => Point | null) | null;
  /** Whether a blow of the ally's gets to the foe. */
  reaches?: ((ally: Ally, foe: Target) => boolean) | null;
  /** Whether they keep their hands off it (world/leftAlone.ts). */
  spares?: ((foe: Target) => boolean) | null;
  /** The time this tick covers, seconds. */
  tickSec?: number;
  /** The way the player looks, level and a metre long. */
  look?: Flat | null;
  /** Whether one can stand there and see the player: no wall between, and no drop. */
  clear?: ((at: Flat) => boolean) | null;
  /** One that the player stands and looks at comes to their hand, and where that is (pets/creaturePat.ts). */
  hand?: (Flat & { id: Ally['id'] }) | null;
}
export function stepSquad(allies: readonly Ally[], hostiles: readonly Target[], playerPos: Flat, now: number, playerAlive: boolean, { feet = null, beside = null, reaches = null, spares = null, tickSec = 1 / 15, look = null, clear = null, hand = null }: SquadGround = {}): SquadOrders {
  const moves: Step[] = [], attacks: SquadOrders['attacks'] = [], teleports: SquadOrders['teleports'] = [], faces: Step[] = [];
  const orders = { moves, attacks, teleports, faces };
  if (!playerAlive) return orders;
  allies.forEach((a, i) => {
    if (a.change) return; // it hangs in its own light
    const dPlayer = Math.sqrt(d2(a.position.x, a.position.z, playerPos.x, playerPos.z));
    const { pace, every } = natureOf(a), step = pace * tickSec * (dPlayer > BEHIND_M ? 1.5 : 1);
    const lost = dPlayer > LEASH_DIST;
    if (lost || (beside && feet && dPlayer <= FOLLOW_RING.max + 1 && Math.abs(a.position.y - 0.5 - feet.y) > APART_M)) {
      const at = beside?.(a);
      if (at) { teleports.push({ id: a.id, x: at.x, y: at.y, z: at.z }); return; }
      if (lost) {
        // To the outer edge of the ring, on the side it comes from.
        const k = FOLLOW_RING.max / Math.max(dPlayer, 1e-6);
        teleports.push({ id: a.id, x: playerPos.x + (a.position.x - playerPos.x) * k, z: playerPos.z + (a.position.z - playerPos.z) * k });
        return;
      }
    }
    const comes = hand?.id === a.id ? hand : null, blocks = look && !comes ? inTheWay(a.position, playerPos, look, halfOf(a), i % 2 ? -1 : 1) : 0;
    /** A step out of the picture; from a foe it strikes only round it, or it would walk out of reach and back in all through the fight. */
    const aside = (foe?: Target) => {
      if (!look) return;
      const by = Math.sign(blocks) * Math.min(step, Math.abs(blocks)), to = { id: a.id, x: a.position.x - look.z * by, z: a.position.z + look.x * by };
      if (foe) {
        const dx = to.x - foe.position.x, dz = to.z - foe.position.z, k = (ATTACK_RANGE + (foe.bodyRadius || 0)) * 0.98 / Math.max(1e-6, Math.hypot(dx, dz));
        if (k < 1) { to.x = foe.position.x + dx * k; to.z = foe.position.z + dz * k; }
        if (Math.hypot(to.x - a.position.x, to.z - a.position.z) < step * 0.2) return; // as far round as it gets
      }
      moves.push(to);
    };
    // The nearest foe near the player, and not on another floor than the ally.
    let target: Target | null = null, tD2 = Infinity;
    for (const h of hostiles) {
      if (!h || h.passive || h.health <= 0) continue;
      if (d2(h.position.x, h.position.z, playerPos.x, playerPos.z) > ENGAGE_RADIUS * ENGAGE_RADIUS) continue;
      const dd = d2(a.position.x, a.position.z, h.position.x, h.position.z);
      if (dd >= tD2 || spares?.(h)) continue;
      const near = ATTACK_RANGE + (h.bodyRadius || 0), dist = Math.sqrt(dd);
      if (Math.abs(h.position.y - a.position.y) > REACH_UP + (h.bodyRadius || 0) + Math.max(0, dist - near)) continue;
      if (dist <= near && reaches && !reaches(a, h)) continue;
      tD2 = dd; target = h;
    }
    if (target) {
      const dist = Math.sqrt(tD2);
      // A foe with a wide body is struck from its edge, and from the side the player does not look at it from.
      if (dist <= ATTACK_RANGE + (target.bodyRadius || 0)) {
        faces.push({ id: a.id, x: target.position.x, z: target.position.z });
        if (now - (a.lastAllyAttack || 0) >= every) attacks.push({ id: a.id, targetId: target.id });
        if (blocks) aside(target);
      } else {
        const k = step / dist;
        moves.push({ id: a.id, x: a.position.x + (target.position.x - a.position.x) * k, z: a.position.z + (target.position.z - a.position.z) * k });
      }
      return;
    }
    if (comes) {
      const left = Math.sqrt(d2(a.position.x, a.position.z, comes.x, comes.z)), k = Math.min(1, step / Math.max(left, 1e-6));
      if (left < 0.25) faces.push({ id: a.id, x: playerPos.x, z: playerPos.z });
      else moves.push({ id: a.id, x: a.position.x + (comes.x - a.position.x) * k, z: a.position.z + (comes.z - a.position.z) * k });
      return;
    }
    // Beside them, not behind: there it stands before the lens. On the other side where a wall is in the way, and in a passage with neither, after them.
    const [turn, off] = SIDES[i % SIDES.length], r = off + halfOf(a) - 0.4;
    const side = (way: number): Flat => ({ x: playerPos.x + (look!.x * Math.cos(turn) - look!.z * Math.sin(turn) * way) * r, z: playerPos.z + (look!.z * Math.cos(turn) + look!.x * Math.sin(turn) * way) * r });
    if (dPlayer > Math.max(FOLLOW_RING.max, r + 1)) a.comes = true;
    const to = !look || !(a.comes || blocks) ? null : [side(1), side(-1)].find((at) => clear?.(at) ?? true);
    if (look && to !== undefined) {
      const left = to ? Math.sqrt(d2(a.position.x, a.position.z, to.x, to.z)) : 0;
      if (left < THERE_M) a.comes = false;
      if (a.comes && to) { const k = Math.min(1, step / left); moves.push({ id: a.id, x: a.position.x + (to.x - a.position.x) * k, z: a.position.z + (to.z - a.position.z) * k }); }
      else if (blocks) aside();
      return;
    }
    if (dPlayer > FOLLOW_RING.max) {
      const k = step / dPlayer;
      const nx = a.position.x + (playerPos.x - a.position.x) * k;
      const nz = a.position.z + (playerPos.z - a.position.z) * k;
      // Never into the inner ring: nobody crowds the player.
      const nd = Math.sqrt(d2(nx, nz, playerPos.x, playerPos.z));
      if (nd >= FOLLOW_RING.min) moves.push({ id: a.id, x: nx, z: nz });
    }
  });
  return orders;
}

/** The orders against `mobs`, and the dragon while it is on the ground: allies fight on foot. */
export function squadOrders(allies: readonly Ally[], mobs: readonly Mob[], playerPos: Flat, now: number, playerAlive: boolean, rec?: ReturnType<typeof createBossCombat>, ground?: SquadGround): SquadOrders {
  return stepSquad(allies, bossTargets(mobs, rec, ON_THE_GROUND), playerPos, now, playerAlive, ground);
}
