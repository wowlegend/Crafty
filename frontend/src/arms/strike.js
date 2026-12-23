// strike.js — a melee blow landing: whom it reaches, how hard, how far it throws them, and what the weapon's art adds.
//
// The controller (Components.jsx) decides that a swing happens and when it lands; this is the landing. A light swing is a
// cone of the weapon's reach and arc (game/weapons.js weaponMoves); a full charge is the weapon's own heavy. Every blow
// goes through GameMethods.damageMob or the store's damageBoss, so the riposte, the hitstop, the sparks, the kill and its
// rewards are the ones every other hit gets.
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore';
import { GameMethods } from '../GameMethods';
import { swingOrigin } from '../combat/swingOrigin.js';
import { isPointInCone } from '../combat/cone.js';
import { isHostile } from '../combat/targeting.js';
import { bossCombat, bossHitByCone, registerBossHeavy } from '../game/bossCombat.js';
import { sparkFor } from '../game/mobHitFx.js';
import { hitstopForHit } from '../game/hitstop.js';
import { HITSTOP } from '../game/trauma.js';
import { worldNow } from '../game/worldClock.js';
import { FROST } from '../game/weapons.js';
import { freezeMob } from '../game/frost.js';
import { slideMob } from '../game/mobSlide.js';
import { EVENTS, emit } from '../game/eventBus.js';
import { net } from '../net/role.js';
import { mobsQuery } from '../ecs/world';
import { reached, dragonOnLine, launch, show, strikeLater, bodyRadius } from './armsWorld.js';

/** How far a blow of shove 1 slides a man-sized monster, metres. */
const SHOVE_M = 0.42;
/** Everfrost's charge: what a blow that lands adds, and how long it takes to fill by itself (arms/ArmsVfx.jsx). */
export const FROST_A_HIT = 0.12;
export const FROST_FILL_S = 45;

const _from = new THREE.Vector3();
const _look = new THREE.Vector3();
const _flat = new THREE.Vector3();
const _at = new THREE.Vector3();

const slow = (e, mult, ms) => {
  if (e.spellSlowUntil > performance.now() && e.spellSlowMult < mult) return;
  e.spellSlowMult = mult;
  e.spellSlowUntil = performance.now() + ms;
};
const stagger = (e, ms) => {
  e.staggerUntil = Math.max(e.staggerUntil || 0, worldNow() + ms);
  e.windupUntil = 0;
};

/** What the weapon's art does to one monster it struck. `big`: the string's last blow or a heavy. */
function artOnHit(s, e, damage, big) {
  if (!isHostile(e) && e.health > 0) return;
  switch (s.moves.art) {
    case 'snare': if (big) slow(e, 0.25, 2500); break;
    case 'chill': slow(e, 0.45, 2200); break;
    case 'freeze': slow(e, 0.5, 1600); break;
    case 'burn': if (big && e.health > 0) GameMethods.burnMob?.(e.id, 4, Math.max(3, Math.round(damage * 0.14))); break;
    case 'leech': {
      if (e.health > 0 || e.passive) break;
      const st = useGameStore.getState();
      st.healPlayer?.(Math.round(st.maxHealth * 0.08));
      break;
    }
  }
}

/** The blow against this monster: what the weapon's art makes of who it is. */
function artDamage(art, e, damage) {
  if (art === 'execute' && e.health < e.maxHealth * 0.4) return Math.round(damage * 1.6);
  if (art === 'sunder' && (e.elite || e.maxHealth >= 150)) return Math.round(damage * 1.35);
  return damage;
}

/** Lightning from monster to monster, each jump a little weaker. */
function chain(from, damage, hit) {
  let at = from.position;
  let hurt = damage * 0.6;
  for (let i = 0; i < 4; i++) {
    let next = null;
    let best = 9;
    for (const e of mobsQuery.entities) {
      if (hit.has(e.id) || !isHostile(e)) continue;
      const d = Math.hypot(e.position.x - at.x, e.position.z - at.z);
      if (d < best) { best = d; next = e; }
    }
    if (!next) return;
    hit.add(next.id);
    show('bolt', 260, { x: at.x, y: at.y + 0.9, z: at.z, tx: next.position.x, ty: next.position.y + 0.9, tz: next.position.z, seed: Math.random() });
    GameMethods.damageMob?.(next.id, Math.round(hurt), 'lightning', 'player-dot', false);
    stagger(next, 350);
    at = next.position;
    hurt *= 0.85;
  }
}

/** Everything frozen: a full charge of Everfrost. */
function nova(s, store) {
  const f = s.moves.giant ? FROST.giant : FROST.plain;
  const now = worldNow();
  const { x, y, z } = _from;
  let n = 0;
  for (const e of reached(x, y, z, f.radius, 8)) if (freezeMob(e, now, f.holdMs)) n++;
  if (dragonOnLine(x, y, z, 0, 0, 0, f.radius)) {
    // A dragon is too hot to freeze: it takes a blow and loses its footing.
    store.damageBoss?.(Math.round(s.dealt * (s.moves.giant ? 5 : 3)));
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
  return n;
}

/** The dragon takes the blow, as a monster does: the freeze, the sound and the sparks at its body. */
function hitDragon(s, store, damage, heavy) {
  const bp = store.getBossPosition?.();
  if (!bp || !store.damageBoss) return false;
  const juice = store.juiceIntensity ?? 1;
  store.damageBoss(damage);
  store.triggerHitstop?.(hitstopForHit(damage, juice));
  // THE HEAVY CHAIN (game/bossCombat.js registerBossHeavy): a heavy on the staggered dragon refreshes the stagger, and
  // the third knocks it down.
  if (heavy && registerBossHeavy(bossCombat, worldNow()) === 'knockdown') {
    store.triggerHitstop?.(HITSTOP.crit * juice);
    store.playSpatialSound?.('slam', bp, 0.8, 30);
  }
  store.playSpatialSound?.('hit:scale', bp, 1, 30);
  if (store.triggerGPUSparks) {
    const { color, count } = sparkFor(s.sparkType, s.isCrit);
    store.triggerGPUSparks(new THREE.Vector3(bp[0], bp[1] + 0.8, bp[2]), color, count, s.sparkType, _look);
  }
  return true;
}

/** One monster takes one blow. */
function hitMob(s, e, base, { shove, staggerMs, big, from, toss = 0 }) {
  const damage = artDamage(s.moves.art, e, base);
  const hostile = isHostile(e);
  if (!GameMethods.damageMob?.(e.id, damage, s.sparkType)) return;
  if (hostile && s.moves.art === 'freeze') s.frost = true;
  artOnHit(s, e, damage, big);
  if (staggerMs && e.health > 0) stagger(e, staggerMs);
  const dx = e.position.x - from.x;
  const dz = e.position.z - from.z;
  slideMob(e, dx, dz, shove * SHOVE_M, worldNow(), toss);
}

/** Whom a cone, a line or a ring reaches, and whether the dragon is among it. */
function inReach(kind, r) {
  if (kind === 'line') {
    const mobs = [];
    for (const e of reached(_from.x, _from.y - 0.4, _from.z, r.reach)) {
      const dx = e.position.x - _from.x, dz = e.position.z - _from.z;
      const along = dx * _flat.x + dz * _flat.z;
      if (along > 0 && Math.abs(dx * _flat.z - dz * _flat.x) <= r.width / 2 + bodyRadius(e)) mobs.push(e);
    }
    return { mobs, dragon: dragonOnLine(_from.x, _from.y, _from.z, _flat.x, _flat.z, r.reach, r.width / 2) };
  }
  if (kind === 'ring') {
    return { mobs: [...reached(r.x, _from.y - 0.4, r.z, r.radius)], dragon: dragonOnLine(r.x, _from.y, r.z, 0, 0, 0, r.radius) };
  }
  const mobs = GameMethods.checkMobsInMeleeCone?.(_from, _flat, r.reach, r.arcRad) || [];
  const store = useGameStore.getState();
  const bp = store.bossActive && store.getBossPosition?.();
  const dragon = !!bp && (bossCombat.active ? bossHitByCone(bossCombat, _from, _flat, r.reach, r.arcRad)
    : isPointInCone(_from, _flat, { x: bp[0], y: bp[1], z: bp[2] }, r.reach, r.arcRad));
  return { mobs, dragon };
}

/**
 * Land blow `s` now, from where the body stands and the view looks.
 *   s: { moves, shape, heavy: moves.heavy | null, dealt, isCrit, sparkType, last }
 *   env: { camera, body, wallAt(dir, reach) }: how far a throw may fly before it meets a wall
 */
export function landStrike(s, { camera, body, wallAt }) {
  if (!body) return;
  const store = useGameStore.getState();
  const juice = store.juiceIntensity ?? 1;
  swingOrigin(body.translation(), _from);
  camera.getWorldDirection(_look);
  _flat.set(_look.x, 0, _look.z).normalize();
  const h = s.heavy;
  const damage = Math.round(s.dealt * (h ? h.mult : s.shape.damageMult));
  const big = !!h || s.shape.finisher;
  let landed = false;

  if (h?.kind === 'throw') {
    const reach = wallAt(_flat, h.reach);
    launch({
      kind: 'axe', x: _from.x, y: _from.y, z: _from.z, dx: _flat.x, dz: _flat.z, reach, speed: 24, width: h.width, giant: s.moves.giant, weapon: s.moves.name,
      onHit: (e, f) => (e ? hitMob(s, e, damage, { shove: h.shove, staggerMs: h.staggerMs, big: true, from: f }) : hitDragon(s, useGameStore.getState(), damage, !f.back)),
    });
    store.playSpatialSound?.('hurl', [_from.x, _from.y, _from.z], 1, 20);
    return;
  }

  let found;
  let from = _from;
  if (h?.kind === 'skewer') {
    found = inReach('line', h);
    show('thrust', 240, { x: _from.x, y: _from.y - 0.1, z: _from.z, dx: _flat.x, dz: _flat.z, r: h.reach, color: trailOf(s) });
  } else if (h?.kind === 'quake') {
    _at.copy(_flat).multiplyScalar(h.ahead).add(_from);
    const radius = h.radius * (s.moves.art === 'upheaval' ? 1.5 : 1);
    found = inReach('ring', { x: _at.x, z: _at.z, radius });
    from = _at;
    show('quake', 700, { x: _at.x, y: _from.y - 1.2, z: _at.z, r: radius, color: s.moves.art === 'upheaval' ? '#FF7A2A' : '#E8DCC2', seed: Math.random() });
    store.playSpatialSound?.('slam', [_at.x, _at.y, _at.z], 1.3, 40);
    store.triggerCameraShake?.(1.7);
  } else {
    found = inReach('cone', h ? h : { reach: s.moves.reach, arcRad: s.shape.arcRad });
    if (h?.kind === 'whirl') show('whirl', 420, { x: _from.x, y: _from.y - 0.35, z: _from.z, r: h.reach, color: trailOf(s) });
  }

  const blow = h
    ? { shove: h.shove, staggerMs: h.kind === 'flurry' && !s.last ? 0 : h.staggerMs, big, from, toss: s.moves.art === 'upheaval' ? 2.6 : h.kind === 'quake' ? 1.1 : 0 }
    : { shove: s.shape.shoveMult, staggerMs: s.moves.staggerMs, big, from };
  // A copy: a blow can shatter one and its shards break the next.
  const mobs = [...found.mobs];
  for (const e of mobs) { hitMob(s, e, damage, blow); landed = true; }
  if (found.dragon && hitDragon(s, store, damage, !!h && (h.kind !== 'flurry' || s.last))) landed = true;
  if (s.frost) store.setFrostCharge(Math.min(1, (store.frostCharge || 0) + FROST_A_HIT * (h ? 1.5 : 1)));

  // The arts that reach past the blow.
  if (big && s.moves.art === 'chain' && mobs[0]) chain(mobs[0], damage, new Set(mobs.map((e) => e.id)));
  if (big && s.moves.art === 'gust') {
    show('gust', 420, { x: _from.x, y: _from.y - 0.5, z: _from.z, dx: _flat.x, dz: _flat.z, r: 8, color: '#D8FFF2' });
    for (const e of inReach('cone', { reach: 8, arcRad: 1.9 }).mobs) if (isHostile(e)) slideMob(e, e.position.x - _from.x, e.position.z - _from.z, 3.2, worldNow(), 0.6);
  }
  if (big && s.moves.art === 'sunwave') {
    const wave = Math.round(damage * 0.6);
    launch({
      kind: 'wave', x: _from.x, y: _from.y - 0.2, z: _from.z, dx: _flat.x, dz: _flat.z, reach: wallAt(_flat, s.moves.giant ? 26 : 18), speed: 26,
      width: s.moves.giant ? 3 : 2, giant: s.moves.giant,
      onHit: (e, f) => (e ? hitMob(s, e, wave, { shove: 1.4, staggerMs: 400, big: false, from: f }) : hitDragon(s, useGameStore.getState(), wave, false)),
    });
  }
  // A mission's bells, and the Toll a heavy becomes once its power is won (missions/missions.js).
  if (GameMethods.mission?.swing(_from, _look, !!h, wallAt)) landed = true;
  // A friend in a friendly battle (net/duelRun.js), once a blow: a line is a narrow cone there, a ring a near one.
  if (s.last && net.swing?.(_from, _flat, Math.min(7.4, h ? h.reach ?? h.ahead + h.radius : s.moves.reach), h ? h.arcRad ?? (h.kind === 'skewer' ? 0.5 : 1.8) : s.shape.arcRad, h ? 'heavy' : s.shape.finisher ? 'finisher' : 'light')) landed = true;

  if (!landed) return;
  if (s.isCrit) store.triggerCameraShake?.(1.6);
  if (s.shape.finisher && !h) {
    store.triggerHitstop?.(HITSTOP.heavy * juice);
    store.playSpatialSound?.('slam', [camera.position.x, camera.position.y, camera.position.z], 1, 30);
  }
}

const trailOf = (s) => s.moves.trail || '#EAF4FF';

/** Everfrost's charge is full and a heavy was thrown: freeze everything, in place of the cleave. */
export function landNova(s, { body }) {
  if (!body) return;
  swingOrigin(body.translation(), _from);
  nova(s, useGameStore.getState());
}

/** The blows of one swing, each `{ s, at }` with `at` ms after the press. */
export function blowsOf(s) {
  const h = s.heavy;
  if (h?.kind !== 'flurry') return [{ s, at: h ? h.landMs : s.moves.landMs }];
  return Array.from({ length: h.blows }, (_, i) => ({ s: { ...s, last: i === h.blows - 1 }, at: i * h.everyMs }));
}

export { strikeLater };
