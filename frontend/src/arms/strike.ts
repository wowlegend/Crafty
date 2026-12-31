// strike.ts: a melee blow landing: whom it reaches, how hard, how far it throws them, and what the weapon's art adds. The player's own blade is timed
// and met by fight/ (arms/bladeBooks.ts); from a saddle, in the water and in a beast's body player/swing.ts says when, and a light swing is a cone of
// the weapon's reach and arc. Every blow goes through GameMethods.damageMob or the store's damageBoss, so the hitstop, the sparks, the kill and its
// rewards are those of every other hit.
import type { Runs } from '../fight/hero.ts';
import { playerFight } from '../fight/playerFight.ts';
import { showNumber } from '../fight/numbers.ts';
import { FLIES } from '../fight/charge.ts';
import { thud } from '../fight/thuds.ts';
import { fightLine } from '../audio/fightLine.ts';
import * as THREE from 'three';
import type { RapierRigidBody } from '@react-three/rapier';
import type { EntityId, Mob } from '../ecs/entity.ts';
import type { GameState } from '../store/gameState.ts';
import type { Point } from '../types/place.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { GameMethods, type DamageKind, type DamageSource } from '../GameMethods.ts';
import { isPlayersBlow } from '../combat/damageSource.ts';
import { swingOrigin } from '../combat/swingOrigin.ts';
import { isPointInCone } from '../combat/cone.ts';
import { isHostile } from '../combat/targeting.ts';
import { bossTierStats } from '../game/bossTier.ts';
import { bossCombat, bossHitByCone, registerBossHeavy, BOSS_TARGET_ID } from '../game/bossCombat.ts';
import { HITSTOP } from '../game/trauma.ts';
import { worldNow } from '../game/worldClock.ts';
import { FROST, type Art, type Heavy, type Moves, type Shape } from '../game/weapons.ts';
import { blowLands, feetOf } from '../combat/blowPath.ts';
import { wornPower } from '../game/relics.ts';
import { freezeMob } from '../game/frost.ts';
import { GREAT, rings } from '../game/spellRings.ts';
import { EVENTS, emit } from '../game/eventBus.ts';
import type { Blow } from '../powers/runes/kit.ts';
import { leadsWorld, net } from '../net/role.ts';
import { mobsQuery } from '../ecs/world.ts';
import { CHILD, ownChild } from '../game/heroes.ts';
import { reached, reachesMob, reachesDragon, dragonOnLine, launch, lightning, show, strikeLater } from './armsWorld.ts';
import { bodyRadius, slideMob } from '../game/mobSlide.ts';

/** How far a blow of shove 1 slides a man-sized monster, metres. */
const SHOVE_M = 0.42;
/** Everfrost's charge: what a blow that lands adds, and how long it takes to fill by itself (arms/ArmsVfx.tsx). */
const FROST_A_HIT = 0.12;
export const FROST_FILL_S = 45;
/** The fire in Emberbrand's last cut, in sparks: a brute takes three and a captain five before they burn (powers/elements.ts yields), and its card says that this cut sets them on fire. */
const EMBER = 5;

const _from = new THREE.Vector3();
const _look = new THREE.Vector3();
const _flat = new THREE.Vector3();
const _at = new THREE.Vector3();
/** `_flat` is the way the hero has turned, and not the look. */
let turned = false;

/** One blow of a swing. */
export interface Strike {
  moves: Moves;
  /** The step of the string it is; a heavy's own is `heavy`. */
  shape: Shape;
  heavy: Heavy | null;
  /** The damage before the step's or the heavy's own part. */
  dealt: number;
  isCrit: boolean;
  sparkType: DamageKind;
  /** The last blow of its swing: only a flurry has more than one. */
  last: boolean;
  /** Told of each monster it struck, for a blow no blade lands (fight/playerFight.ts). */
  felt?: (e: Mob, from: { x: number; z: number }) => void;
  /** Of all that one swing of the player's own blade meets, this is the first: lightning leaps on from there, once. */
  first?: boolean;
  /** It struck something with Everfrost, which charges. */
  frost?: boolean;
  /** Which of the string's cuts it is, from 1, where the shape doesn't say. */
  step?: number;
  /** How it leans, where the blade's own path is known (fight/contact.ts slantOf). */
  slant?: number;
  /** The blow as the powers know it, while an axe is out with it. */
  power?: Blow;
}
/** From where it is thrown. `wallAt`: how far something may fly that way before it meets a wall. `way`: the body yaw it goes along, where
 *  that is not where the camera looks: a hero seen from behind has turned to whom they strike. */
export interface Stance { camera: THREE.Camera; body: RapierRigidBody | null; wallAt(dir: Point, reach: number): number; way?: number }
interface Shove { shove: number; staggerMs: number; big: boolean; from: { x: number; z: number }; toss?: number; /** An axe on its way home: the powers' blow was over where it turned. */ home?: boolean }

const slow = (e: Mob, mult: number, ms: number) => {
  const now = worldNow();
  if ((e.spellSlowUntil ?? 0) > now && (e.spellSlowMult ?? 1) < mult) return;
  e.spellSlowMult = mult;
  e.spellSlowUntil = now + ms;
};
export const stagger = (e: Mob, ms: number) => {
  e.staggerUntil = Math.max(e.staggerUntil || 0, worldNow() + ms);
  e.windupUntil = 0;
};

/** What the weapon's art does to one monster it struck. `big`: the string's last blow or a heavy. */
function artOnHit(s: Strike, e: Mob, damage: number, big: boolean) {
  if (!isHostile(e) && e.health > 0) return;
  switch (s.moves.art) {
    case 'snare': if (big) slow(e, 0.25, 2500); break;
    case 'chill': slow(e, 0.45, 2200); break;
    case 'freeze': slow(e, 0.5, 1600); break;
    case 'burn': if (big && e.health > 0) GameMethods.burnMob?.(e, EMBER); break;
  }
}

/** The blow against this monster: what the weapon's art makes of who it is. */
function artDamage(art: Art | null, e: Pick<Mob, 'health' | 'maxHealth' | 'elite'>, damage: number) {
  if (art === 'execute' && e.health < e.maxHealth * 0.4) return Math.round(damage * 1.6);
  if (art === 'sunder' && (e.elite || e.maxHealth >= 150)) return Math.round(damage * 1.35);
  return damage;
}

/** Lightning from monster to monster, each jump a little weaker, and none through a wall. */
function chain(from: Mob, damage: number, hit: Set<number>) {
  const { getMobFloor } = useGameStore.getState();
  let at: Point = from.position;
  let hurt = damage * 0.6;
  for (let i = 0; i < 4; i++) {
    let next: Mob | null = null;
    let best = 9;
    for (const e of mobsQuery.entities) {
      if (hit.has(e.id) || !isHostile(e)) continue;
      const d = Math.hypot(e.position.x - at.x, e.position.z - at.z);
      if (d < best && blowLands(getMobFloor, at, at.y - 0.5, e.position, feetOf(e))) { best = d; next = e; }
    }
    if (!next) return;
    hit.add(next.id);
    lightning({ x: at.x, y: at.y + 0.5, z: at.z }, { x: next.position.x, y: next.position.y + 0.4, z: next.position.z }, 1.1);
    GameMethods.damageMob?.(next.id, Math.round(hurt), 'lightning', 'player-dot');
    stagger(next, 350);
    at = next.position;
    hurt *= 0.85;
  }
}

/** The dragon takes `damage` from the player, and its number shows. A friend's count of its health is behind: they see what they dealt. */
export function hurtDragon(damage: number, type: DamageKind, source: DamageSource = 'player') {
  const { bossActive, bossHealth, damageBoss } = useGameStore.getState(), own = isPlayersBlow(source);
  if (ownChild()) damage = Math.max(1, Math.round(damage * CHILD.deals));
  damageBoss?.(damage, source);
  if (leadsWorld() ? useGameStore.getState().bossHealth < bossHealth : bossActive && bossHealth > 0) showNumber(bossCombat, damage, { type, big: own && damage >= 40, small: !own });
}

/** Everything frozen: a full charge of Everfrost. */
function nova(s: Strike, store: GameState) {
  const f = s.moves.giant ? FROST.giant : FROST.plain;
  const now = worldNow();
  const { x, y, z } = _from;
  for (const e of reached(x, y, z, f.radius, 8)) freezeMob(e, now, f.holdMs, true);
  if (dragonOnLine(x, y, z, 0, 0, 0, f.radius) && reachesDragon(store.getMobFloor, _from)) {
    // A dragon is too hot to freeze: it takes a blow and loses its footing.
    hurtDragon(Math.round(s.dealt * (s.moves.giant ? 5 : 3)), 'iceball');
    if (now >= bossCombat.immuneUntil) bossCombat.staggerUntil = Math.max(bossCombat.staggerUntil || 0, now + 1600);
  }
  show('nova', 1100, { x, y: y - 0.9, z, r: f.radius });
  store.setFrostCharge(0);
  store.playSpatialSound?.('freeze', [x, y, z], 1.4, 60);
  store.playSpatialSound?.('freezeShatter', [x, y, z], 0.8, 60);
  store.triggerCameraShake?.(1.8);
  store.triggerBloomSpike?.(160);
  store.triggerHitstop?.(HITSTOP.crit * (store.juiceIntensity ?? 1));
  emit(EVENTS.frostNova, x, z, f.radius, s.moves.giant);
}

/** The Echo Bell (game/relics.ts): a heavy lands once more on what it struck. */
function echo(s: Strike, id: EntityId, damage: number) {
  if (!s.heavy) return;
  const share = wornPower(useGameStore.getState(), 'echo');
  if (share) strikeLater(id, Math.round(damage * share / 100), 420, 'arcane', 'player-dot');
}
/** It is seen and heard again too, once a blow, about where the player struck from. */
export function echoRings(s: Strike) {
  if (!s.heavy || s.last === false || !wornPower(useGameStore.getState(), 'echo')) return;
  const { x, y, z } = _from;
  setTimeout(() => { show('quake', 420, { x, y: y - 0.8, z, r: 5.5, color: '#D9B8FF', seed: 0.2 }); useGameStore.getState().playSpatialSound?.('tideBell', [x, y, z], 1.5, 25); }, 400);
}

/** The dragon takes a blow of the player's blade: its damage, the weapon's art, and the heavy that brings a reeling one down
 *  (game/bossCombat.ts registerBossHeavy). Says what it dealt, or nothing where there is no dragon. */
function cutDragon(s: Strike, store: GameState, base: number, heavy: boolean) {
  const bp = store.getBossPosition?.();
  if (!bp || !store.damageBoss) return 0;
  const damage = artDamage(s.moves.art, { health: store.bossHealth, maxHealth: bossTierStats(store.bossTier || 0).health }, base);
  hurtDragon(damage, s.sparkType);
  if (heavy) GameMethods.powers?.onDragon();
  echo(s, BOSS_TARGET_ID, damage);
  if (heavy && registerBossHeavy(bossCombat, worldNow()) === 'knockdown') {
    store.triggerHitstop?.(HITSTOP.crit * (store.juiceIntensity ?? 1));
    store.playSpatialSound?.('slam', bp, 0.8, 30);
  }
  return damage;
}

/** And of anything else of theirs, that came from `from`: it lands on the nearest of its body. */
function hitDragon(s: Strike, store: GameState, base: number, heavy: boolean, from: Point = _from) {
  const damage = cutDragon(s, store, base, heavy), bp = store.getBossPosition?.();
  if (!damage || !bp) return false;
  let at: Point = { x: bp[0], y: bp[1] + 0.8, z: bp[2] }, least = Infinity;
  for (const p of bossCombat.hitPoints) { const d = Math.hypot(p.x - from.x, p.y - from.y, p.z - from.z); if (d < least) { least = d; at = p; } }
  playerFight.ours.feltByGreat({ x: at.x, y: at.y, z: at.z }, from, heavy ? 5 : 3);
  return true;
}

/** One monster takes one blow. */
function hitMob(s: Strike, e: Mob, base: number, { shove, staggerMs, big, from, toss = 0, home }: Shove) {
  const damage = artDamage(s.moves.art, e, base);
  echo(s, e.id, damage);
  const hostile = isHostile(e);
  const way = { x: e.position.x - from.x, z: e.position.z - from.z };
  if (!home) GameMethods.powers?.meets(e, way, s.power);
  if (!GameMethods.damageMob?.(e.id, damage, s.sparkType, s.felt ? 'player-blade' : 'player')) return;
  GameMethods.powers?.met(e, way, s.power);
  s.felt?.(e, from);
  if (s.sparkType !== 'physical') fightLine.hear?.strikes(e.type, [e.position.x, e.position.y + 0.8, e.position.z], !(e.health > 0)); // a beast's: what sounds a blade's own blow does not know it by its element (systems/CombatSystem.tsx)
  if (hostile && s.moves.art === 'freeze') s.frost = true;
  artOnHit(s, e, damage, big);
  if (staggerMs && e.health > 0) stagger(e, staggerMs);
  const dx = e.position.x - from.x;
  const dz = e.position.z - from.z;
  if (!e.gripped) slideMob(e, dx, dz, shove * SHOVE_M, worldNow(), toss); // one that hangs or flies is powers/bodies.ts's to move
}

/** What a blow covers: a cone ahead, a straight line, or a ring round a point. */
type Cover = { kind: 'cone'; reach: number; arcRad: number } | { kind: 'line'; reach: number; width: number } | { kind: 'ring'; x: number; z: number; radius: number };

/** Whom it reaches from the player's chest, with no wall in the way, and whether the dragon is among it. */
function inReach(r: Cover): { mobs: Mob[]; dragon: boolean } {
  const store = useGameStore.getState();
  const clear = (e: Mob) => reachesMob(store.getMobFloor, _from, e);
  if (r.kind === 'line') {
    const mobs: Mob[] = [];
    for (const e of reached(_from.x, _from.y - 0.4, _from.z, r.reach)) {
      const dx = e.position.x - _from.x, dz = e.position.z - _from.z;
      const along = dx * _flat.x + dz * _flat.z;
      if (along > 0 && Math.abs(dx * _flat.z - dz * _flat.x) <= r.width / 2 + bodyRadius(e) && clear(e)) mobs.push(e);
    }
    return { mobs, dragon: dragonOnLine(_from.x, _from.y, _from.z, _flat.x, _flat.z, r.reach, r.width / 2) && reachesDragon(store.getMobFloor, _from) };
  }
  if (r.kind === 'ring') {
    return { mobs: [...reached(r.x, _from.y - 0.4, r.z, r.radius)].filter(clear), dragon: dragonOnLine(r.x, _from.y, r.z, 0, 0, 0, r.radius) && reachesDragon(store.getMobFloor, _from) };
  }
  const mobs = GameMethods.checkMobsInMeleeCone?.(_from, _flat, r.reach, r.arcRad) || [];
  const bp = store.bossActive && store.getBossPosition?.();
  const dragon = !!bp && reachesDragon(store.getMobFloor, _from) && (bossCombat.active ? bossHitByCone(bossCombat, _from, _flat, r.reach, r.arcRad)
    : isPointInCone(_from, _flat, { x: bp[0], y: bp[1], z: bp[2] }, r.reach, r.arcRad));
  return { mobs, dragon };
}

/** A friend in a friendly battle stands no further off than this (net/duel.ts REACH). */
const FRIEND_M = 7.4;

/**
 * What a swing reaches that is no monster, once a blow, and whether it did: a mission's bells and the power a heavy becomes
 * once it is won (missions/missions.ts), and a friend in a friendly battle (net/duelRun.ts), who is tried against a cone: a
 * line is a narrow one there, a ring a near one.
 */
function reachesMore(s: Strike, wallAt: Stance['wallAt']): boolean {
  const h = s.heavy;
  let landed = !!GameMethods.mission?.swing(_from, _look, !!h, wallAt, turned ? _flat : undefined);
  if (!s.last || !net.swing) return landed;
  const [reach, arc] = !h ? [s.moves.reach, s.shape.arcRad] : h.kind === 'quake' ? [h.ahead + h.radius, 1.8]
    : h.kind === 'skewer' || h.kind === 'throw' ? [h.reach, 0.5] : [h.reach, h.arcRad];
  if (net.swing(_from, _flat, Math.min(FRIEND_M, reach), arc, h ? 'heavy' : s.shape.finisher ? 'finisher' : 'light')) landed = true;
  return landed;
}

/** How far a giant's blade goes, metres; and the first of a mission's own things on its way, as high as its knees or its chest. */
const GIANT_M = 9;
function giantRings(heavy: boolean, far: number) {
  for (let m = 1; m <= far; m += 0.8) for (const up of [0, 1.8, 3.6]) if (rings({ x: _from.x + _flat.x * m, y: _from.y + up, z: _from.z + _flat.z * m }, heavy ? GREAT : 1)) return;
}

/** Where the body stands and which way the blow goes: the way the view looks, or the hero has turned. */
function takeStance({ camera, way }: Stance, body: NonNullable<Stance['body']>) {
  swingOrigin(body.translation(), _from);
  camera.getWorldDirection(_look);
  turned = way !== undefined;
  if (way !== undefined) _flat.set(Math.sin(way), 0, Math.cos(way)); else _flat.set(_look.x, 0, _look.z).normalize();
}

/** What became of a blow: a power took it for its own, or it met something, or nothing. */
export type Landing = 'taken' | 'met' | 'missed';

/**
 * Land blow `s` now, from where the body stands, the way the view looks or the hero has turned. `noMonsters`: the player's own blade goes through those
 * itself (bladeMeets), and the powers are told that the blow is over when it has.
 */
export function landStrike(s: Strike, stance: Stance, noMonsters = false): Landing {
  const { body, wallAt } = stance;
  if (!body) return 'missed';
  const store = useGameStore.getState();
  const juice = store.juiceIntensity ?? 1;
  takeStance(stance, body);
  if (!noMonsters) GameMethods.strikeCrates?.(_from.x, _from.z, Math.atan2(_flat.x, _flat.z)); // a beast's blow, a rider's or a swimmer's; the hero's own blade has asked (fight/edge.ts)
  const h = s.heavy;
  const power = { heavy: !!h && s.last !== false, finisher: !h && s.shape.finisher, step: h ? 0 : s.step ?? s.moves.shapes.lastIndexOf(s.shape), slant: s.slant, moves: s.moves, from: _from.clone(), dir: _flat.clone() };
  if (GameMethods.powers?.down(power)) {
    // It is a blow still to a bell, a crust or a knight's guard, whatever became of it; and a giant's arm is long.
    if (!reachesMore(s, wallAt) && GameMethods.powers.body() === 'giant') giantRings(!!h, wallAt(_flat, GIANT_M));
    return 'taken';
  }
  const damage = Math.round(s.dealt * (h ? h.mult : s.shape.damageMult));
  const big = !!h || s.shape.finisher;
  let landed = false;

  if (h?.kind === 'throw') {
    aim(h.reach);
    const reach = wallAt(_flat, h.reach);
    // The blow is over where the axe turns back; what it does to each it meets goes on until it is in the hand.
    s.power = power;
    launch({
      kind: 'axe', x: _from.x, y: _from.y, z: _from.z, dx: _flat.x, dz: _flat.z, reach, speed: FLIES, width: h.width, giant: s.moves.giant, weapon: s.moves.name,
      onHit: (e, f) => { if (!landed) echoRings(s); landed = true; if (e) hitMob(s, e, damage, { shove: h.shove, staggerMs: h.staggerMs, big: true, from: f, home: f.back }); else hitDragon(s, useGameStore.getState(), damage, !f.back, f); },
      home: ({ x, y, z }) => { useGameStore.getState().playSpatialSound?.('pickup', [x, y, z], 0.6, 12); useGameStore.getState().triggerCameraShake?.(0.35); },
      onTurn: () => GameMethods.powers?.done(landed, power),
    });
    store.playSpatialSound?.('hurl', [_from.x, _from.y, _from.z], 1, 20);
    if (reachesMore(s, wallAt)) landed = true;
    return 'missed'; // it is on its way
  }

  let found: ReturnType<typeof inReach>;
  let from = _from;
  if (h?.kind === 'skewer') {
    found = inReach({ kind: 'line', reach: h.reach, width: h.width });
    if (!noMonsters) show('thrust', 240, { x: _from.x, y: _from.y - 0.1, z: _from.z, dx: _flat.x, dz: _flat.z, r: h.reach, color: trailOf(s) });
  } else if (h?.kind === 'quake') {
    _at.copy(_flat).multiplyScalar(h.ahead).add(_from);
    const radius = quakeOf(s, h.radius);
    found = inReach({ kind: 'ring', x: _at.x, z: _at.z, radius });
    from = _at;
    if (!noMonsters) { showQuake(s, _at.x, _from.y - 1.2, _at.z, radius); store.triggerCameraShake?.(1.7); }
  } else {
    found = inReach({ kind: 'cone', reach: h ? h.reach : s.moves.reach, arcRad: h ? h.arcRad : s.shape.arcRad });
    if (h?.kind === 'whirl' && !noMonsters) show('whirl', 420, { x: _from.x, y: _from.y - 0.35, z: _from.z, r: h.reach, color: trailOf(s) });
  }

  const blow: Shove = h
    ? { shove: h.shove, staggerMs: h.kind === 'flurry' && !s.last ? 0 : h.staggerMs, big, from, toss: s.moves.art === 'upheaval' ? 2.6 : h.kind === 'quake' ? 1.1 : 0 }
    : { shove: s.shape.shoveMult, staggerMs: s.moves.staggerMs, big, from };
  // A heavy's ring goes out before its blow falls: the Toll cracks a guardian's crust, and the same swing cuts what is under it.
  if (h && reachesMore(s, wallAt)) landed = true;
  // A copy: a blow can shatter one and its shards break the next.
  const mobs = noMonsters ? [] : [...found.mobs];
  for (const e of mobs) {
    if (e.health <= 0) continue; // the Toll, or a shard, got there first
    hitMob(s, e, damage, blow);
    landed = true;
  }
  // On the ground the blade meets it limb by limb (bladeOnDragon); one in the air is struck as it goes by.
  if (found.dragon && !(noMonsters && bossCombat.active && !bossCombat.airborne) && hitDragon(s, store, damage, !!h && (h.kind !== 'flurry' || s.last))) landed = true;
  if (s.frost) store.setFrostCharge(Math.min(1, (store.frostCharge || 0) + FROST_A_HIT * (h ? 1.5 : 1)));

  // The arts that reach past the blow.
  if (big && s.moves.art === 'chain' && mobs[0]) chain(mobs[0], damage, new Set(mobs.map((e) => e.id)));
  if (big && s.moves.art === 'gust') {
    show('gust', 420, { x: _from.x, y: _from.y - 0.5, z: _from.z, dx: _flat.x, dz: _flat.z, r: 8, color: '#D8FFF2' });
    for (const e of inReach({ kind: 'cone', reach: 8, arcRad: 1.9 }).mobs) if (isHostile(e)) slideMob(e, e.position.x - _from.x, e.position.z - _from.z, 3.2, worldNow(), 0.6);
  }
  if (big && s.moves.art === 'sunwave') {
    const wave = Math.round(damage * 0.6);
    launch({
      kind: 'wave', x: _from.x, y: _from.y - 0.2, z: _from.z, dx: _flat.x, dz: _flat.z, reach: wallAt(_flat, s.moves.giant ? 26 : 18), speed: 26,
      width: s.moves.giant ? 3 : 2, giant: s.moves.giant,
      onHit: (e, f) => (e ? hitMob(s, e, wave, { shove: 1.4, staggerMs: 400, big: false, from: f }) : hitDragon(s, useGameStore.getState(), wave, false, f)),
    });
  }
  if (!h && reachesMore(s, wallAt)) landed = true;
  if (!noMonsters) GameMethods.powers?.done(landed);

  if (!landed) return 'missed';
  if (mobs[0] && s.last !== false) GameMethods.blowLanded?.(mobs[0]);
  echoRings(s);
  if (s.isCrit) store.triggerCameraShake?.(1.6);
  if (s.shape.finisher && !h) {
    store.triggerHitstop?.(HITSTOP.heavy * juice);
    store.playSpatialSound?.('slam', [stance.camera.position.x, stance.camera.position.y, stance.camera.position.z], 1, 30);
  }
  return 'met';
}

/** Turns `_flat` a little, to whoever stands nearest the way it goes. */
function aim(reach: number) {
  let least = 0.24, to: Mob | null = null;
  for (const e of mobsQuery.entities as Iterable<Mob>) {
    const dx = e.position.x - _from.x, dz = e.position.z - _from.z, d = Math.hypot(dx, dz);
    if (!isHostile(e) || !(e.health > 0) || d < 0.5 || d > reach) continue;
    const off = Math.acos(Math.min(1, (dx * _flat.x + dz * _flat.z) / d));
    if (off < least) { least = off; to = e; }
  }
  if (to) _flat.set(to.position.x - _from.x, 0, to.position.z - _from.z).normalize();
}

const quakeOf = (s: Strike, radius: number) => radius * (s.moves.art === 'upheaval' ? 1.5 : 1);
function showQuake(s: Strike, x: number, y: number, z: number, r: number) {
  show('quake', 700, { x, y, z, r: r * 0.7, color: '#E8DCC2', seed: Math.random(), bare: true, hot: s.moves.art === 'upheaval' });
  thud({ at: { x, y, z }, weight: 3, rolls: r, hot: s.moves.art === 'upheaval' });
  useGameStore.getState().playSpatialSound?.('slam', [x, y, z], 1.3, 40);
}

/** The blade of a great blow is at the end of its way, at `at` going `way` (`reach`: times as far, for how long it was held): a spear's thrust flies on from its point, and a hammer's quake goes out from where it fell. */
export function bladeRuns(s: Strike, at: Point, way: { x: number; z: number }, soles: number, reach = 1): Runs | null {
  const h = s.heavy;
  if (h?.kind === 'skewer') {
    show('thrust', 240, { x: at.x, y: at.y, z: at.z, dx: way.x, dz: way.z, r: (h.reach - 1.4) * reach, color: trailOf(s) });
    return { ring: false, far: (h.reach - 1) * reach, wide: h.width * reach, share: 0.8, toss: 0 };
  }
  if (h?.kind !== 'quake') return null;
  const far = quakeOf(s, h.radius) * reach, floor = useGameStore.getState().getMobFloor?.(at.x, at.z, soles + 0.6) ?? soles;
  showQuake(s, at.x, Math.abs(floor - soles) < 1.2 ? floor : soles, at.z, far); // a wall there, or a low roof, is no floor
  return { ring: true, far, wide: 0, share: 0.7, toss: s.moves.art === 'upheaval' ? 2.6 : 1.1 };
}

/** The player's own blade met `e` (fight/playerFight.ts): `base` of damage and the weapon's art. Says whether it could be hurt. */
export function bladeMeets(s: Strike, e: Mob, base: number, big: boolean, way: { x: number; z: number }): boolean {
  const damage = artDamage(s.moves.art, e, base), hostile = isHostile(e), store = useGameStore.getState();
  echo(s, e.id, damage);
  GameMethods.powers?.meets(e, way);
  if (!GameMethods.damageMob?.(e.id, damage, s.sparkType, 'player-blade')) return false;
  GameMethods.powers?.met(e, way);
  if (hostile && s.moves.art === 'freeze') store.setFrostCharge(Math.min(1, (store.frostCharge || 0) + FROST_A_HIT * (s.heavy ? 1.5 : 1)));
  artOnHit(s, e, damage, big);
  const ms = s.heavy ? s.heavy.staggerMs : big ? Math.max(500, s.moves.staggerMs) : s.moves.staggerMs;
  if (ms && e.health > 0) stagger(e, ms);
  if (big && s.first && s.moves.art === 'chain') chain(e, damage, new Set([e.id]));
  return true;
}

/** The player's own blade met the dragon. Says whether it could be hurt. */
export function bladeOnDragon(s: Strike, base: number, great: boolean): boolean {
  const store = useGameStore.getState();
  if (!cutDragon(s, store, base, great)) return false;
  if (s.moves.art === 'freeze') store.setFrostCharge(Math.min(1, (store.frostCharge || 0) + FROST_A_HIT * (s.heavy ? 1.5 : 1)));
  return true;
}

/**
 * Once a swing of the player's own blade, as its edge goes live: the dragon, a bell, a friend, and the arts that reach past the blade.
 * 'taken' where nothing is left for the blade: a power took the blow, or the axe has left the hand.
 */
export function bladeSwings(s: Strike, stance: Stance): Landing {
  if (s.heavy?.kind === 'throw') { landStrike(s, stance); return 'taken'; }
  return landStrike(s, stance, true);
}

const trailOf = (s: Strike) => s.moves.trail || '#EAF4FF';

/** Everfrost's charge is full and a heavy was thrown: freeze everything, in place of the cleave. It is a heavy still, to a crusted wall and a great bell;
 *  and its ring goes out first, or it would shatter whom the frost has just taken. */
export function landNova(s: Strike, stance: Stance) {
  if (!stance.body) return;
  takeStance(stance, stance.body);
  GameMethods.mission?.swing(_from, _look, true, stance.wallAt, turned ? _flat : undefined);
  nova(s, useGameStore.getState());
}

/** The blows of one swing, each `at` ms after the press. */
export function blowsOf(s: Strike): { s: Strike; at: number }[] {
  const h = s.heavy;
  if (h?.kind !== 'flurry') return [{ s, at: h ? h.landMs : s.moves.landMs }];
  return Array.from({ length: h.blows }, (_, i) => ({ s: { ...s, last: i === h.blows - 1 }, at: i * h.everyMs }));
}
