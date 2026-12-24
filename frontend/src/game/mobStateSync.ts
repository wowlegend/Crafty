// mobStateSync.ts — the ONE definition of what crosses the main-thread <-> AI-worker boundary per mob.
//
// WHY THIS EXISTS. The worker is stateless between ticks: every tick, AIWorkerSystem sends each mob's state,
// the worker returns an update, and AIWorkerSystem stores it on the entity to send next tick. Any field the
// worker RETURNS but the main thread does not SEND BACK dies between ticks, silently.
//
// That had already happened before this file: `wanderRoll` was returned by the worker and stored on the
// entity, but the payload builder never sent it, so under a seed every re-roll was roll #1 — one
// heading forever, the very defect mobWander.js was written to remove. And the shoulder charge (QUEUE
// R1.2) needs four fields of state held across ticks, which would have died the same way. The payload
// and the merge were two hand-typed lists in AIWorkerSystem.jsx; now they read one.
//
import type { Mob } from '../ecs/entity.ts';
import type { Triple } from '../types/place.ts';
import type { Heights } from './localPath.ts';
import type { Attack } from './mobDamage.ts';
import type { Prey } from './mobPrey.ts';

/** Worker-owned per-mob state: returned by every tick, stored on the entity, and sent back next tick. */
export const MOB_STATE_FIELDS = [
  'targetX', 'targetZ', 'isMoving', 'lastAttackTime', 'windupUntil', 'moveTimer', 'wanderRoll',
  'prey', // the id of the player it goes for (game/mobPrey.ts)
  'act', 'actPhase', 'actAt', 'actX', 'actZ', 'actHit', 'readyAt', 'tired', 'windupMs', 'rushing', // its move (game/mobBrain.ts)
] as const satisfies readonly (keyof Mob)[];
type Kept = (typeof MOB_STATE_FIELDS)[number];

/** One tick's word on a mob: where it is now, and every field it is sent back with. */
export type MobUpdate = { id: number; x: number; z: number; rotation: number; isAggro: boolean } & { [K in Kept]: NonNullable<Mob[K]> };
/**
 * What a mob does to the player `prey` this tick. `type` 'melee' is a blow that has landed; the rest are for the main thread
 * to put in the world: 'projectile' and 'lob' toward `at`, 'slam' a ring at `at` and 'line' the lane to it, both struck after
 * `warnMs`, and 'leap' the hop of a body thrown (`lift` metres high, for `ms`).
 */
export interface MobAttack extends Attack {
  position: [x: number, y: number, z: number];
  prey: number;
  at?: [x: number, z: number];
  r?: number;
  warnMs?: number;
  ttlMs?: number;
  lift?: number;
  ms?: number;
}

export interface MindTick {
  type: 'TICK';
  playerPos: Triple;
  players?: Prey[];
  /** The world clock. */
  now: number;
  delta: number;
  mobs: MobPayload[];
  wanderSeed?: string | number | null;
  /** How many may attack one player at a time. */
  turns?: number;
}
/** `now` is its tick's. */
export interface MindReply { type: 'TICK_RESULT'; now: number; updates: MobUpdate[]; attacks: MobAttack[] }

/** What the caller works out for a mob on the main thread: its ground, how slowed it is, and its way to its player. */
export interface Seen {
  /** The share of its own pace left to it: a slowing zone, a spell. */
  slow?: number;
  /** The floors round it, 9 by 9 (game/localPath.ts heightGridAt); null where it needs none. */
  heightGrid?: Heights | null;
  /** The next step of the shortest way to its player (game/chaseWays.ts), and how long that way is; null where there is none. */
  way?: { x: number; z: number; dist: number; open: boolean } | null;
  /** Something solid stands between it and its player, and it is near enough to strike (combat/blowPath.ts). */
  walled?: boolean;
  now?: number;
}

const FRESH: NonNullable<Mob['tired']> = Object.freeze({});
export function buildMobPayload(e: Mob, { slow = 1, heightGrid = null, way = null, walled = false, now = 0 }: Seen = {}) {
  return {
    id: e.id,
    passive: e.passive,
    x: e.position.x,
    y: e.position.y,
    z: e.position.z,
    targetX: e.targetX,
    targetZ: e.targetZ,
    isMoving: e.isMoving,
    isAggro: e.isAggro,
    lastAttackTime: e.lastAttackTime,
    // A spell puts a monster's arm down. A great one's stays up (game/greatOnes.ts): only what holds it stops its blow.
    windupUntil: e.great && e.actPhase === 'windup' && !((e.downUntil ?? 0) > now) ? Math.max(e.windupUntil || 0, (e.actAt || 0) + (e.windupMs || 0)) : e.windupUntil || 0,
    staggerUntil: (e.great ? e.downUntil : e.staggerUntil) || 0, // MAIN-thread-owned (the perfect dodge stamps it); the worker only reads it
    still: (e.stillUntil ?? 0) > now, // MAIN-thread-owned (fight/theirBlows.ts)
    // MAIN-thread-owned too: a siege marcher's anchor (night/siegeRun.js writes it at 1 Hz), null for every other mob.
    marchX: Number.isFinite(e.marchX) ? e.marchX : null,
    marchZ: Number.isFinite(e.marchZ) ? e.marchZ : null,
    // A siege member bound for the brazier senses the player only up close (game/mobArchetypes.ts senseFor); a hunter does not wait.
    siege: e.siegeRole != null && !e.hunts,
    // MAIN-thread-owned: a marcher routed from the light the player rose at turns on nobody (night/siegeRun.js rout).
    routed: e.routed === true,
    moveTimer: e.moveTimer,
    wanderRoll: e.wanderRoll || 0,
    prey: e.prey ?? 0,
    lure: (e.lureUntil ?? 0) > now && e.lureAt ? { x: e.lureAt.x, y: e.lureAt.y, z: e.lureAt.z } : null, // MAIN-thread-owned (powers, Decoy)
    act: e.act || '',
    actPhase: e.actPhase || '',
    actAt: e.actAt || 0,
    actX: e.actX || 0,
    actZ: e.actZ || 0,
    actHit: e.actHit === true || (e.foiledAt != null && e.foiledAt === e.actAt),
    readyAt: e.readyAt || 0,
    tired: e.tired ?? FRESH,
    windupMs: e.windupMs || 0,
    rushing: e.rushing === true,
    /** It hunts the players, wherever the night set it down. */
    hunts: e.hunts === true,
    /** It leads others: its blows are the ones that come late. */
    trait: e.trait ?? null,
    quick: e.affix === 'quick',
    leader: e.elite === 'captain' || e.elite === 'bloodlord',
    blind: (e.blindUntil || 0) > now,
    way: way ? way.dist : null,
    wayX: way ? way.x : 0,
    wayZ: way ? way.z : 0,
    open: way ? way.open : true,
    walled,
    standoff: Number(e.missionStandoff) || 0, // how far off a mission's big creature stops (game/mobBrain.ts); 0 for the usual
    reach: Number(e.missionReach) || 0, // and how far it strikes from there
    damage: e.damage,
    type: e.type,
    slow,
    speed: e.speed * slow,
    rotation: e.rotation,
    health: e.health,
    maxHealth: e.maxHealth,
    heightGrid,
  } satisfies { [K in Kept]: NonNullable<Mob[K]> } & Record<string, unknown>;
}
export type MobPayload = ReturnType<typeof buildMobPayload>;

/**
 * Store one worker update on its entity: the moved position and heading, the aggro flag, and every
 * worker-owned state field. Side effects that depend on the OLD value (the aggro growl edge) and on
 * main-thread services (ground snapping) stay with the caller, which runs them around this.
 * `asked` is the reply's `now`: one that was set down elsewhere since then stays where it was put.
 */
export function applyMobUpdate(entity: Mob, u: MobUpdate, asked = Infinity) {
  if (!((entity.setDownAt ?? -Infinity) >= asked)) {
    entity.position.x = u.x;
    entity.position.z = u.z;
    entity.rotation = u.rotation;
  }
  entity.isAggro = u.isAggro;
  for (const f of MOB_STATE_FIELDS) (entity as Record<Kept, unknown>)[f] = u[f];
}
