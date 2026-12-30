/**
 * elementZones.ts: ground left alight by a comet's dash (arms/beastPower.ts), as zones that burn whoever stands in them.
 * Pure: a caller owns the registry. One lit beside another within DEDUPE_DIST renews it, and a full board gives up the
 * soonest to go out: the cap on zones is the cap on their cost. world/ElementZoneSystem.tsx owns the live registry and its
 * tick, scatter/scatter.ts the look.
 */
import type { DamageKind, DamageSource } from '../GameMethods.ts';
import type { EntityId, Mob } from '../ecs/entity.ts';
import type { Point } from '../types/place.ts';
import { bossTargets, ON_THE_GROUND, type BossCombat, type Target } from './bossCombat.ts';

export const MAX_ZONES = 8;
const DEDUPE_DIST = 2;
/** Metres, and seconds of world time. */
export const ZONE = Object.freeze({ radius: 2.5, ttl: 10 });

export interface Zone { id: number; pos: Point; radius: number; expiresAt: number }
export interface ZoneRegistry { zones: Zone[]; nextId: number }
/** What a zone acts on: a mob, or the dragon's record. */
type Body = { id: EntityId; health: number; position: Point; bodyRadius?: number };
/** Whether no wall stands between a place on the ground and one near it (world/onTheGround.ts). */
type Spreads<B> = (at: Point, e: B) => boolean;
type DamageFn = (id: EntityId, damage: number, type: DamageKind, source: DamageSource, seeps?: boolean) => unknown;

export function makeZoneRegistry(): ZoneRegistry {
  return { zones: [], nextId: 1 };
}

/** The zone alight at `pos` now: a new one, or the near one it renewed. */
export function spawnZone(reg: ZoneRegistry, pos: Point, now: number): Zone {
  const near = reg.zones.find((z) => (z.pos.x - pos.x) ** 2 + (z.pos.z - pos.z) ** 2 <= DEDUPE_DIST ** 2);
  if (near) {
    near.expiresAt = now + ZONE.ttl;
    return near;
  }
  if (reg.zones.length >= MAX_ZONES) {
    // A refresh renews a zone in place, so the first painted is not always the first to go out.
    const soonest = reg.zones.reduce((a, b) => (b.expiresAt < a.expiresAt ? b : a));
    reg.zones.splice(reg.zones.indexOf(soonest), 1);
  }
  const zone: Zone = { id: reg.nextId++, pos: { x: pos.x, y: pos.y, z: pos.z }, radius: ZONE.radius, expiresAt: now + ZONE.ttl };
  reg.zones.push(zone);
  return zone;
}

/** Those that have gone out leave the board. */
export function stepZones(reg: ZoneRegistry, now: number) {
  if (reg.zones.some((z) => now >= z.expiresAt)) reg.zones = reg.zones.filter((z) => now < z.expiresAt);
}

/** The dawn contract: zones never survive the day-flip. */
export function clearZones(reg: ZoneRegistry) {
  reg.zones = [];
}

export const BURN_TICK = 4;   // per effects tick (~13 dps at ~3.3 Hz)

/** A zone lies on the ground at the height it was cast, and reaches this far up and down from there, metres. */
const ZONE_REACH_UP_M = 3;
/** Whether `e` stands in zone `z`: a body with a bodyRadius (the dragon) in one that reaches its edge, not only its centre. */
function inZone(e: Pick<Body, 'position' | 'bodyRadius'>, z: Zone) {
  const dx = e.position.x - z.pos.x, dz = e.position.z - z.pos.z, r = z.radius + (e.bodyRadius || 0);
  return dx * dx + dz * dz <= r * r && Math.abs(e.position.y - z.pos.y) <= ZONE_REACH_UP_M + (e.bodyRadius || 0);
}

/** One effects tick: each body that a fire gets to takes one burn, however many zones overlap there. It is the player's own fire, so what falls in it is theirs. */
export function applyZoneEffects<B extends Body>(zones: readonly Zone[], mobs: readonly B[], damageFn: DamageFn, spreads: Spreads<B>) {
  for (const e of mobs) {
    if (!e || e.health <= 0) continue;
    if (zones.some((z) => inZone(e, z) && spreads(z.pos, e))) damageFn(e.id, BURN_TICK, 'fireball', 'player-dot', true);
  }
}

// A zone paints the ground, so it reaches the dragon only when the dragon is down on it (bossCombat bossTargets).
/** One FX tick over `mobs` and the dragon's record while it fights on the ground: what the bridge runs. */
export function tickZoneEffects(zones: readonly Zone[], mobs: readonly Mob[], damageFn: DamageFn, spreads: Spreads<Target>, rec?: BossCombat) {
  applyZoneEffects(zones, bossTargets(mobs, rec, ON_THE_GROUND), damageFn, spreads);
}

// The one slot a dash asks through; a second ask before the bridge's next tick takes its place.
let asked: Point | null = null;
export const requestZone = (pos: Point) => { asked = { x: pos.x, y: pos.y, z: pos.z }; };
export function consumeZoneRequest(): Point | null {
  const at = asked;
  asked = null;
  return at;
}
