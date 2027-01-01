// gun.ts — the bow gun: it lays itself where whoever steers is looking, or whoever stands at it, and its ball comes down there. Module state read
// each frame. Where a ball lands is told to whoever asked (onBlast), beside the mobs it hurts.
import * as THREE from 'three';
import { GameMethods } from '../GameMethods';
import { useGameStore } from '../store/useGameStore.tsx';
import { canPlayerDamage } from '../combat/targeting.ts';
import { mobsQuery } from '../ecs/world.js';
import { SEA_LEVEL } from '../world/oceanProfile.js';
import { surfaceBlockAt } from '../world/climate.js';
import { seaFaceAt } from '../world/seaFace.ts';
import { isTouchDevice } from '../input/touchDevice.ts';
import { GUNNER } from './deck.ts';
import { DECK, GUN } from './shipShape.js';
import { BODY_OVER_FEET_M, EYE_HEIGHT_M } from '../combat/swingOrigin.js';
import { players } from '../net/players.ts';
import { leadsWorld } from '../net/role.ts';
import { wrapAngle } from '../utils/maths.ts';

interface Vec { x: number; y: number; z: number }
export interface Ball {
  on: boolean; at: THREE.Vector3; v: THREE.Vector3; left: number;
  /** A friend's own, on their page: the leader flies the true one, and this one hurts only what that cannot. */
  told?: boolean;
  /** That true one, on the leader's page: the giant's soft places have felt it already, for the friend's page tells of them as of their spells, wherever the leader is. */
  theirs?: boolean;
}

const REST_S = 0.85, RECOIL_S = 0.5;
/** How far it carries: further from the air. */
const NEAR_M = 22, AFLOAT_M = 150, ALOFT_M = 260;
export const BALL_MPS = 74, DROP = 16;
const BLAST_M = 5;
const DAMAGE = 90;
/** The leader has no more than a note of an ordinary mob this far from its own player (net/mobSync.ts SHOW_M). */
const LEADER_SEES_M = 96;

export const gun = {
  yaw: 0, pitch: 0.12, recoil: 0,
  /** How far to starboard of her the view hangs, metres (ship.ts film), so that her mast does not stand before the mark. */
  shoulder: 0,
  /** Where a ball fired now would land, and whether anyone is at the wheel to fire it. */
  mark: new THREE.Vector3(), aimed: false,
  balls: Array.from({ length: 4 }, (): Ball => ({ on: false, at: new THREE.Vector3(), v: new THREE.Vector3(), left: 0 })),
  /** Shots landed, newest last, for what draws them (Shots.tsx), which empties it. */
  landed: [] as { x: number; y: number; z: number; water: boolean }[],
};
/** A ball is down, a friend's or one's own: whoever draws it is told, and the sea thrown up, or the ground struck, is heard. */
export function comesDown({ x, y, z }: Vec, water: boolean) {
  gun.landed.push({ x, y, z, water });
  useGameStore.getState().playSpatialSound?.(water ? 'splash' : 'slam', [x, y + 1.5, z], water ? 0.6 : 0.7, 90); // out of the ground it has struck, which would dull it
}
let rest = 0;
const STRIDE_M = 1.5;
let ship: { hull(): Readonly<{ x: number; y: number; z: number; yaw: number; sky: number }>; onShip(p: Vec, out: THREE.Vector3): THREE.Vector3 };
export const loadGun = (s: typeof ship) => { ship = s; };

const heard = new Set<(at: Vec, r: number) => void>();
/** Hear of every ball that lands: where, and how far it reaches. Answers the way to stop. */
export const onBlast = (cb: (at: Vec, r: number) => void) => { heard.add(cb); return () => { heard.delete(cb); }; };
/** Hear of every ball that this player fired, on their own page, as it lands. */
const own = new Set<(at: Vec) => void>();
export const onOwnBall = (cb: (at: Vec) => void) => { own.add(cb); return () => { own.delete(cb); }; };

const _g = new THREE.Vector3(), _f = new THREE.Vector3(), _q = new THREE.Vector3();

// How near the line of the look a thing must lie to be meant, radians. A thumb is wider than a mouse, and the one that aims
// has to come off the glass to fire while the other turns her: so on touch what was picked out stays picked out, until the
// look has gone well past it.
const PICK = 0.075, THUMB_PICK = 0.12, THUMB_HOLD = 0.14;
let held: Target | null = null;

/** What the look falls on: a mob near the line of it, else the ground or the water. `astern`: how far behind her the view hangs, 0 for whoever looks with their own eyes. */
function aim(camera: THREE.PerspectiveCamera, astern: number) {
  camera.getWorldDirection(_f);
  // The view hangs behind and over her (ship.ts film); the line is the one through the middle of that picture.
  const h = ship.hull(), FAR_M = h.sky ? ALOFT_M : AFLOAT_M;
  const flat = Math.hypot(_f.x, _f.z) || 1, sx = (-_f.z / flat) * gun.shoulder, sz = (_f.x / flat) * gun.shoulder;
  if (astern) _q.set(h.x + Math.sin(h.yaw) * 1.6 - _f.x * astern + sx, (h.sky ? h.y : SEA_LEVEL) + 8.2 - _f.y * astern, h.z + Math.cos(h.yaw) * 1.6 - _f.z * astern + sz);
  else ship.onShip(EYE, _q);
  const thumb = isTouchDevice();
  let best: Vec | null = null, off = thumb ? THUMB_PICK : PICK;
  for (const e of mobsQuery.entities as Iterable<{ position: Vec; health: number; isAlly?: boolean }>) {
    if (!(e.health > 0) || e.isAlly) continue;
    const dx = e.position.x - _q.x, dy = e.position.y - _q.y, dz = e.position.z - _q.z, d = Math.hypot(dx, dy, dz);
    if (d > FAR_M + astern) continue;
    const a = Math.acos(Math.min(1, (dx * _f.x + dy * _f.y + dz * _f.z) / d));
    if (a < off) { off = a; best = e.position; }
  }
  let led: Target | null = null;
  for (const list of lists.values()) for (const t of list) {
    const dx = t.x - _q.x, dy = t.y - _q.y, dz = t.z - _q.z, d = Math.hypot(dx, dy, dz);
    if (d > FAR_M + astern) continue;
    const kept = thumb && held !== null && (t === held || (t.x === held.x && t.z === held.z));
    const a = Math.acos(Math.min(1, (dx * _f.x + dy * _f.y + dz * _f.z) / d)) - (kept ? THUMB_HOLD : 0);
    if (a < off) { off = a; led = t; }
  }
  held = led;
  if (led) {
    // One that sails is led: the ball comes down where it will be.
    const t = Math.hypot(led.x - h.x, led.z - h.z) / BALL_MPS;
    gun.mark.set(led.x + (led.vx ?? 0) * t, led.y, led.z + (led.vz ?? 0) * t);
    return;
  }
  if (best) { gun.mark.set(best.x, best.y, best.z); return; }
  // Down the line until it meets the land or the sea.
  let d = astern + NEAR_M;
  const step = 4;
  for (; d < astern + FAR_M; d += step) {
    const x = _q.x + _f.x * d, y = _q.y + _f.y * d, z = _q.z + _f.z * d;
    if (y < SEA_LEVEL + 0.4 || y < (surfaceBlockAt(x, z).groundY as number) + 0.5) break;
  }
  const x = _q.x + _f.x * d, z = _q.z + _f.z * d;
  gun.mark.set(x, Math.max(SEA_LEVEL, surfaceBlockAt(x, z).groundY as number), z);
}
/** A thing a ball may be wanted for that is no mob: barrels, a lamp in a cave, a ship. `vx` and `vz` when it sails, and `meets`
 *  whether a ball at a place has struck it, where it is not ground. */
export interface Target extends Vec { vx?: number; vz?: number; meets?(p: Vec): boolean; /** A spell came down at `p`: whether it is this one's, which has felt it then. */ spell?(p: Vec): boolean }
const lists = new Map<string, readonly Target[]>();
/** Whoever owns some keeps their own list, under their name, and may move what is in it. */
export const setTargets = (list: readonly Target[], owner: string) => { lists.set(owner, list); };
export const spellAt = (p: Vec) => { for (const list of lists.values()) for (const t of list) if (t.spell?.(p)) return true; return false; };

const ASTERN_M = 19;
/** The gunner's own eye, in her space. */
const EYE = { x: GUNNER.x, y: DECK.fore + BODY_OVER_FEET_M + EYE_HEIGHT_M, z: GUNNER.z };
/** `camera`: whoever mans it looks through it, from the wheel or `at` the gun itself. */
export function stepGun(dt: number, camera: THREE.PerspectiveCamera | null, manned: boolean, at = false) {
  rest = Math.max(0, rest - dt);
  gun.recoil = Math.max(0, gun.recoil - dt / RECOIL_S);
  gun.aimed = manned;
  if (manned && camera) {
    aim(camera, at ? 0 : ASTERN_M + 5 * ship.hull().sky);
    ship.onShip(GUN, _g);
    const dx = gun.mark.x - _g.x, dz = gun.mark.z - _g.z;
    const yaw = Math.atan2(-dx, -dz) - ship.hull().yaw, k = 1 - Math.exp(-14 * dt);
    gun.yaw += wrapAngle(yaw - gun.yaw) * k;
    gun.pitch += (0.06 + Math.min(0.3, Math.hypot(dx, dz) / 420) - gun.pitch) * k;
  }
  for (const b of gun.balls) {
    // In strides shorter than anything it could hit: on a slow frame it would else be through a lamp and out behind it.
    const strides = b.on ? Math.max(1, Math.ceil((b.v.length() * dt) / STRIDE_M)) : 0;
    for (let i = 0; i < strides && b.on; i++) fly(b, dt / strides);
  }
}
function fly(b: Ball, dt: number) {
  const met = fall(b, dt);
  if (met || struck(b)) land(b, met === 'water');
}
/** A ball `dt` seconds on: what stopped it, or null while it flies. */
export function fall(b: Ball, dt: number): 'water' | 'ground' | null {
  b.v.y -= DROP * dt;
  b.at.addScaledVector(b.v, dt);
  b.left -= dt;
  const ground = surfaceBlockAt(b.at.x, b.at.z).groundY as number, face = seaFaceAt(b.at.x, b.at.z);
  if (b.at.y < face && ground < face) return 'water';
  return b.left <= 0 || b.at.y < ground + 0.4 ? 'ground' : null;
}
function struck({ at: p, theirs }: Ball) {
  for (const e of mobsQuery.entities) {
    if (canPlayerDamage(e) && !e.isAlly && Math.hypot(e.position.x - p.x, e.position.y + 0.5 - p.y, e.position.z - p.z) < 1.8) return true;
  }
  for (const list of lists.values()) if (list.some((t) => t.meets?.(p))) return true;
  // The giant stops a ball with its shell, and claw, buds and eyes feel one as a spell: under a weight of 1 no other place is asked (missions/missions.ts),
  // and one of 0 only stops there.
  return !!GameMethods.mission?.struckBySpell(p, theirs ? 0 : 0.99);
}
function land(b: Ball, water: boolean) {
  b.on = false;
  const at = { x: b.at.x, y: b.at.y, z: b.at.z };
  comesDown(at, water);
  const leader = b.told ? players().find((p) => p.id === 0) : null;
  for (const e of [...(mobsQuery.entities as Iterable<{ id: unknown; position: Vec; health: number; isAlly?: boolean; remote?: boolean; mission?: unknown }>)]) {
    if (!(e.health > 0) || e.isAlly) continue;
    if (b.told && (e.remote || e.mission || !leader || Math.hypot(e.position.x - leader.x, e.position.z - leader.z) < LEADER_SEES_M)) continue;
    const d = Math.hypot(e.position.x - at.x, e.position.y - at.y, e.position.z - at.z);
    if (d < BLAST_M) (GameMethods as { damageMob?: (...a: unknown[]) => void }).damageMob?.(e.id, Math.round(DAMAGE * (1 - 0.5 * (d / BLAST_M))), 'physical', 'player');
  }
  if (!b.told) heard.forEach((cb) => cb(at, BLAST_M));
  if (!b.theirs) own.forEach((cb) => cb(at));
}

/** Fire, if it is loaded. */
export function fire() {
  if (rest > 0) return false;
  const b = gun.balls.find((x) => !x.on);
  if (!b) return false;
  rest = REST_S;
  gun.recoil = 1;
  ship.onShip(GUN, _g);
  const t = Math.max(0.3, _g.distanceTo(gun.mark) / BALL_MPS);
  b.v.copy(gun.mark).sub(_g).divideScalar(t);
  b.v.y += 0.5 * DROP * t;
  b.at.copy(_g).addScaledVector(b.v, 0.02);
  b.on = true;
  b.told = !leadsWorld();
  b.theirs = false;
  b.left = t + 0.6;
  return true;
}
