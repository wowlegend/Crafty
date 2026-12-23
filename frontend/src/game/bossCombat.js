// bossCombat.js — the Shadow Dragon's one combat record, in the boot chunk (DECISIONS 2026-10-30 items 123-125).
//
// The dragon's code is a lazy chunk (render/dragonLoader.js), but the dodge start (Components.jsx), the melee cone,
// damageBoss (world/bossSystem.js) and the systems that hit mobs must read the dragon before that chunk has ever
// loaded. So the record lives here, duck-typed like a mob (id, passive, health, position, windupUntil, staggerUntil),
// and the move machine (game/dragonMoves.js) MUTATES it, as applyPerfectDodge mutates mobs: one source of truth, so a
// perfect dodge that zeroes windupUntil between frames is the cancel. Read transiently; React never subscribes to it.
import { STAGGER_MS, riposteDamage } from './perfectDodge.js';
import { isPlayerSource } from '../combat/damageSource.js';
import { isPointInCone } from '../combat/cone.js';
import { worldNow } from './worldClock.js';
import { players } from '../net/players.ts';

/** The dragon's id wherever an entity id is expected (CombatSystem.damageMob routes it to damageBoss). */
export const BOSS_TARGET_ID = 'shadow-dragon';
/** How far the dragon's body reaches from its centre, for the hit tests that treat a mob as a point (its torso is
 *  3 x 2 x 4 m, render/BossEntity.jsx). */
export const BOSS_BODY_RADIUS = 1.6;
/** Heavies that must land inside one chained stagger to knock it down, how long it stays down, and how long it then
 *  cannot be staggered (no stunlock). */
export const KNOCKDOWN_HEAVIES = 3;
export const KNOCKDOWN_MS = 3000;
export const RECOVER_IMMUNE_MS = 4000;

const point = () => ({ x: 0, y: 0, z: 0 });

/** A clean record: no fight, no move, nothing staggered. */
export function createBossCombat() {
  return {
    id: BOSS_TARGET_ID,
    active: false,
    passive: false,
    health: 0,
    bodyRadius: BOSS_BODY_RADIUS,
    // Higher over its ground than a ground fighter reaches (render/BossEntity.jsx writes it every frame).
    airborne: false,
    position: point(),
    yaw: 0,
    // Head, chest, hips: where the melee cone looks for it.
    hitPoints: [point(), point(), point()],
    move: null,
    // Parryable windups only (the perfect dodge reads it); every other windup is castUntil.
    windupUntil: 0,
    castUntil: 0,
    // What the current windup committed to (game/dragonMoves.js windUp): the feet it aims at and the heading to them.
    aimX: 0,
    aimY: 0,
    aimZ: 0,
    aimHeading: 0,
    // And where it stood as it began.
    fromX: 0,
    fromY: 0,
    fromZ: 0,
    staggerUntil: 0,
    knockdownUntil: 0,
    immuneUntil: 0,
    heavyChain: 0,
    cooldowns: {},
    // Where the machine is (game/dragonMoves.js): its stance and when it leaves it, its place in the sky's programme, the
    // world ms it may next move at, a strike that lasts and whether it has hit, and whether a phase has just broken.
    stance: 'sky',
    stanceUntil: 0,
    step: 0,
    nextAt: 0,
    moveFrom: 0,
    strike: null,
    strikeUntil: 0,
    struck: false,
    bites: 0,
    closeSince: 0,
    unreachedSince: 0,
    enraged: false,
    // How near its balance is to breaking, 0 to 1 (strainBoss), and the world ms it last took strain.
    strain: 0,
    strainAt: 0,
    // The world ms the killing blow landed while the slain dragon collapses (render/BossEntity.jsx), 0 otherwise: the
    // death clip's clock.
    dyingAt: 0,
    // The look's other clocks (the dragon's clips): the move whose windup last resolved and the world ms it did, the
    // breath, bite or roar going off; and the world ms the dragon last took damage, its flinch.
    released: null,
    releasedAt: 0,
    hitAt: 0,
    // A test seam: the flight takes no step while it is set, so a planted move resolves at a known distance.
    pinned: false,
  };
}

/** Put `rec` back to createBossCombat()'s values IN PLACE, so every reader that holds it sees the reset. */
export function resetBossCombat(rec) {
  const fresh = createBossCombat();
  for (const k of Object.keys(fresh)) {
    if (k === 'position') Object.assign(rec.position, fresh.position);
    else if (k === 'hitPoints') rec.hitPoints.forEach((p, i) => Object.assign(p, fresh.hitPoints[i] ?? point()));
    else rec[k] = fresh[k];
  }
  return rec;
}

/** The game's record: render/BossEntity.jsx writes it every frame of a fight and resets it when it unmounts. */
export const bossCombat = createBossCombat();

/** Where it woke, its lair in play (world/bossSystem.js wakeAt), and how far from there it fights: a player who has gone
 *  further, or has fallen, is not followed. `y` is below any ground: over the den it flies at the land's own height. */
export const den = { x: 0, y: -Infinity, z: 0 };
export const FIGHT_M = 100;

/** The living player it fights: of those within FIGHT_M of its den, the nearest to (x, z). Null when nobody is there, or
 *  nobody whose page is in sight. */
export function dragonPrey(x = den.x, z = den.z) {
  let prey = null, near = Infinity;
  for (const p of players()) {
    if (!p.alive || p.away || Math.hypot(p.x - den.x, p.z - den.z) > FIGHT_M) continue;
    const d = Math.hypot(p.x - x, p.z - z);
    if (d < near) { near = d; prey = p; }
  }
  return prey;
}

const fighting = (rec) => rec.active && rec.health > 0;

/** The perfect dodge's targets: `mobs`, with the dragon appended while it fights and is not immune to a stagger. A new
 *  array, built only at a dodge's start. */
export function withBossTarget(mobs, rec = bossCombat, now = worldNow()) {
  if (!fighting(rec) || now < rec.immuneUntil) return mobs;
  return [...mobs, rec];
}

/** What a blow's damage is divided by to come off its health. The fight is as long as this is high: a level 6 player with an
 *  iron sword wins in about a minute and a half. */
export const BOSS_HIDE = 7.7;
/** Its balance: this share of its health in blows brings it down for BREAK_MS; a blow into a move winding up counts
 *  COUNTER times. Left alone it steadies, and after a fall it holds for a while. */
export const STRAIN_SHARE = 0.07;
export const BREAK_MS = 4600;
const COUNTER = 1.7;
const STEADY_AFTER_MS = 3500, STEADY_PER_S = 0.06, HOLDS_MS = 3500;

/** The strain left at `now`: what the bar shows (ui/BossHealthBar.jsx). */
export function strainNow(rec, now) {
  return Math.max(0, rec.strain - Math.max(0, now - rec.strainAt - STEADY_AFTER_MS) / 1000 * STEADY_PER_S);
}

/** A blow worth `share` of its health lands on it: true when that breaks its balance and it comes down. */
export function strainBoss(rec, share, now) {
  if (rec.staggerUntil > now || rec.knockdownUntil > now || now < rec.strainAt || rec.move === 'rage' || rec.enraged) return false;
  rec.strain = strainNow(rec, now) + (share / STRAIN_SHARE) * (rec.move ? COUNTER : 1);
  rec.strainAt = now;
  if (rec.strain < 1) return false;
  rec.strain = 0;
  rec.staggerUntil = now + BREAK_MS;
  rec.strainAt = rec.staggerUntil + HOLDS_MS;
  return true;
}

const _targets = [];
/** bossTargets' options for the systems that reach the dragon only while it is down (zones, the squad, its skills). */
export const ON_THE_GROUND = Object.freeze({ groundOnly: true });

/**
 * The systems that hit mobs (hurl and its slam, the element zones, the squad) read the dragon beside them: `mobs` with
 * the record appended while it fights. One module array, refilled per call, so a 15 Hz tick allocates nothing; a caller
 * uses it before the next call. `groundOnly`: zones paint the ground and allies fight on foot, so they reach the dragon
 * only when it is not airborne.
 */
export function bossTargets(mobs, rec = bossCombat, { groundOnly = false } = {}) {
  if (!fighting(rec) || (groundOnly && rec.airborne)) return mobs;
  _targets.length = 0;
  for (let i = 0; i < mobs.length; i++) _targets.push(mobs[i]);
  _targets.push(rec);
  return _targets;
}

/**
 * A heavy that lands on the dragon: on a staggered dragon it chains, refreshing the stagger to STAGGER_MS, and the
 * KNOCKDOWN_HEAVIES-th knocks it down for KNOCKDOWN_MS (the stagger held as long, so the riposte applies), then it is
 * immune to a stagger for RECOVER_IMMUNE_MS. A heavy cannot be thrown sooner than 700 ms after its press
 * (game/heavyAttack.js), so three inside one 1400 ms stagger is impossible; the refresh is what makes a rhythm of about
 * one a second reach the knockdown, and a lapsed stagger resets the chain.
 */
export function registerBossHeavy(rec, now) {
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

/** Does a melee cone reach the dragon? Its head, chest or hips (the body is longer than the swing), else its centre
 *  while no hit points are written. */
export function bossHitByCone(rec, origin, dir, range, angleRad) {
  if (rec.hitPoints.length === 0) return isPointInCone(origin, dir, rec.position, range, angleRad);
  for (const p of rec.hitPoints) if (isPointInCone(origin, dir, p, range, angleRad)) return true;
  return false;
}

/** The damage the dragon takes: the riposte multiplier on the player's damage while it is staggered, as a mob's
 *  (systems/CombatSystem.jsx); an ally's or a hazard's hit is never a riposte. */
export function bossDamage(amount, source, rec, now) {
  return isPlayerSource(source) ? riposteDamage(amount, rec, now) : amount;
}

// A spell projectile reaches the flying dragon anywhere this close to its centre: the body, the wings' sweep and some
// grace, since a bolt is aimed at a target that moves in the air.
export const SPELL_DRAGON_REACH = 6.0;

/**
 * A spell projectile at `at` against the dragon at `bossPos` ([x, y, z], or null while none is up). Out of reach it does
 * nothing and returns false. In reach it returns true and, once the store's `damageBoss` is wired, deals the spell's
 * damage and, for a spell that burns, sets the dragon burning through `burn(BOSS_TARGET_ID, duration, dps)`: the burn's
 * ticks reach the dragon through damageMob, as a mob's do (systems/CombatSystem.jsx).
 */
export function spellOnDragon(at, bossPos, damage, secondary, { damageBoss, burn }) {
  if (!bossPos) return false;
  const dx = at.x - bossPos[0], dy = at.y - bossPos[1], dz = at.z - bossPos[2];
  if (dx * dx + dy * dy + dz * dz >= SPELL_DRAGON_REACH * SPELL_DRAGON_REACH) return false;
  if (damageBoss) {
    damageBoss(damage);
    if (secondary?.type === 'burn') burn(BOSS_TARGET_ID, secondary.duration, secondary.damagePerSecond);
  }
  return true;
}
