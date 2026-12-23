// spells.ts: the four elements in the player's hand. A press throws the quick spell at once; holding it on begins the great
// one, and letting go sends it:
//   fire   a ball that bursts and leaves flames        | a stream of fire for as long as it is held
//   frost  a spear through everything in line          | a ridge of ice out of the ground: a blow, a wall, a bridge
//   storm  a bolt, at once, that leaps on              | you become the bolt and strike where you look
//   void   a slow star that gathers what it passes     | a hand: take what you look at, and throw it
import * as THREE from 'three';
import type { Mob } from '../ecs/entity.ts';
import type { Point } from '../types/place.ts';
import { GameMethods } from '../GameMethods.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { mobsQuery } from '../ecs/world.ts';
import { worldNow } from '../game/worldClock.ts';
import { floorUnderPoint } from '../game/mobFloor.ts';
import { slideMob } from '../game/mobSlide.ts';
import { HITSTOP } from '../game/trauma.js';
import { notifyDenied } from '../ui/denyToast.js';
import { bodyRadius } from '../game/mobSlide.ts';
import { freezeSea } from '../arms/iceWalk.ts';
import { net } from '../net/role.ts';
import { SPELL, type Cast } from './elements.ts';
import { heightOf, nudge } from './bodies.ts';
import { lightBlade, takeInHand } from './caster.ts';
import { grow, lightUp, mayHold, nearest, sound, woundDragon, world } from './deeds.ts';
import { woken } from './build.ts';
import { flights, later, lay, middle, patches, show, type Flight } from './stage.ts';

/** What each costs. A stream's is a second of it; a great one's is on top of the quick one that began it. */
export const COST: Readonly<Record<Cast, { quick: number; great: number }>> = Object.freeze({
  fire: { quick: 10, great: 15 }, frost: { quick: 8, great: 18 }, storm: { quick: 12, great: 14 }, void: { quick: 14, great: 10 },
});
/** An awakened Heart casts for nothing. */
const pay = (n: number) => woken() || !!S().useMana?.(n);
/** What the runes make of a spell (moments.ts, which builds on this and so hands itself in). */
export const hooks: { thrown(el: Cast): boolean; arrived(el: Cast): void } = { thrown: () => false, arrived: () => {} };
/** Between two quick spells, and how long a press is held before it means the great one. */
const PACE_MS = 330;
export const HOLD_MS = 240;

/** Where the player stands and looks this frame, written by PowersRig before anything is cast. */
export const eye = { at: new THREE.Vector3(), dir: new THREE.Vector3(0, 0, -1), hand: new THREE.Vector3() };
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _side = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
export function readEye(camera: THREE.Camera) {
  camera.getWorldPosition(eye.at);
  camera.getWorldDirection(eye.dir);
  _side.crossVectors(eye.dir, UP).normalize();
  eye.hand.copy(eye.at).addScaledVector(eye.dir, 0.7).addScaledVector(_side, -0.34).addScaledVector(UP, -0.26);
}

const S = () => useGameStore.getState();
export const playerBody = () => S().playerRigidBodyRef?.current ?? null;
export const floorAt = (x: number, z: number, y: number) => { const s = S(); const g = floorUnderPoint(s.getMobFloor, s.getMobGroundLevel, x, z, y); return Number.isFinite(g) ? (g as number) : null; };
const chest = (e: Mob): Point => middle(e, heightOf(e));

/** The hostile body nearest the middle of the view within `far` metres and `wide` radians, or null. */
export function aimed(far: number, wide: number): Mob | null {
  let best: Mob | null = null, score = wide;
  for (const e of mobsQuery.entities) {
    if (!mayHold(e)) continue;
    const c = chest(e);
    _a.set(c.x - eye.at.x, c.y - eye.at.y, c.z - eye.at.z);
    const d = _a.length();
    if (d > far || d < 0.3) continue;
    const off = Math.max(0, _a.angleTo(eye.dir) - Math.atan(Math.max(bodyRadius(e), heightOf(e) * 0.4) / d)) + d * 0.0025;
    if (off < score) { score = off; best = e; }
  }
  return best;
}
/** Where the view meets the ground or a wall, or `far` metres on. */
function looksAt(far: number): Point {
  const hit = GameMethods.castWorldRay?.(eye.at, eye.dir, far);
  return _b.copy(eye.dir).multiplyScalar(hit?.toi ?? far).add(eye.at);
}

const fly = (f: Partial<Flight> & Pick<Flight, 'kind' | 'el' | 'vx' | 'vy' | 'vz' | 'life' | 'r'>, from: Point = eye.hand) => {
  const it: Flight = { x: from.x, y: from.y, z: from.z, born: worldNow(), hit: new Set(), worth: 1, by: 'player', size: 1, ...f };
  flights.push(it);
  return it;
};

export const QUICK: Record<Cast, () => void> = {
  fire() {
    // From the hand, to where the eye looks.
    const e = aimed(34, 0.07), to = e ? chest(e) : looksAt(34);
    _a.set(to.x - eye.hand.x, to.y - eye.hand.y, to.z - eye.hand.z).normalize().multiplyScalar(30);
    fly({ kind: 'ball', el: 'fire', vx: _a.x, vy: _a.y + 0.6, vz: _a.z, life: 1700, r: 0.55 });
    sound('ignite', eye.hand, 1.1, 20);
  },
  frost() {
    const e = aimed(40, 0.05), to = e ? chest(e) : looksAt(40);
    _a.set(to.x - eye.hand.x, to.y - eye.hand.y, to.z - eye.hand.z).normalize().multiplyScalar(52);
    fly({ kind: 'spear', el: 'frost', vx: _a.x, vy: _a.y, vz: _a.z, life: 850, r: 0.75 });
    sound('hookShot', eye.hand, 1.5, 20);
    sound('freeze', eye.hand, 2, 14);
  },
  storm() {
    const e = aimed(28, 0.13);
    const to = e ? chest(e) : { ...looksAt(26) };
    show('bolt', 'storm', { ...eye.hand }, 260, 1.15, to);
    show('flash', 'storm', { ...eye.hand }, 90, 0.7);
    sound('zap', eye.hand, 0.8, 30);
    if (woundDragon(to, 2.2, world.blow('player') * 0.95, 'storm')) return;
    show('burst', 'storm', to, 260, 0.9);
    if (!e) return;
    world.hurt(e, world.blow('player') * 0.95, { el: 'storm', by: 'player', force: 2, stagger: 260 });
    const met = lightUp(e, 'storm');
    if (met === 'run' || met === 'blast') return;
    const next = nearest(e.position, 8, e)[0];
    if (next) {
      world.show('bolt', e, { to: next, size: 1 });
      later(90, () => { world.hurt(next, world.blow('player') * 0.5, { el: 'storm', by: 'player', force: 1 }); lightUp(next, 'storm'); });
    }
  },
  void() {
    fly({ kind: 'star', el: 'void', vx: eye.dir.x * 11, vy: eye.dir.y * 11, vz: eye.dir.z * 11, life: 1500, r: 5 });
    sound('rune', eye.hand, 0.7, 24);
  },
};

// ---- the great ones

/** The great spell being held, if one is. `u` runs 0 to 1 as it gathers, for the drawing. */
export const held: { el: Cast | null; from: number; to: Point | null; reach: number; ready: boolean } = { el: null, from: 0, to: null, reach: 0, ready: false };

const STREAM = { m: 9, arc: 0.36, everyMs: 110, worth: 0.26 };
let streamed = 0;
function stream() {
  const now = worldNow();
  if (now < streamed) return;
  streamed = now + STREAM.everyMs;
  if (!pay(COST.fire.great * STREAM.everyMs / 1000)) { letGo('fire'); return; }
  for (const e of nearest(eye.at, STREAM.m, undefined, 6)) {
    const c = chest(e);
    _a.set(c.x - eye.at.x, c.y - eye.at.y, c.z - eye.at.z);
    const d = _a.length();
    if (_a.angleTo(eye.dir) - Math.atan(bodyRadius(e) / Math.max(0.5, d)) > STREAM.arc) continue;
    world.hurt(e, world.blow('player') * STREAM.worth, { el: 'fire', by: 'player', quiet: true });
    lightUp(e, 'fire', 'player', 0.4);
    slideMob(e, eye.dir.x, eye.dir.z, 0.1, now);
  }
  woundDragon(_b.copy(eye.dir).multiplyScalar(5).add(eye.at), 4.5, world.blow('player') * STREAM.worth, 'fire');
  // It licks the ground where it falls.
  const hit = GameMethods.castWorldRay?.(eye.at, eye.dir, STREAM.m);
  if (hit) lay('fire', _b.copy(eye.dir).multiplyScalar(hit.toi).add(eye.at), 1.1, 2600, 'player');
  lightBlade('fire');
}

const RIDGE = { m: 11, everyM: 1.15, mps: 26, worth: 1.5, standsMs: 7000 };
/** Ice standing out of the ground: what blocks and what is stood on (PowersRig gives each its body). */
export interface Spike extends Point { from: number; until: number; yaw: number; h: number; seed: number }
export const spikes: Spike[] = [];
function ridge() {
  const flat = Math.hypot(eye.dir.x, eye.dir.z) || 1;
  const dx = eye.dir.x / flat, dz = eye.dir.z / flat, b = playerBody()?.translation();
  if (!b) return;
  const seen = new Set<Mob>();
  let y = b.y - 0.9;
  sound('freeze', b, 0.8, 40);
  S().triggerCameraShake?.(1.1);
  for (let m = 1.8, i = 0; m <= RIDGE.m; m += RIDGE.everyM, i++) {
    const x = b.x + dx * m, z = b.z + dz * m;
    const g = floorAt(x, z, y + 1.2);
    if (g === null || g > y + 1.6) break;
    y = Math.max(g, y - 1.4);
    const at = { x, y, z };
    later((m / RIDGE.mps) * 1000, () => {
      const now = worldNow();
      if (spikes.length > 26) spikes.shift();
      spikes.push({ ...at, from: now, until: now + RIDGE.standsMs, yaw: Math.atan2(dx, dz), h: 1.3 + 0.9 * Math.min(1, i / 5) + 0.3 * Math.sin(i * 2.4), seed: Math.random() });
      show('spike', 'frost', at, 500, 1.2);
      if (i % 2 === 0) sound('blockBreak', at, 1.5, 25);
      for (const e of nearest(at, 1.5, undefined, 3)) {
        if (seen.has(e)) continue;
        seen.add(e);
        world.hurt(e, world.blow('player') * RIDGE.worth, { el: 'frost', by: 'player', force: 4, from: { x: x - dx, y, z: z - dz }, toss: 1.6, stagger: 700 });
        lightUp(e, 'frost', 'player', 1);
      }
      woundDragon(at, 1.6, world.blow('player') * RIDGE.worth, 'frost');
    });
  }
  freezeSea(b.x + dx * 6, b.z + dz * 6, 6.5);
}

const STEP = { m: 17, wide: 1.7, worth: 1.15, ring: 3.4, ringWorth: 0.8, ms: 95 };
/** The storm step under way: from and to, for PowersRig to carry the body and the drawing to follow. */
export const step: { on: boolean; from: THREE.Vector3; to: THREE.Vector3; at: number; onto: Mob | null } = { on: false, from: new THREE.Vector3(), to: new THREE.Vector3(), at: 0, onto: null };
const _from = new THREE.Vector3(), _way = new THREE.Vector3();
/** Where a step would end: before the monster in view, else as far as the way is clear. */
function stepTo(out: THREE.Vector3): Mob | null {
  const b = playerBody()?.translation();
  if (!b) return null;
  _from.set(b.x, b.y, b.z);
  const e = aimed(STEP.m + 2, 0.2);
  let far: number;
  if (e) {
    _way.set(e.position.x - b.x, e.position.y + 0.4 - b.y, e.position.z - b.z);
    far = Math.max(0, _way.length() - 1.7 - bodyRadius(e));
    _way.normalize();
  } else { _way.copy(eye.dir); far = STEP.m; }
  // Clear for the feet, the middle and the head.
  for (const dy of [-0.55, 0, 0.6]) {
    const hit = GameMethods.castWorldRay?.({ x: b.x, y: b.y + dy, z: b.z }, _way, far + 0.6);
    if (hit) far = Math.min(far, Math.max(0, hit.toi - 0.6));
  }
  out.copy(_from).addScaledVector(_way, far);
  const g = floorAt(out.x, out.z, out.y);
  if (g !== null) out.y = Math.max(out.y, g + 0.95);
  return e;
}
function stormStep() {
  const b = playerBody()?.translation();
  if (!b) return;
  step.from.set(b.x, b.y, b.z);
  step.onto = stepTo(step.to);
  step.at = worldNow();
  step.on = true;
  show('depart', 'storm', { ...step.from }, 420, 1.6);
  show('bolt', 'storm', { x: b.x, y: b.y + 0.2, z: b.z }, 420, 2.6, { x: step.to.x, y: step.to.y + 0.2, z: step.to.z });
  sound('thunder', step.from, 1.9, 40);
  sound('swing:heavy', step.from, 1.6, 20);
  // Everything on the way is run through.
  _a.subVectors(step.to, step.from);
  const len = _a.length() || 1;
  _a.divideScalar(len);
  for (const e of nearest({ x: (b.x + step.to.x) / 2, y: (b.y + step.to.y) / 2, z: (b.z + step.to.z) / 2 }, len / 2 + STEP.wide + 1, undefined, 6)) {
    const x = e.position.x - b.x, z = e.position.z - b.z, along = x * _a.x + z * _a.z;
    if (along < -0.5 || along > len + 1 || Math.abs(x * _a.z - z * _a.x) > STEP.wide + bodyRadius(e)) continue;
    later((along / len) * STEP.ms, () => {
      world.hurt(e, world.blow('player') * STEP.worth, { el: 'storm', by: 'player', force: 3, stagger: 650 });
      lightUp(e, 'storm');
    });
  }
}
function arrive() {
  const at = step.to, onto = step.onto;
  step.on = false;
  const s = S();
  show('arrive', 'storm', { x: at.x, y: at.y - 0.85, z: at.z }, 520, STEP.ring);
  show('flash', 'storm', { x: at.x, y: at.y, z: at.z }, 120, 1.6);
  sound('zap', at, 0.6, 40);
  s.triggerCameraShake?.(1.8);
  s.triggerBloomSpike?.(90);
  s.triggerHitstop?.(HITSTOP.heavy * (s.juiceIntensity ?? 1));
  for (const e of nearest(at, STEP.ring, undefined, 3.5)) {
    if (e === onto) continue;
    world.hurt(e, world.blow('player') * STEP.ringWorth, { el: 'storm', by: 'player', force: 3, from: at, stagger: 500 });
    lightUp(e, 'storm', 'player', 0.8);
  }
  woundDragon(at, STEP.ring, world.blow('player') * 1.8, 'storm');
  hooks.arrived('storm');
}

/** Move the body along the step: PowersRig calls it every frame. */
export function carryStep() {
  if (!step.on) return;
  const b = playerBody();
  if (!b || !S().isAlive) { step.on = false; return; }
  const u = Math.min(1, (worldNow() - step.at) / STEP.ms);
  _a.lerpVectors(step.from, step.to, u);
  b.setTranslation({ x: _a.x, y: _a.y, z: _a.z }, true);
  b.setLinvel({ x: 0, y: 0, z: 0 }, true);
  if (u >= 1) arrive();
}

// ---- the press

const down: Partial<Record<Cast, number>> = {};
let nextQuick = 0;
let queued: Cast | null = null;

function castQuick(el: Cast) {
  const now = worldNow();
  if (now < nextQuick) { queued = el; return false; }
  if (!pay(COST[el].quick)) { notifyDenied('no-mana'); return false; }
  nextQuick = now + PACE_MS;
  if (!hooks.thrown(el)) QUICK[el]();
  cast(el);
  net.cast?.(SPELL[el], eye.hand, eye.dir);
  return true;
}
/** What every spell does to the caster: the blade takes its element, the quests count it, the hand moves. */
function cast(el: Cast) {
  show('flash', el, { ...eye.hand }, 110, 0.32);
  show('motes', el, { ...eye.hand }, 300, 0.7);
  lightBlade(el);
  S().onSpellCast?.();
  GameMethods.castPose?.(el);
}

export function press(el: Cast) {
  takeInHand(el);
  down[el] = worldNow();
  castQuick(el);
}
export function release(el: Cast) {
  const at = down[el];
  delete down[el];
  if (at !== undefined && held.el === el) letGo(el);
}
export const releaseAll = () => { for (const k of Object.keys(down)) release(k as Cast); held.el = null; };

function begin(el: Cast) {
  held.el = el;
  held.from = worldNow();
  held.to = null;
  held.ready = false;
  if (el === 'fire') sound('dragonBreath', eye.hand, 1.4, 24);
  else sound('rune', eye.hand, el === 'storm' ? 1.6 : 1, 16);
}
function letGo(el: Cast) {
  held.el = null;
  if (el === 'fire') return;
  if (el === 'void') { GameMethods.voidGrip?.release(undefined as never); return; }
  if (!pay(COST[el].great)) { notifyDenied('no-mana'); return; }
  if (el === 'frost') ridge(); else stormStep();
  cast(el);
}

const _to = new THREE.Vector3();
/** One frame of what is held. */
export function stepHeld() {
  const now = worldNow();
  if (queued && now >= nextQuick) { const el = queued; queued = null; if (down[el] !== undefined || now - nextQuick < 200) castQuick(el); }
  if (!held.el) for (const k of Object.keys(down) as Cast[]) if (now - down[k]! >= HOLD_MS && now >= nextQuick - 120) { begin(k); break; }
  if (!held.el) return;
  if (held.el === 'fire') stream();
  else if (held.el === 'storm') { stepTo(_to); held.to = { x: _to.x, y: _to.y - 0.9, z: _to.z }; }
}

// ---- what flies

function endBall(f: Flight) {
  f.over = true;
  const r = 2.9, at = { x: f.x, y: f.y, z: f.z }, blow = world.blow(f.by) * f.worth;
  show('burst', 'fire', at, 520, r);
  show('ring', 'fire', at, 420, r);
  show('flash', 'fire', at, 130, 1.8);
  sound('magicExplosion', at, 1.1, 45);
  S().triggerCameraShake?.(0.7);
  if (!f.worth) return;
  const g = floorAt(f.x, f.z, f.y + 0.5);
  if (g !== null && f.y - g < 1.8) lay('fire', { x: f.x, y: g, z: f.z }, 1.7, 5200, f.by);
  for (const e of nearest(at, r, undefined, 3)) {
    const near = Math.hypot(e.position.x - at.x, e.position.z - at.z) < 1.2;
    world.hurt(e, blow * (near ? 1.15 : 0.7), { el: 'fire', by: f.by, force: near ? 3 : 2, from: at, stagger: 350 });
    lightUp(e, 'fire', f.by);
  }
  woundDragon(at, r, blow * 1.15, 'fire');
}
function endStar(f: Flight) {
  f.over = true;
  const at = { x: f.x, y: f.y, z: f.z };
  show('implode', 'void', at, 420, 3.4);
  show('ring', 'void', { ...at, y: (floorAt(f.x, f.z, f.y) ?? f.y) + 0.05 }, 600, 3.6);
  sound('magicExplosion', at, 0.65, 40);
  for (const e of nearest(at, 3.4, undefined, 4)) { world.hurt(e, world.blow(f.by) * 0.6, { el: 'void', by: f.by, force: 2 }); lightUp(e, 'void', f.by); }
  woundDragon(at, 3, world.blow(f.by), 'void');
}

const solid = (f: Flight) => {
  const g = floorAt(f.x, f.z, f.y);
  return (g !== null && f.y <= g + 0.15) || !!GameMethods.mission?.struckBySpell?.(new THREE.Vector3(f.x, f.y, f.z));
};

export function stepFlights(dt: number) {
  if (dt <= 0) return;
  const now = worldNow();
  for (let i = flights.length - 1; i >= 0; i--) {
    const f = flights[i];
    const n = Math.max(1, Math.ceil((Math.hypot(f.vx, f.vy, f.vz) * dt) / 0.45));
    if (f.kind === 'ball') f.vy -= 5 * dt;
    if (f.kind === 'star') { const k = Math.exp(-0.9 * dt); f.vx *= k; f.vy *= k; f.vz *= k; }
    for (let k = 0; k < n && !f.over; k++) {
      f.x += (f.vx * dt) / n; f.y += (f.vy * dt) / n; f.z += (f.vz * dt) / n;
      if (f.kind === 'star') { if (solid(f)) f.y += 0.3; continue; }
      if (solid(f)) {
        if (f.kind === 'ball') endBall(f);
        else {
          f.over = true;
          show('burst', 'frost', f, 380, 1);
          sound('freezeShatter', f, 1.6, 20);
          lay('frost', { x: f.x, y: floorAt(f.x, f.z, f.y + 0.6) ?? f.y, z: f.z }, 1.5, 6000, f.by);
          freezeSea(f.x, f.z, 4);
        }
        break;
      }
      for (const e of nearest(f, f.r, undefined, 2.2)) {
        if (f.hit.has(e.id) || Math.abs(chest(e).y - f.y) > heightOf(e) * 0.75 + f.r) continue;
        f.hit.add(e.id);
        if (f.kind === 'ball') { endBall(f); break; }
        if (f.kind === 'spear') {
          world.hurt(e, world.blow(f.by) * f.worth, { el: 'frost', by: f.by, force: 2, from: { x: f.x - f.vx, y: f.y, z: f.z - f.vz } });
          show('burst', 'frost', chest(e), 300, 0.8);
          lightUp(e, 'frost', f.by, 0.6);
        } else if (f.kind === 'crescent') {
          const el = f.el === 'steel' || f.el === 'dust' ? null : f.el;
          world.hurt(e, world.blow(f.by) * f.worth, { el, by: f.by, force: 3, from: { x: f.x - f.vx, y: f.y, z: f.z - f.vz }, stagger: 400 });
          grow(e, f.by);
          if (el) lightUp(e, el, f.by);
        }
      }
      if (!f.over && f.dragon !== true && woundDragon(f, f.r, world.blow(f.by) * f.worth * 1.2, f.el)) { f.dragon = true; if (f.kind === 'ball') endBall(f); }
    }
    if (f.kind === 'star' && !f.over) {
      for (const e of nearest(f, f.r, undefined, 5)) {
        const x = f.x - e.position.x, z = f.z - e.position.z, d = Math.hypot(x, z);
        if (d > 0.9) { if (e.gripped) nudge(e, (x / d) * 14 * dt, 0, (z / d) * 14 * dt); else slideMob(e, x, z, Math.min(d, 1.5) * 0.5, now); }
      }
      if (now - f.born > f.life) endStar(f);
    } else if (!f.over && now - f.born > f.life) { if (f.kind === 'ball') endBall(f); else f.over = true; }
    if (f.over) flights.splice(i, 1);
  }
}

// ---- what lies on the ground

export function stepPatches() {
  const now = worldNow();
  for (let i = patches.length - 1; i >= 0; i--) {
    const p = patches[i];
    if (now > p.until) { patches.splice(i, 1); continue; }
    if (now < p.tick) continue;
    p.tick = now + 400;
    for (const e of nearest(p, p.r, undefined, 2)) lightUp(e, p.el, p.by, p.el === 'frost' ? 0.2 : 0.5);
  }
  for (let i = spikes.length - 1; i >= 0; i--) if (now > spikes[i].until) spikes.splice(i, 1);
}

export function clearSpells() {
  releaseAll();
  held.el = null;
  step.on = false;
  spikes.length = 0;
  queued = null;
  nextQuick = 0;
}
