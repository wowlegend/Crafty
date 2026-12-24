// bossCombat.ts: the Shadow Dragon's one record in a fight. Its code comes late (dragon/loader.ts), but the dodge, the blade and whatever else
// hits mobs must be able to ask for it from the start, so the record is here and looks like a mob to them. The moves (game/dragonMoves.ts)
// change it in place: a perfect dodge that clears `windupUntil` between two frames IS the move's end. Read in a frame, never subscribed.
import type { DamageSource } from '../GameMethods.ts';
import type { Mob } from '../ecs/entity.ts';
import type { Point } from '../types/place.ts';
import type { DragonMove, Strike } from './dragonMoves.ts';
import { STAGGER_MS, riposteDamage } from './perfectDodge.ts';
import { isPlayerSource } from '../combat/damageSource.ts';
import { isPointInCone } from '../combat/cone.ts';
import { worldNow } from './worldClock.ts';
import { players, type Player } from '../net/players.ts';

/** The dragon's id wherever an entity's is asked for. */
export const BOSS_TARGET_ID = 'shadow-dragon';
/** How far its body reaches from its centre, for the tests that take a mob for a point. */
export const BOSS_BODY_RADIUS = 1.6;
/** This many heavies in one unbroken stagger knock it down, for this long, and then nothing staggers it for a while. */
export const KNOCKDOWN_HEAVIES = 3;
export const KNOCKDOWN_MS = 3000;
export const RECOVER_IMMUNE_MS = 4000;

const point = (): Point => ({ x: 0, y: 0, z: 0 });

/** The dragon's record: what of a mob the fight's helpers read, and where its machine is. Times are the world clock's. */
export interface BossCombat {
  id: typeof BOSS_TARGET_ID;
  active: boolean;
  passive: false;
  health: number;
  maxHealth: number;
  bodyRadius: number;
  /** Higher over its ground than a ground fighter reaches (dragon/Dragon.tsx writes it every frame). */
  airborne: boolean;
  position: Point;
  yaw: number;
  /** Head, chest, hips: where the melee cone looks for it. */
  hitPoints: Point[];
  move: DragonMove | null;
  /** Parryable windups only (the perfect dodge reads it); every other windup is castUntil. */
  windupUntil: number;
  castUntil: number;
  /** What the current windup committed to (game/dragonMoves.ts windUp): the feet it aims at and the heading to them. */
  aimX: number;
  aimY: number;
  aimZ: number;
  aimHeading: number;
  /** And where it stood as it began. */
  fromX: number;
  fromZ: number;
  staggerUntil: number;
  knockdownUntil: number;
  immuneUntil: number;
  heavyChain: number;
  /** When each move may be begun again. */
  cooldowns: Partial<Record<DragonMove, number>>;
  stance: 'sky' | 'ground';
  stanceUntil: number;
  /** Its place in the sky's programme. */
  step: number;
  nextAt: number;
  moveFrom: number;
  /** A strike that lasts, and whether it has hit. */
  strike: Strike | null;
  strikeUntil: number;
  nextTickAt: number;
  struck: boolean;
  bites: number;
  closeSince: number;
  unreachedSince: number;
  /** A phase has just broken. */
  enraged: boolean;
  /** How near its balance is to breaking, 0 to 1 (strainBoss), and when it last took strain. */
  strain: number;
  strainAt: number;
  /** When the killing blow landed, while the slain dragon collapses (dragon/Dragon.tsx); 0 otherwise. */
  dyingAt: number;
  /** The move whose windup last resolved, and when: the breath, bite or roar going off. */
  released: DragonMove | null;
  releasedAt: number;
  /** A test seam: the flight takes no step while it is set, so a planted move resolves at a known distance. */
  pinned: boolean;
}
/** Whatever a blow can land on: a mob, or the dragon beside them. */
export type Target = Mob | BossCombat;

/** A clean record: no fight, no move, nothing staggered. */
export function createBossCombat(): BossCombat {
  return {
    id: BOSS_TARGET_ID,
    active: false,
    passive: false,
    health: 0,
    maxHealth: 0,
    bodyRadius: BOSS_BODY_RADIUS,
    airborne: false,
    position: point(),
    yaw: 0,
    hitPoints: [point(), point(), point()],
    move: null,
    windupUntil: 0,
    castUntil: 0,
    aimX: 0,
    aimY: 0,
    aimZ: 0,
    aimHeading: 0,
    fromX: 0,
    fromZ: 0,
    staggerUntil: 0,
    knockdownUntil: 0,
    immuneUntil: 0,
    heavyChain: 0,
    cooldowns: {},
    stance: 'sky',
    stanceUntil: 0,
    step: 0,
    nextAt: 0,
    moveFrom: 0,
    strike: null,
    strikeUntil: 0,
    nextTickAt: 0,
    struck: false,
    bites: 0,
    closeSince: 0,
    unreachedSince: 0,
    enraged: false,
    strain: 0,
    strainAt: 0,
    dyingAt: 0,
    released: null,
    releasedAt: 0,
    pinned: false,
  };
}

/** Put `rec` back to createBossCombat()'s values IN PLACE, so every reader that holds it sees the reset. */
export function resetBossCombat(rec: BossCombat): BossCombat {
  const { position, hitPoints, ...rest } = createBossCombat();
  Object.assign(rec.position, position);
  rec.hitPoints.forEach((p, i) => Object.assign(p, hitPoints[i] ?? point()));
  return Object.assign(rec, rest);
}

/** The game's record: dragon/Dragon.tsx writes it every frame of a fight and resets it when it unmounts. */
export const bossCombat = createBossCombat();

/** Where it woke, its lair in play (dragon/encounter.ts wakeAt), and how far from there it fights: a player who has gone
 *  further, or has fallen, is not followed. `y` is below any ground: over the den it flies at the land's own height. */
export const den = { x: 0, y: -Infinity, z: 0 };
export const FIGHT_M = 100;
/** Whether somebody at (x, z) is in its fight while there is one: past that it is news to them, and no more. Who is `in` it is not out again at the first
 *  step over the line. */
export const inDragonFight = (x: number, z: number, isIn = true) => Math.hypot(x - den.x, z - den.z) <= FIGHT_M + (isIn ? 20 : 0);

/** The living player it fights: of those within FIGHT_M of its den, the nearest to (x, z). Null when nobody is there, or
 *  nobody whose page is in sight. */
export function dragonPrey(x = den.x, z = den.z): Player | null {
  let prey: Player | null = null, near = Infinity;
  for (const p of players()) {
    if (!p.alive || p.away || Math.hypot(p.x - den.x, p.z - den.z) > FIGHT_M) continue;
    const d = Math.hypot(p.x - x, p.z - z);
    if (d < near) { near = d; prey = p; }
  }
  return prey;
}

const fighting = (rec: BossCombat) => rec.active && rec.health > 0;

/** What a perfect dodge may answer: the mobs, and the dragon while it fights and can be staggered. */
export function withBossTarget(mobs: readonly Mob[], rec = bossCombat, now = worldNow()): readonly Target[] {
  if (!fighting(rec) || now < rec.immuneUntil) return mobs;
  return [...mobs, rec];
}

/** What a blow's damage is divided by to come off its health. The fight is as long as this is high: a level 6 player with an
 *  iron sword, whose blow is MEETS times a beginner's, wins in a minute to a minute and a half: only half of what is swung meets a limb. */
export const BOSS_HIDE = 15;
/** It meets whoever fights it, or a level 12 sword ends it in twenty seconds and the first one takes three minutes: `blows` is
 *  theirs, times a beginner's (night/might.ts). A better sword still ends it sooner. */
const MEETS = 2.5;
export const bossHide = (blows: number) => BOSS_HIDE * (blows < MEETS ? Math.max(0.5, blows / MEETS) ** 0.9 : (blows / MEETS) ** 0.5);
/** Its balance: this share of its health in blows brings it down for BREAK_MS; a blow into a move winding up counts
 *  COUNTER times. Left alone it steadies, and after a fall it holds for a while. */
const STRAIN_SHARE = 0.07;
export const BREAK_MS = 4600;
const COUNTER = 1.7;
const STEADY_AFTER_MS = 3500, STEADY_PER_S = 0.06, HOLDS_MS = 3500;

/** The strain left at `now`, as its bar shows it (ui/BossHealthBar.tsx). */
export function strainNow(rec: BossCombat, now: number) {
  return Math.max(0, rec.strain - Math.max(0, now - rec.strainAt - STEADY_AFTER_MS) / 1000 * STEADY_PER_S);
}

/** A blow worth `share` of its health lands on it: true when that breaks its balance and it comes down. */
export function strainBoss(rec: BossCombat, share: number, now: number) {
  if (rec.staggerUntil > now || rec.knockdownUntil > now || now < rec.strainAt || rec.move === 'rage' || rec.enraged) return false;
  rec.strain = strainNow(rec, now) + (share / STRAIN_SHARE) * (rec.move ? COUNTER : 1);
  rec.strainAt = now;
  if (rec.strain < 1) return false;
  rec.strain = 0;
  rec.staggerUntil = now + BREAK_MS;
  rec.strainAt = rec.staggerUntil + HOLDS_MS;
  return true;
}

const _targets: Target[] = [];
/** For what reaches the dragon only while it is down: the burning ground, the squad. */
export const ON_THE_GROUND = { groundOnly: true } as const;

/** The mobs, and the dragon beside them while it fights. One array, filled anew at each call: use it before the next. */
export function bossTargets(mobs: readonly Mob[], rec = bossCombat, { groundOnly = false }: { readonly groundOnly?: boolean } = {}): readonly Target[] {
  if (!fighting(rec) || (groundOnly && rec.airborne)) return mobs;
  _targets.length = 0;
  for (let i = 0; i < mobs.length; i++) _targets.push(mobs[i]);
  _targets.push(rec);
  return _targets;
}

/** A heavy on a staggered dragon holds it staggered, and the third in a row knocks it down. One takes 700 ms to charge, so it is the holding that
 *  makes three possible; a stagger that ran out begins the count again. */
export function registerBossHeavy(rec: BossCombat, now: number): 'ignored' | 'chained' | 'knockdown' {
  if (rec.knockdownUntil > now) return 'ignored';
  if (!(rec.staggerUntil > now)) { rec.heavyChain = 0; return 'ignored'; }
  rec.heavyChain += 1;
  rec.staggerUntil = Math.max(rec.staggerUntil, now + STAGGER_MS);
  if (rec.heavyChain >= KNOCKDOWN_HEAVIES) {
    rec.knockdownUntil = now + KNOCKDOWN_MS;
    rec.staggerUntil = Math.max(rec.staggerUntil, rec.knockdownUntil);
    rec.immuneUntil = rec.knockdownUntil + RECOVER_IMMUNE_MS;
    rec.heavyChain = 0;
    return 'knockdown';
  }
  return 'chained';
}

/** Does a sweep of the blade reach it: its head, chest or hips, for the body is longer than the swing. */
export function bossHitByCone(rec: BossCombat, origin: Point, dir: Point, range: number, angleRad: number) {
  for (const p of rec.hitPoints) if (isPointInCone(origin, dir, p, range, angleRad)) return true;
  return false;
}

/** The damage it takes: the player's own is a riposte while it is staggered, as on a mob. */
export function bossDamage(amount: number, source: DamageSource, rec: BossCombat, now: number) {
  return isPlayerSource(source) ? riposteDamage(amount, rec, now) : amount;
}
