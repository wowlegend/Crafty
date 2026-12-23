// beastPower.js: what each beast form does that nothing else in the game does. A held attack in a form lets it go:
//   comet  a dash through everything ahead, that burns what it touches and leaves the ground alight
//   bull   a charge that carries what it meets along, and stamps the ground to ice where it ends
//   hawk   up, then down on the monster in view, with a bolt for each of the nearest
//   golem  draws everything about it in, then brings both fists down on them
// The arms' chunk owns it (arms/ArmsVfx.jsx steps it on the world's clock and hands `GameMethods.beastPower` out).
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore';
import { GameMethods } from '../GameMethods';
import { isHostile } from '../combat/targeting.js';
import { worldNow } from '../game/worldClock.js';
import { requestZone } from '../game/elemancerChannel.js';
import { freezeMob } from '../game/frost.js';
import { slideMob } from '../game/mobSlide.js';
import { HITSTOP } from '../game/trauma.js';
import { bossCombat } from '../game/bossCombat.js';
import { reached, dragonOnLine, show } from './armsWorld.js';
import { stagger } from './strike.js';

/** The numbers: `mult` on the form's own blow, `ms` how long the move carries the body, `mps` how fast. */
export const POWERS = Object.freeze({
  fire: Object.freeze({ mult: 1.7, ms: 360, mps: 27, reach: 2.1, spark: 'fireball' }),
  ice: Object.freeze({ mult: 1.1, ms: 640, mps: 15, reach: 2.5, spark: 'iceball', stamp: 5.5, holdMs: 2200 }),
  lightning: Object.freeze({ mult: 1.7, upMs: 430, ms: 720, radius: 4.5, spark: 'lightning', bolts: 5, boltMult: 0.9, far: 16 }),
  arcane: Object.freeze({ mult: 1.6, ms: 520, pull: 9.5, radius: 6.5, spark: 'arcane', staggerMs: 1500 }),
});
/** After one, the next waits this long. */
export const POWER_REST_MS = 1600;

let act = null;
let restUntil = 0;
const _look = new THREE.Vector3();

const place = () => useGameStore.getState().playerRigidBodyRef?.current?.translation?.() ?? null;
const push = (x, y, z) => useGameStore.getState().playerRigidBodyRef?.current?.applyImpulse?.({ x, y, z }, true);
const sound = (name, p, rate = 1) => useGameStore.getState().playSpatialSound?.(name, [p.x, p.y, p.z], rate, 40);

/** Let `form` (an element) go for a blow worth `dealt`. False while the last one rests. */
export function startBeastPower(form, dealt, camera) {
  const power = POWERS[form];
  const p = place();
  const now = worldNow();
  if (!power || !p || act || now < restUntil) return false;
  camera.getWorldDirection(_look);
  const flat = Math.hypot(_look.x, _look.z) || 1;
  act = { form, power, dealt, from: now, dx: _look.x / flat, dz: _look.z / flat, hit: new Set(), next: 0, dragon: false, done: false };
  restUntil = now + power.ms + POWER_REST_MS;
  const s = useGameStore.getState();
  if (form === 'fire' || form === 'ice') {
    push(act.dx * power.mps, form === 'fire' ? 2.5 : 0, act.dz * power.mps);
    sound(form === 'fire' ? 'ignite' : 'roar', p, form === 'fire' ? 0.8 : 1.3);
  } else if (form === 'lightning') {
    push(act.dx * 7, 11, act.dz * 7);
    sound('wingFlap', p, 1.4);
  } else {
    sound('roar', p, 0.7);
    show('whirl', power.ms, { x: p.x, y: p.y - 0.4, z: p.z, r: power.pull, color: '#C58BFF' });
    for (const e of reached(p.x, p.y, p.z, power.pull, 5)) {
      if (!isHostile(e)) continue;
      const d = Math.hypot(e.position.x - p.x, e.position.z - p.z);
      if (d > 2) slideMob(e, p.x - e.position.x, p.z - e.position.z, d - 1.8, now, 0.5);
    }
  }
  s.triggerCameraShake?.(0.8);
  return true;
}

function hurt(e, damage, { away = null, shove = 0, toss = 0, staggerMs = 0 } = {}) {
  if (!GameMethods.damageMob?.(e.id, Math.round(damage), act.power.spark)) return;
  if (staggerMs && e.health > 0) stagger(e, staggerMs);
  if (away) slideMob(e, e.position.x - away.x, e.position.z - away.z, shove, worldNow(), toss);
}

/** The dragon, once a power: its body is in the way like any other. */
function dragonToo(p, r, damage) {
  if (act.dragon || !dragonOnLine(p.x, p.y, p.z, 0, 0, 0, r)) return;
  act.dragon = true;
  useGameStore.getState().damageBoss?.(Math.round(damage));
  sound('hit:scale', bossCombat.position);
}

function boom(p, r, color, shake) {
  const s = useGameStore.getState();
  show('quake', 700, { x: p.x, y: p.y - 0.8, z: p.z, r, color, seed: Math.random() });
  sound('slam', p, 0.8);
  s.triggerCameraShake?.(shake);
  s.triggerHitstop?.(HITSTOP.heavy * (s.juiceIntensity ?? 1));
}

/** Whom the hawk comes down on: the hostile nearest the middle of the view, else the ground ahead. */
function prey(p, camera, far) {
  camera.getWorldDirection(_look);
  let best = null, off = 0.8;
  for (const e of reached(p.x, p.y, p.z, far, 14)) {
    if (!isHostile(e)) continue;
    const x = e.position.x - p.x, z = e.position.z - p.z, d = Math.hypot(x, z) || 1;
    const a = Math.acos(Math.min(1, Math.max(-1, (x * _look.x + z * _look.z) / d / (Math.hypot(_look.x, _look.z) || 1))));
    if (a + d * 0.02 < off) { off = a + d * 0.02; best = e.position; }
  }
  return best ?? { x: p.x + act.dx * 7, y: p.y, z: p.z + act.dz * 7 };
}

/** One frame, `dt` world seconds. */
export function stepBeastPower(dt, camera) {
  if (!act || dt <= 0) return;
  const p = place();
  const s = useGameStore.getState();
  if (!p || !s.isAlive || !s.beastFormActive) { act = null; return; }
  const { form, power, dealt } = act;
  const age = worldNow() - act.from;

  if (form === 'fire' || form === 'ice') {
    if (age < power.ms) {
      push(act.dx * power.mps * 8 * dt, 0, act.dz * power.mps * 8 * dt); // as fast as the shove's own drag takes away
      for (const e of [...reached(p.x, p.y, p.z, power.reach)]) {
        const met = act.hit.has(e.id);
        if (form === 'fire' && !met) {
          act.hit.add(e.id);
          hurt(e, dealt * power.mult, { away: { x: p.x - act.dx * 2, z: p.z - act.dz * 2 }, shove: 1.6, toss: 0.7, staggerMs: 500 });
          if (e.health > 0) GameMethods.burnMob?.(e.id, 4, Math.max(4, Math.round(dealt * 0.2)));
        } else if (form === 'ice') {
          if (!met) { act.hit.add(e.id); hurt(e, dealt * power.mult, { staggerMs: 900 }); }
          slideMob(e, act.dx, act.dz, 2.2, worldNow(), met ? 0 : 0.4); // carried along on its horns
        }
      }
      dragonToo(p, power.reach, dealt * power.mult * 1.4);
      if (form === 'fire' && age >= act.next) {
        act.next = age + 110;
        requestZone({ kind: 'burning', pos: { x: p.x, y: p.y - 0.9, z: p.z } });
        show('burst', 420, { x: p.x, y: p.y, z: p.z, seed: Math.random() });
      }
      return;
    }
    if (form === 'ice') {
      show('nova', 900, { x: p.x, y: p.y - 0.8, z: p.z, r: power.stamp });
      boom(p, power.stamp, '#BFEFFF', 1.6);
      sound('freeze', p, 1.2);
      for (const e of [...reached(p.x, p.y, p.z, power.stamp)]) { if (isHostile(e)) freezeMob(e, worldNow(), power.holdMs); }
    }
    act = null;
    return;
  }

  if (form === 'lightning') {
    if (!act.done && age >= power.upMs) {
      act.done = true;
      const to = prey(p, camera, power.far);
      // The shove dies away at 8 a second: over a third of a second it goes about an eighth of its speed.
      push((to.x - p.x) * 8, -34, (to.z - p.z) * 8);
      sound('swing:heavy', p, 1.3);
    }
    if (age < power.ms) return;
    boom(p, power.radius, '#FFE36B', 1.7);
    for (const e of [...reached(p.x, p.y, p.z, power.radius)]) { act.hit.add(e.id); hurt(e, dealt * power.mult, { away: p, shove: 1.8, toss: 1, staggerMs: 800 }); }
    dragonToo(p, power.radius, dealt * power.mult * 1.4);
    const near = [...reached(p.x, p.y, p.z, power.far, 8)].filter((e) => isHostile(e) && !act.hit.has(e.id))
      .sort((a, b) => Math.hypot(a.position.x - p.x, a.position.z - p.z) - Math.hypot(b.position.x - p.x, b.position.z - p.z)).slice(0, power.bolts);
    for (const e of near) {
      show('bolt', 320, { x: p.x, y: p.y + 0.6, z: p.z, tx: e.position.x, ty: e.position.y + 0.9, tz: e.position.z, seed: Math.random() });
      hurt(e, dealt * power.boltMult, { staggerMs: 500 });
    }
    act = null;
    return;
  }

  if (age < power.ms) return;
  boom(p, power.radius, '#B583FF', 2);
  for (const e of [...reached(p.x, p.y, p.z, power.radius)]) hurt(e, dealt * power.mult, { away: p, shove: 2.4, toss: 1.7, staggerMs: power.staggerMs });
  dragonToo(p, power.radius, dealt * power.mult * 1.4);
  act = null;
}

export const beastPowerBusy = () => !!act;
export function resetBeastPower() { act = null; restUntil = 0; }
