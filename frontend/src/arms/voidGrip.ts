// voidGrip.ts: Voidhand's hand (Components.jsx's grab). It takes the monster in view off its feet and holds it before the
// player; attack throws it through whatever stands in its way, cast brings it down on their heads. With no monster to
// take it is a boulder as before (world/PhantomBlockSystem.jsx, world/HurlSystem.jsx).
//
// While it is held and while it flies the monster is `gripped`: the main thread owns where it is, and it neither strikes
// nor walks (systems/AIWorkerSystem.jsx, game/perfectDodge.js holdStagger).
import * as THREE from 'three';
import type { VoiceName } from '../audio/voiceNames.ts';
import type { EntityId, Mob } from '../ecs/entity.ts';
import type { Point } from '../types/place.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { GameMethods } from '../GameMethods.ts';
import { mobsQuery } from '../ecs/world.ts';
import { isHostile } from '../combat/targeting.ts';
import { bodyRadius, bodySizeOf, slideMob } from '../game/mobSlide.ts';
import { floorUnderPoint } from '../game/mobFloor.ts';
import { HITSTOP } from '../game/trauma.ts';
import { worldNow } from '../game/worldClock.ts';
import { playerBlow } from '../utils/combat.js';
import { reached, dragonOnLine, show } from './armsWorld.ts';
import { stagger } from './strike.ts';

const REACH_M = 15;
const HOLD_M = 3.4;
const THROW_MPS = 27;
const FALL = 14;
const VIOLET = '#B36BFF';
/** On the player's light blow: what one it is thrown through takes, what each of those costs it, and where it lands. */
export const GRIP = Object.freeze({ through: 1.8, bump: 0.7, land: 1.4, wall: 2.4, slam: 2.2, landM: 3, slamM: 5 });

let held: { e: Mob; ring: number } | null = null;
interface Throw { e: Mob; x: number; y: number; z: number; hit: Set<EntityId>; slam: boolean; dragon: boolean; until: number }
/** What is in the air, (x, y, z) its speed. */
let flight: Throw | null = null;
const _look = new THREE.Vector3();
const _p = new THREE.Vector3();

const body = () => useGameStore.getState().playerRigidBodyRef?.current?.translation?.() ?? null;
const sound = (name: VoiceName, p: Point, rate = 1) => useGameStore.getState().playSpatialSound?.(name, [p.x, p.y, p.z], rate, 40);
const groundAt = (x: number, z: number, y: number): number => {
  const s = useGameStore.getState();
  return floorUnderPoint(s.getMobFloor, s.getMobGroundLevel, x, z, y) ?? -Infinity;
};
// Who leads a night is too much to lift.
const LEADS = new Set(['captain', 'bloodlord']);
const canGrip = (e: Mob) => isHostile(e) && !e.isStatic && !e.crusted && !e.remote && !LEADS.has(e.elite ?? '') && (!e.mission || (e.mission === 'rift' && !e.missionBoss)) && !e.dyingUntil;

function letGo(e?: Mob | null) {
  if (!e) return;
  e.gripped = false;
  e.snapSync = true;
}

/** Take the monster nearest the middle of the view. False when there is none to take. */
export function seize(camera: THREE.Camera) {
  if (held || flight) return false;
  camera.getWorldDirection(_look);
  let best: Mob | null = null, score = 0.42;
  for (const e of mobsQuery.entities) {
    if (!canGrip(e)) continue;
    _p.copy(e.position).sub(camera.position);
    const d = _p.length();
    if (d > REACH_M || d < 0.5) continue;
    // How far the view is off its body, not off its middle: one close by fills the view and is what they mean.
    const off = Math.max(0, _p.angleTo(_look) - Math.atan((bodySizeOf(e)[1] / 2) / d)) + d * 0.02;
    if (off < score) { score = off; best = e; }
  }
  if (!best) return false;
  best.gripped = true;
  best.slide = null;
  best.toss = undefined;
  held = { e: best, ring: 0 };
  show('nova', 420, { x: best.position.x, y: best.position.y - 0.4, z: best.position.z, r: 1.6 });
  return true;
}

export const gripping = () => !!held;

/** Throw what is held along the view, or bring it down (`slam`). False when nothing is. */
export function release(camera: THREE.Camera, slam = false) {
  if (!held) return false;
  const { e } = held;
  held = null;
  if (!canGrip(e) || !mobsQuery.entities.includes(e)) { letGo(e); return true; }
  camera.getWorldDirection(_look);
  const flat = Math.hypot(_look.x, _look.z) || 1;
  const speed = slam
    ? { x: (_look.x / flat) * 9, y: -34, z: (_look.z / flat) * 9 }
    : { x: _look.x * THROW_MPS, y: _look.y * THROW_MPS + 2.5, z: _look.z * THROW_MPS };
  flight = { e, ...speed, slam, hit: new Set([e.id]), dragon: false, until: worldNow() + 1600 };
  sound(slam ? 'swing:heavy' : 'hurl', e.position, slam ? 0.8 : 1);
  return true;
}

/** Set down what is held, unharmed. */
export function drop() {
  letGo(held?.e);
  held = null;
}

const hurt = (id: EntityId, damage: number) => GameMethods.damageMob?.(id, Math.round(damage), 'arcane');

function land(f: Throw, blow: number, wall: boolean) {
  const { e } = f;
  const at = { x: e.position.x, y: e.position.y, z: e.position.z };
  const s = useGameStore.getState();
  const r = f.slam ? GRIP.slamM : GRIP.landM;
  letGo(e);
  flight = null;
  show('quake', 700, { x: at.x, y: at.y - 0.4, z: at.z, r, color: VIOLET, seed: Math.random() });
  sound('slam', at, f.slam ? 0.7 : 1);
  s.triggerCameraShake?.(f.slam ? 1.9 : 1.2);
  s.triggerHitstop?.(HITSTOP.heavy * (s.juiceIntensity ?? 1));
  hurt(e.id, blow * (f.slam ? GRIP.slam : wall ? GRIP.wall : GRIP.land));
  if (e.health > 0) stagger(e, 1300);
  for (const o of [...reached(at.x, at.y, at.z, r, 3.5)]) {
    if (o === e || (!f.slam && f.hit.has(o.id)) || !isHostile(o)) continue;
    hurt(o.id, blow * (f.slam ? GRIP.slam : 1));
    if (o.health > 0) stagger(o, 800);
    slideMob(o, o.position.x - at.x, o.position.z - at.z, f.slam ? 2.2 : 1.4, worldNow(), f.slam ? 1.6 : 0.6);
  }
  if (!f.dragon && dragonOnLine(at.x, at.y, at.z, 0, 0, 0, r)) s.damageBoss?.(Math.round(blow * 3));
}

/** One frame, `dt` world seconds. */
export function stepGrip(dt: number, camera: THREE.Camera) {
  if (dt <= 0) return;
  const s = useGameStore.getState();
  if (held) {
    const { e } = held;
    if (!s.isAlive || !s.voidhandHeld || !body() || e.dyingUntil || !mobsQuery.entities.includes(e)) { drop(); return; }
    camera.getWorldDirection(_look);
    const [w, h] = bodySizeOf(e);
    const far = HOLD_M + w * 0.6;
    const k = 1 - Math.exp(-dt * 11);
    const sway = Math.sin(worldNow() * 0.005) * 0.12;
    const floor = groundAt(e.position.x, e.position.z, e.position.y);
    const y = Math.max(floor + 0.7, camera.position.y + _look.y * far - h * 0.35 + sway);
    e.position.x += (camera.position.x + _look.x * far - e.position.x) * k;
    e.position.z += (camera.position.z + _look.z * far - e.position.z) * k;
    e.position.y += (y - e.position.y) * k;
    e.snapSync = true;
    stagger(e, 400);
    held.ring -= dt;
    if (held.ring <= 0) {
      held.ring = 0.32;
      show('whirl', 420, { x: e.position.x, y: e.position.y - 0.1, z: e.position.z, r: 0.7 + w * 0.6, color: VIOLET });
    }
    return;
  }
  const f = flight;
  if (!f) return;
  const { e } = f;
  if (e.dyingUntil || !mobsQuery.entities.includes(e)) { letGo(e); flight = null; return; }
  const blow = playerBlow(s);
  f.y -= FALL * dt;
  const speed = Math.hypot(f.x, f.z);
  const steps = Math.max(1, Math.ceil((Math.max(speed, Math.abs(f.y)) * dt) / 0.6));
  for (let i = 0; i < steps; i++) {
    const nx = e.position.x + (f.x * dt) / steps, nz = e.position.z + (f.z * dt) / steps;
    const ground = groundAt(nx, nz, e.position.y + 0.5);
    if (Number.isFinite(ground) && ground + 0.5 > e.position.y + 0.9) { land(f, blow, true); return; }
    e.position.x = nx;
    e.position.z = nz;
    e.position.y += (f.y * dt) / steps;
    if (Number.isFinite(ground) && e.position.y <= ground + 0.5) { e.position.y = ground + 0.5; land(f, blow, false); return; }
    for (const o of [...reached(e.position.x, e.position.y, e.position.z, bodyRadius(e) + 0.5, 2)]) {
      if (f.hit.has(o.id) || !isHostile(o)) continue;
      f.hit.add(o.id);
      hurt(o.id, blow * GRIP.through);
      if (o.health > 0) stagger(o, 900);
      slideMob(o, f.x + (o.position.x - e.position.x) * 8, f.z + (o.position.z - e.position.z) * 8, 2.4, worldNow(), 1);
      hurt(e.id, blow * GRIP.bump);
      if (e.dyingUntil) { letGo(e); flight = null; return; }
      f.x *= 0.86;
      f.z *= 0.86;
    }
    if (!f.dragon && dragonOnLine(e.position.x, e.position.y, e.position.z, 0, 0, 0, bodyRadius(e) + 0.5)) {
      f.dragon = true;
      s.damageBoss?.(Math.round(blow * 3));
      sound('hit:scale', e.position);
      land(f, blow, true);
      return;
    }
  }
  e.snapSync = true;
  stagger(e, 400);
  if (worldNow() > f.until) land(f, blow, false);
}

export function resetGrip() {
  letGo(held?.e);
  letGo(flight?.e);
  held = flight = null;
}
