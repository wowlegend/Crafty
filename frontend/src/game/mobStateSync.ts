// mobStateSync.ts — the ONE definition of what crosses the main-thread <-> AI-worker boundary per mob.
//
// WHY THIS EXISTS. The worker is stateless between ticks: every tick, AIWorkerSystem sends each mob's state,
// the worker returns an update, and AIWorkerSystem stores it on the entity to send next tick. Any field the
// worker RETURNS but the main thread does not SEND BACK dies between ticks, silently.
//
// That had already happened before this file: `wanderRoll` was returned by the worker and stored on the
// entity, but the payload builder never sent it, so under a capture seed every re-roll was roll #1 — one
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
  'isCoverSeeking', // output only (the worker recomputes it); sent anyway, harmlessly, to keep ONE list
  'chargeX', 'chargeZ', 'chargeAt', 'chargeReadyAt', // the latched shoulder charge (game/mobMovement.js)
  'prey', // the id of the player it goes for (game/mobPrey.js)
] as const satisfies readonly (keyof Mob)[];
type Kept = (typeof MOB_STATE_FIELDS)[number];

/** One tick's word on a mob: where it is now, and every field it is sent back with. */
export type MobUpdate = { id: number; x: number; z: number; rotation: number; isAggro: boolean } & { [K in Kept]: NonNullable<Mob[K]> };
/** A blow a mob landed this tick, on the player `prey`. */
export interface MobAttack extends Attack { position: [x: number, y: number, z: number]; prey: number }

export interface MindTick {
  type: 'TICK';
  playerPos: Triple;
  players?: Prey[];
  /** The world clock. */
  now: number;
  delta: number;
  mobs: MobPayload[];
  wanderSeed?: string | number | null;
}
export interface MindReply { type: 'TICK_RESULT'; updates: MobUpdate[]; attacks: MobAttack[] }

/**
 * What AIWorkerSystem sends the worker for one mob. `speed`, `heightGrid` and `sightGrid` are computed by the caller
 * (zone and spell slows; the terrain samples, game/localPath.js mobGridsAt) because they depend on main-thread state
 * this module must not import, as is `walled`: something solid stands between it and the player it goes for.
 */
export function buildMobPayload(e: Mob, { speed, heightGrid, sightGrid = null, walled = false }: { speed: number; heightGrid: Heights | null; sightGrid?: Heights | null; walled?: boolean }) {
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
    windupUntil: e.windupUntil || 0,
    // MAIN-thread-owned (the perfect dodge stamps it); the worker only reads it. Ice that holds a mob fast (game/freeze.ts)
    // stops its mind the same way: it does not even turn.
    staggerUntil: Math.max(e.staggerUntil || 0, e.spellSlowMult === 0 ? e.spellSlowUntil || 0 : 0),
    // MAIN-thread-owned too: a siege marcher's anchor (night/siegeRun.js writes it at 1 Hz), null for every other mob.
    marchX: Number.isFinite(e.marchX) ? e.marchX : null,
    marchZ: Number.isFinite(e.marchZ) ? e.marchZ : null,
    // A siege member bound for the brazier senses the player only up close (game/mobArchetypes.ts senseFor); a hunter does not wait.
    siege: e.siegeRole != null && !e.hunts,
    // Whoever a fight is about does not go and hide when it goes badly: a mission's guardian, a night's captain and its lords.
    stands: !!e.keeper || !!e.warden || e.siegeRole === 'captain' || e.siegeRole === 'lord',
    // MAIN-thread-owned: a marcher routed from the light the player rose at turns on nobody (night/siegeRun.js rout).
    routed: e.routed === true,
    moveTimer: e.moveTimer,
    wanderRoll: e.wanderRoll || 0,
    isCoverSeeking: !!e.isCoverSeeking,
    chargeX: e.chargeX || 0,
    chargeZ: e.chargeZ || 0,
    chargeAt: e.chargeAt || 0,
    chargeReadyAt: e.chargeReadyAt || 0,
    prey: e.prey ?? 0,
    standoff: Number(e.missionStandoff) || 0, // how far off a mission's big creature stops (game/mobMovement.js); 0 for the usual
    reach: Number(e.missionReach) || 0, // and how far it strikes from there
    damage: e.damage,
    type: e.type,
    speed,
    rotation: e.rotation,
    health: e.health,
    maxHealth: e.maxHealth,
    heightGrid,
    sightGrid,
    walled,
    walledAt: e.walledAt || 0, // MAIN-thread-owned: when a wall last stood in its way (systems/AIWorkerSystem.tsx)
  } satisfies { [K in Kept]: NonNullable<Mob[K]> } & Record<string, unknown>;
}
export type MobPayload = ReturnType<typeof buildMobPayload>;

/**
 * Store one worker update on its entity: the moved position and heading, the aggro flag, and every
 * worker-owned state field. Side effects that depend on the OLD value (the aggro growl edge) and on
 * main-thread services (ground snapping) stay with the caller, which runs them around this.
 */
export function applyMobUpdate(entity: Mob, u: MobUpdate) {
  entity.position.x = u.x;
  entity.position.z = u.z;
  entity.rotation = u.rotation;
  entity.isAggro = u.isAggro;
  for (const f of MOB_STATE_FIELDS) (entity as Record<Kept, unknown>)[f] = u[f];
}
