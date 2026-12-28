// beastPower.ts: what each beast form does that nothing else in the game does. A held attack in a form lets it go:
//   comet  a dash through everything ahead, that burns what it touches and leaves the ground alight
//   bull   a charge that carries what it meets along, and stamps the ground to ice where it ends
//   hawk   up, then down on the monster in view, with a bolt for each of the nearest
//   golem  draws everything about it in, then brings both fists down on them
// A wall stops each of them, as it stops any blow.
// The arms' chunk owns it (arms/ArmsVfx.jsx steps it on the world's clock and hands `GameMethods.beastPower` out).
import { beastAct } from '../game/beastAct.ts';
import * as THREE from 'three';
import type { VoiceName } from '../audio/voiceNames.ts';
import type { EntityId, Mob } from '../ecs/entity.ts';
import type { Flat, Point } from '../types/place.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { GameMethods, type DamageKind } from '../GameMethods.ts';
import { isHostile } from '../combat/targeting.ts';
import { BEAST_FORMS } from '../game/beasts.ts';
import { worldNow } from '../game/worldClock.ts';
import { requestZone } from '../game/elementZones.ts';
import { freezeMob } from '../game/frost.ts';
import { slideMob } from '../game/mobSlide.ts';
import { HITSTOP } from '../game/trauma.ts';
import { bossCombat } from '../game/bossCombat.ts';
import { sparkFor } from '../game/mobHitFx.ts';
import { opens } from '../powers/deeds.ts';
import { lay } from '../powers/stage.ts';
import { reached, reachesDragon, dragonOnLine, lightning, show } from './armsWorld.ts';
import { hurtDragon, stagger } from './strike.ts';

/** The numbers: `mult` on the form's own blow, `ms` how long the move carries the body, `mps` how fast. */
export const POWERS = Object.freeze({
  fire: Object.freeze({ mult: 1.7, ms: 360, mps: 27, reach: 2.1, spark: 'fireball' as const }),
  ice: Object.freeze({ mult: 1.1, ms: 640, mps: 15, reach: 2.5, spark: 'iceball' as const, stamp: 5.5, holdMs: 2200 }),
  lightning: Object.freeze({ mult: 1.7, upMs: 430, ms: 720, radius: 4.5, spark: 'lightning' as const, bolts: 5, boltMult: 0.9, far: 16 }),
  arcane: Object.freeze({ mult: 1.6, ms: 520, pull: 9.5, radius: 6.5, spark: 'arcane' as const, staggerMs: 1500 }),
});
/** After one, the next waits this long. */
export const POWER_REST_MS = 1600;

type Form = keyof typeof POWERS;
interface Act { form: Form; dealt: number; from: number; dx: number; dz: number; hit: Set<EntityId>; next: number; dragon: boolean; rang: boolean; done: boolean }
let act: Act | null = null;
let restUntil = 0;
const _look = new THREE.Vector3();

const place = () => useGameStore.getState().playerRigidBodyRef?.current?.translation?.() ?? null;
const push = (x: number, y: number, z: number) => useGameStore.getState().playerRigidBodyRef?.current?.applyImpulse?.({ x, y, z }, true);
const sound = (name: VoiceName, p: Point, rate = 1) => useGameStore.getState().playSpatialSound?.(name, [p.x, p.y, p.z], rate, 40);

/** Whom a power gets to from the beast's middle at `p`: everything within `r` metres and `up` over or under it that no wall hides. */
function inReach(form: Form, p: Point, r: number, up?: number): Mob[] {
  const { halfHeight, radius } = BEAST_FORMS[form];
  return [...reached(p.x, p.y, p.z, r, up)].filter((e) => opens(p, e, p.y - halfHeight - radius));
}

/** Let `form` (an element) go for a blow worth `dealt`. False while the last one rests. */
const isForm = (form: string): form is Form => Object.hasOwn(POWERS, form);

export function startBeastPower(form: string, dealt: number, camera: THREE.Camera) {
  if (!isForm(form)) return false;
  const p = place();
  const now = worldNow();
  if (!p || act || now < restUntil) return false;
  camera.getWorldDirection(_look);
  const flat = Math.hypot(_look.x, _look.z) || 1;
  act = { form, dealt, from: now, dx: _look.x / flat, dz: _look.z / flat, hit: new Set(), next: 0, dragon: false, rang: false, done: false };
  restUntil = now + POWERS[form].ms + POWER_REST_MS;
  beastAct.form = form;
  beastAct.from = now;
  const s = useGameStore.getState();
  if (form === 'fire' || form === 'ice') {
    const { mps } = POWERS[form];
    push(act.dx * mps, form === 'fire' ? 2.5 : 0, act.dz * mps);
    sound(form === 'fire' ? 'ignite' : 'roar', p, form === 'fire' ? 0.8 : 1.3);
  } else if (form === 'lightning') {
    push(act.dx * 7, 11, act.dz * 7);
    sound('wingFlap', p, 1.4);
  } else {
    const power = POWERS.arcane;
    sound('roar', p, 0.7);
    show('whirl', power.ms, { x: p.x, y: p.y - 0.4, z: p.z, r: power.pull, color: '#C58BFF' });
    for (const e of inReach(form, p, power.pull, 5)) {
      if (!isHostile(e)) continue;
      const d = Math.hypot(e.position.x - p.x, e.position.z - p.z);
      if (d > 2) slideMob(e, p.x - e.position.x, p.z - e.position.z, d - 1.8, now, 0.5);
    }
  }
  s.triggerCameraShake?.(0.8);
  return true;
}

interface Blow { away?: Flat | null; shove?: number; toss?: number; staggerMs?: number }
function hurt(e: Mob, damage: number, spark: DamageKind, { away = null, shove = 0, toss = 0, staggerMs = 0 }: Blow = {}) {
  if (!GameMethods.damageMob?.(e.id, Math.round(damage), spark)) return;
  if (staggerMs && e.health > 0) stagger(e, staggerMs);
  if (away) slideMob(e, e.position.x - away.x, e.position.z - away.z, shove, worldNow(), toss);
}

/** The dragon, once a power: its body is in the way like any other. */
function dragonToo(act: Act, p: Point, r: number, damage: number) {
  if (act.dragon || !dragonOnLine(p.x, p.y, p.z, 0, 0, 0, r) || !reachesDragon(useGameStore.getState().getMobFloor, p)) return;
  act.dragon = true;
  hurtDragon(Math.round(damage), POWERS[act.form].spark);
  sound('hit:scale', bossCombat.position);
}

/** And a mission's own thing, a bell, a mirror, the giant's crystal, once a power too: on the way it is any blow, and where the power comes down a
 *  heavy one, whose ring goes out before the blow falls (arms/strike.ts). */
function missionToo(act: Act, p: Point, heavy: boolean) {
  if (!act.rang) act.rang = !!GameMethods.mission?.swing(new THREE.Vector3(p.x, p.y + 0.4, p.z), new THREE.Vector3(act.dx, 0, act.dz), heavy);
}

function boom(p: Point, r: number, color: string, shake: number) {
  const s = useGameStore.getState();
  show('quake', 700, { x: p.x, y: p.y - 0.8, z: p.z, r, color, seed: Math.random() });
  sound('slam', p, 0.8);
  s.triggerCameraShake?.(shake);
  s.triggerHitstop?.(HITSTOP.heavy * (s.juiceIntensity ?? 1));
}

/** Whom the hawk comes down on: of the hostile that it sees from up there, the one nearest the middle of the view, else the ground ahead. */
function prey(act: Act, p: Point, camera: THREE.Camera, far: number): Point {
  camera.getWorldDirection(_look);
  let best = null, off = 0.8;
  for (const e of inReach('lightning', p, far, 14)) {
    if (!isHostile(e)) continue;
    const x = e.position.x - p.x, z = e.position.z - p.z, d = Math.hypot(x, z) || 1;
    const a = Math.acos(Math.min(1, Math.max(-1, (x * _look.x + z * _look.z) / d / (Math.hypot(_look.x, _look.z) || 1))));
    if (a + d * 0.02 < off) { off = a + d * 0.02; best = e.position; }
  }
  return best ?? { x: p.x + act.dx * 7, y: p.y, z: p.z + act.dz * 7 };
}

/** One frame, `dt` world seconds. */
export function stepBeastPower(dt: number, camera: THREE.Camera) {
  const mine = act;
  if (!mine || dt <= 0) return;
  const p = place();
  const s = useGameStore.getState();
  if (!p || !s.isAlive || !s.beastFormActive) { act = null; return; }
  const { form, dealt } = mine;
  const age = worldNow() - mine.from;

  if (form === 'fire' || form === 'ice') {
    const power = POWERS[form];
    if (age < power.ms) {
      push(mine.dx * power.mps * 8 * dt, 0, mine.dz * power.mps * 8 * dt); // as fast as the shove's own drag takes away
      for (const e of inReach(form, p, power.reach)) {
        const met = mine.hit.has(e.id);
        if (form === 'fire' && !met) {
          mine.hit.add(e.id);
          GameMethods.burnMob?.(e);
          hurt(e, dealt * power.mult, power.spark, { away: { x: p.x - mine.dx * 2, z: p.z - mine.dz * 2 }, shove: 1.6, toss: 0.7, staggerMs: 500 });
        } else if (form === 'ice') {
          if (!met) { mine.hit.add(e.id); hurt(e, dealt * power.mult, power.spark, { staggerMs: 900 }); }
          slideMob(e, mine.dx, mine.dz, 2.2, worldNow(), met ? 0 : 0.4); // carried along on its horns
        }
      }
      dragonToo(mine, p, power.reach, dealt * power.mult * 1.4);
      missionToo(mine, p, false);
      if (form === 'fire' && age >= mine.next) {
        mine.next = age + 110;
        const under = { x: p.x, y: p.y - 0.75, z: p.z };
        requestZone(under); // the grass burns black
        lay('fire', under, 1.5, 4200, 'player');
        const { color } = sparkFor('fireball', true);
        s.triggerGPUSparks?.(new THREE.Vector3(p.x, p.y, p.z), color, 26, 'fireball', _look.set(-mine.dx, 0.4, -mine.dz));
      }
      return;
    }
    if (form === 'ice') {
      const { stamp, holdMs } = POWERS.ice;
      show('nova', 900, { x: p.x, y: p.y - 0.8, z: p.z, r: stamp });
      boom(p, stamp, '#BFEFFF', 1.6);
      missionToo(mine, p, true);
      sound('freeze', p, 1.2);
      for (const e of inReach(form, p, stamp)) { if (isHostile(e)) freezeMob(e, worldNow(), holdMs); }
    }
    act = null;
    return;
  }

  if (form === 'lightning') {
    const power = POWERS.lightning;
    if (!mine.done && age >= power.upMs) {
      mine.done = true;
      const to = prey(mine, p, camera, power.far);
      // The shove dies away at 8 a second: over a third of a second it goes about an eighth of its speed.
      push((to.x - p.x) * 8, -34, (to.z - p.z) * 8);
      sound('swing:heavy', p, 1.3);
    }
    if (age < power.ms) return;
    boom(p, power.radius, '#FFE36B', 1.7);
    missionToo(mine, p, true);
    for (const e of inReach(form, p, power.radius)) { mine.hit.add(e.id); hurt(e, dealt * power.mult, power.spark, { away: p, shove: 1.8, toss: 1, staggerMs: 800 }); }
    dragonToo(mine, p, power.radius, dealt * power.mult * 1.4);
    const near = inReach(form, p, power.far, 8).filter((e) => isHostile(e) && !mine.hit.has(e.id))
      .sort((a, b) => Math.hypot(a.position.x - p.x, a.position.z - p.z) - Math.hypot(b.position.x - p.x, b.position.z - p.z)).slice(0, power.bolts);
    for (const e of near) {
      lightning({ x: p.x, y: p.y + 0.6, z: p.z }, { x: e.position.x, y: e.position.y + 0.4, z: e.position.z }, 1.1, 320);
      hurt(e, dealt * power.boltMult, power.spark, { staggerMs: 500 });
    }
    act = null;
    return;
  }

  const power = POWERS.arcane;
  if (age < power.ms) return;
  boom(p, power.radius, '#B583FF', 2);
  missionToo(mine, p, true);
  for (const e of inReach('arcane', p, power.radius)) hurt(e, dealt * power.mult, power.spark, { away: p, shove: 2.4, toss: 1.7, staggerMs: power.staggerMs });
  dragonToo(mine, p, power.radius, dealt * power.mult * 1.4);
  act = null;
}

export function resetBeastPower() { act = null; restUntil = 0; }
