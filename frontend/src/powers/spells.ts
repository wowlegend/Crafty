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
import { BASE_CAPSULE, BEAST_FORMS } from '../game/beasts.ts';
import { slideMob } from '../game/mobSlide.ts';
import { notifyDenied } from '../store/denyToast.js';
import { bodyRadius } from '../game/mobSlide.ts';
import { canPlayerDamage } from '../combat/targeting.ts';
import { feetUnderEye, lineOpen } from '../combat/blowPath.ts';
import { BOSS_BODY_RADIUS, bossCombat, type BossCombat } from '../game/bossCombat.ts';
import { freezeSea } from '../arms/iceWalk.ts';
import { deeds } from '../game/playerDeeds.ts';
import { me } from '../net/players.ts';
import { mayFlash } from '../net/gentle.ts';
import { net } from '../net/role.ts';
import { EVENTS, emit } from '../game/eventBus.ts';
import { spreadsTo } from '../world/onTheGround.ts';
import { getInput } from '../input/inputState.ts';
import { GREATS } from '../motion/casts.ts';
import { isInputLive } from '../input/inputLive.ts';
import { QUICK_SHARE, SPELL, type Cast } from './elements.ts';
import { asks, fling as letFly, grip, heightOf, heldAt, nudge, putDown } from './bodies.ts';
import { lightBlade, takeInHand } from './caster.ts';
import { eye } from './eye.ts';
import { along, grow, inOpen, lightUp, mayHold, nearDragon, nearest, opens, rings, setsOut, woundDragon, world } from './deeds.ts';
import { bites, goesOff, pounds, slash, sound, stop } from './weight.ts';
import { build, cursed, woken } from './build.ts';
import { ELEMENT_AT } from './book.ts';
import { clearOwn, flights, later, lay, middle, patches, show, stage, stand, type Flight, type Mirrored } from './stage.ts';

/** What each costs. A stream's is a second of it; a great one's is on top of the quick one that began it. */
export const COST: Readonly<Record<Cast, { quick: number; great: number }>> = Object.freeze({
  fire: { quick: 10, great: 15 }, frost: { quick: 8, great: 18 }, storm: { quick: 12, great: 14 }, void: { quick: 14, great: 10 },
});
/** An awakened Heart casts for nothing. */
const pay = (n: number) => woken() || (cursed('blood') ? payInBlood(n) : !!S().useMana?.(n));
/** Blood Price: a spell costs life, a share of it for each mana, and the last of it is not for sale. */
const LIFE_A_MANA = 0.0032;
function payInBlood(n: number) {
  const { playerHealth: hp, maxHealth } = S(), cost = maxHealth * n * LIFE_A_MANA;
  if (hp <= cost + 1) return false;
  useGameStore.setState({ playerHealth: Math.max(1, Math.round(hp - cost)) });
  return true;
}
/** Whom a rune's great spell falls on: a monster, or the nearest of the dragon. */
export interface Quarry { position: Point }
/** What the runes make of a spell (moments.ts, which builds on this and so hands itself in). */
export const hooks: { thrown(el: Cast): boolean; arrived(el: Cast): void; replaces(el: Cast, somebody: boolean): boolean; sent(el: Cast, on: Quarry | null): void; planted(e: Mob | BossCombat, el: Cast, n: number): void } = { thrown: () => false, arrived: () => {}, replaces: () => false, sent: () => {}, planted: () => {} };
/** Between two quick spells, and how long a press is held before it means the great one. */
const PACE_MS = 330;
export const HOLD_MS = 240;

const _a = new THREE.Vector3(), _b = new THREE.Vector3();
const S = () => useGameStore.getState();
export const playerBody = () => S().playerRigidBodyRef?.current ?? null;
export const floorAt = (x: number, z: number, y: number) => { const s = S(); const g = floorUnderPoint(s.getMobFloor, s.getMobGroundLevel, x, z, y); return Number.isFinite(g) ? (g as number) : null; };
/** How high over the ground the middle of the player's body is as it stands: a beast's is its own. */
export const stands = () => { const { activeBeastForm } = S(), c = activeBeastForm ? BEAST_FORMS[activeBeastForm] : BASE_CAPSULE; return c.halfHeight + c.radius + 0.05; };
const chest = (e: Mob): Point => middle(e, heightOf(e));
const spot = (on: Mob | Point): Point => ('position' in on ? chest(on) : on);

/** Whether a wall leaves the player's eye a way to it. */
const inSight = (e: Mob) => opens(eye.at, e, feetUnderEye(eye.at.y));
/** Of what a quick spell is worth on a monster, what it is on the dragon, which gives it more to meet: about one blow, whichever it is. */
const ON_DRAGON = 1.3;
/** The hostile body nearest the middle of the view within `far` metres and `wide` radians, and behind no wall, or null. */
export function aimed(far: number, wide: number): Mob | null {
  let best: Mob | null = null, score = wide;
  for (const e of mobsQuery.entities) {
    if (!mayHold(e)) continue;
    const c = chest(e);
    _a.set(c.x - eye.at.x, c.y - eye.at.y, c.z - eye.at.z);
    const d = _a.length();
    if (d > far || d < 0.3) continue;
    const off = Math.max(0, _a.angleTo(eye.dir) - Math.atan(Math.max(bodyRadius(e), heightOf(e) * 0.4) / d)) + d * 0.0025;
    if (off < score && inSight(e)) { score = off; best = e; }
  }
  return best;
}
const partInSight = (p: Point) => lineOpen(S().getMobFloor, eye.at.x, eye.at.y, eye.at.z, p.x, p.y, p.z) && (GameMethods.wallBetween?.(eye.at, p) ?? null) === null;
/** The part of the dragon that is nearest the middle of the view, by the same measure. */
function dragonAimed(far: number, wide: number): Quarry | null {
  if (!bossCombat.active || !(bossCombat.health > 0)) return null;
  let best: Quarry | null = null, score = wide;
  for (const p of bossCombat.hitPoints) {
    const d = _a.set(p.x - eye.at.x, p.y - eye.at.y, p.z - eye.at.z).length(), off = _a.angleTo(eye.dir) - Math.atan(BOSS_BODY_RADIUS / d);
    if (d <= far + BOSS_BODY_RADIUS && off < score && partInSight(p)) { score = off; best = { position: { ...p } }; }
  }
  return best;
}
const quarry = () => aimed(24, 0.45) ?? dragonAimed(24, 0.45);
/** Where the view meets the ground or a wall, or `far` metres on. */
function looksAt(far: number): Point {
  const hit = GameMethods.castWorldRay?.(eye.at, eye.dir, far);
  return _b.copy(eye.dir).multiplyScalar(hit?.toi ?? far).add(eye.at);
}

const _sight = new THREE.Vector3();
/** Where a spell sent at `to` leaves from: the hand, or the eye's own line where a ledge, a sill or a wall's top the hero sees over would
 *  stop it on its way from the hand. What the sight is on is what the spell meets. */
function sendsFrom(from: Point, to: Point): Point {
  if (from !== eye.hand) return from;
  const x = to.x - from.x, y = to.y - from.y, z = to.z - from.z, d = Math.hypot(x, y, z), far = Math.min(d - 2, 14);
  for (let m = 0.45; m < far; m += 0.45) {
    const at = from.y + (y / d) * m, g = floorAt(from.x + (x / d) * m, from.z + (z / d) * m, at);
    if (g !== null && at <= g + 0.2) return _sight.copy(eye.dir).multiplyScalar(0.7).add(eye.at);
  }
  return from;
}

/** In a friendly battle: whether a spell from `from` to `to` met the other player on its way (net/duelRun.ts). */
function meetsRival(from: Point, to: Point, r: number) {
  if (!net.boltHits) return false;
  const n = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z)));
  for (let i = 1; i <= n; i++) if (net.boltHits({ x: from.x + ((to.x - from.x) * i) / n, y: from.y + ((to.y - from.y) * i) / n, z: from.z + ((to.z - from.z) * i) / n }, r)) return true;
  return false;
}

const fly = (f: Partial<Flight> & Pick<Flight, 'kind' | 'el' | 'vx' | 'vy' | 'vz' | 'life' | 'r'>, from: Point = eye.hand) => {
  const it: Flight = { x: from.x, y: from.y, z: from.z, born: worldNow(), hit: new Set(), worth: 1, by: 'player', size: 1, ...f };
  flights.push(it);
  return it;
};

/**
 * The quick spells. `k` is how strong this one is, `on` whom or what it is for (else who is in view), `from` where it leaves from
 * (else the hand): the runes throw them too.
 */
export const QUICK: Record<Cast, (k?: number, on?: Mob | Point | null, from?: Point) => void> = {
  fire(k = 1, on = null, from = eye.hand) {
    const e = on ?? aimed(34, 0.07), to = e ? spot(e) : looksAt(34), size = 0.6 + 0.4 * k;
    from = sendsFrom(from, to);
    _a.set(to.x - from.x, to.y - from.y, to.z - from.z).normalize().multiplyScalar(30);
    fly({ kind: 'ball', el: 'fire', vx: _a.x, vy: _a.y + 0.6, vz: _a.z, life: 1700, r: 0.55, worth: k, size }, from);
    sound('ignite', from, 1.1, 20);
  },
  frost(k = 1, on = null, from = eye.hand) {
    const e = on ?? aimed(40, 0.05), to = e ? spot(e) : looksAt(40);
    from = sendsFrom(from, to);
    _a.set(to.x - from.x, to.y - from.y, to.z - from.z).normalize().multiplyScalar(52);
    fly({ kind: 'spear', el: 'frost', vx: _a.x, vy: _a.y, vz: _a.z, life: 850, r: 0.75, worth: k, size: 0.6 + 0.4 * k }, from);
    sound('hookShot', from, 1.5, 20);
    sound('freeze', from, 2, 14);
  },
  storm(k = 1, on = null, from = eye.hand) {
    let e = on && !('position' in on) ? null : on ?? aimed(28, 0.13);
    const blow = world.blow('player') * QUICK_SHARE.storm * k, to = e ? chest(e) : { ...(on as Point | null) ?? looksAt(26) }, way = _a.set(to.x - from.x, to.y - from.y, to.z - from.z), far = way.length();
    // It ends at the first thing on its way: a mission's own, the dragon, or one it was not sent at, a crust or an ox.
    let rang = false;
    const end = along(from, way.normalize(), far, (p) => {
      const other = e ? undefined : nearest(p, 0.4, undefined, 1.6, canPlayerDamage)[0];
      if (other) e = other;
      return !!other || (rang = rings(p)) || nearDragon(p, 0.6);
    });
    if (end !== null) Object.assign(to, { x: from.x + way.x * end, y: from.y + way.y * end, z: from.z + way.z * end });
    show('bolt', 'storm', { ...from }, 260, 0.75 + 0.4 * k, to);
    sound('zap', from, 0.8, 30);
    meetsRival(from, to, 1.2);
    if (!rang && woundDragon(to, 2.2, blow * ON_DRAGON, 'storm')) return;
    show('burst', 'storm', to, 260, 0.9);
    if (!e || rang) return;
    world.hurt(e, blow, { el: 'storm', by: 'player', force: 2, stagger: 260 });
    const met = lightUp(e, 'storm');
    if (met === 'run' || met === 'blast') return;
    const struck = e, next = nearest(e.position, 8, e).find((o) => opens(struck.position, o));
    if (next) {
      world.show('bolt', e, { to: next, size: 1 });
      later(90, () => { world.hurt(next, blow * 0.53, { el: 'storm', by: 'player', force: 1 }); lightUp(next, 'storm'); });
    }
  },
  void(k = 1, on = null, from = eye.hand) {
    if (on) { const c = spot(on); _a.set(c.x - from.x, c.y - from.y, c.z - from.z).normalize(); } else _a.copy(eye.dir);
    fly({ kind: 'star', el: 'void', vx: _a.x * 11, vy: _a.y * 11, vz: _a.z * 11, life: 1500, r: 2 + 3 * k, worth: k, size: 0.6 + 0.4 * k }, from);
    sound('rune', from, 0.7, 24);
  },
};

// ---- the great ones

/** The great spell being held, if one is. `u` runs 0 to 1 as it gathers, for the drawing. */
export const held: { el: Cast | null; from: number; to: Point | null; own: boolean } = { el: null, from: 0, to: null, own: true };

/** `rivalMs`: a blow of it counts this often in a friendly battle, where each takes as much as a whole spell. */
const STREAM = { m: 9, arc: 0.36, everyMs: 110, worth: 0.26, rivalMs: 500 };
let streamed = 0, rangAt = 0, seared = 0;
function stream() {
  const now = worldNow();
  if (now < streamed) return;
  streamed = now + STREAM.everyMs;
  // Out of mana it goes out, and only a new press lights it again.
  if (!pay(COST.fire.great * STREAM.everyMs / 1000)) { delete down.fire; letGo('fire'); notifyDenied('no-mana'); return; }
  for (const e of nearest(eye.at, STREAM.m, undefined, 6)) {
    if (!inSight(e)) continue;
    const c = chest(e);
    _a.set(c.x - eye.at.x, c.y - eye.at.y, c.z - eye.at.z);
    const d = _a.length();
    if (_a.angleTo(eye.dir) - Math.atan(bodyRadius(e) / Math.max(0.5, d)) > STREAM.arc) continue;
    world.hurt(e, world.blow('player') * STREAM.worth, { el: 'fire', by: 'player', quiet: true });
    lightUp(e, 'fire', 'player', 0.4);
    slideMob(e, eye.dir.x, eye.dir.z, 0.1, now);
  }
  if (now - seared >= STREAM.rivalMs && net.swing?.(eye.at, eye.dir, STREAM.m, STREAM.arc, 'spell')) seared = now;
  woundDragon(_b.copy(eye.dir).multiplyScalar(5).add(eye.at), 4.5, world.blow('player') * STREAM.worth, 'fire', true, eye.at);
  // It licks the ground where it falls, and a mission's own thing in it takes it as a blow, though not at every breath.
  const hit = GameMethods.castWorldRay?.(eye.at, eye.dir, STREAM.m);
  if (now >= rangAt && along(eye.hand, eye.dir, hit?.toi ?? STREAM.m, rings) !== null) rangAt = now + 600;
  if (hit) lay('fire', _b.copy(eye.dir).multiplyScalar(hit.toi).add(eye.at), 1.1, 2600, 'player');
  lightBlade('fire');
}
const DOWN = { x: 0, y: -1, z: 0 };
const RIDGE = { m: 11, everyM: 1.15, mps: 26, worth: 1.5, standsMs: 7000 };
/** Ice standing out of the ground: what blocks and what is stood on (wall.ts gives each its body). */
export interface Spike extends Point, Mirrored { from: number; until: number; yaw: number; h: number; seed: number }
export const spikes: Spike[] = [];
function ridge() {
  const flat = Math.hypot(eye.dir.x, eye.dir.z) || 1;
  const dx = eye.dir.x / flat, dz = eye.dir.z / flat, b = playerBody()?.translation();
  if (!b) return;
  const seen = new Set<Mob>();
  let y = b.y - 0.9, rang = false, met = false, dragon = false;
  sound('freeze', b, 0.8, 40);
  S().triggerCameraShake?.(1.1);
  for (let m = 1.8, i = 0; m <= RIDGE.m; m += RIDGE.everyM, i++) {
    const x = b.x + dx * m, z = b.z + dz * m;
    const ground = (at: number, to: number) => {
      // Over ice that stands already it grows from the same ground: that column is a wall now (wall.ts).
      const ice = spikes.find((s) => Math.hypot(s.x - at, s.z - to) < 1.6);
      if (ice) return ice.y;
      // A deck or a giant's back is in no column of the land.
      const land = floorAt(at, to, y + 1.2), deck = GameMethods.castWorldRay?.({ x: at, y: y + 1.6, z: to }, DOWN, 3.2);
      return deck ? Math.max(land ?? -Infinity, y + 1.6 - deck.toi) : land;
    };
    const g = ground(x, z), back = RIDGE.everyM, up = { x, y: y + 0.6, z };
    // It stops at a wall: at a block between two spikes, and at a house's, which is not ground.
    if (g === null || Math.max(g, ground(x - dx * back / 2, z - dz * back / 2) ?? g) > y + 1.6) break;
    if ((GameMethods.wallBetween?.({ x: x - dx * back, y: up.y, z: z - dz * back }, up) ?? null) !== null) break;
    y = Math.max(g, y - 1.4);
    const at = { x, y, z };
    later((m / RIDGE.mps) * 1000, () => {
      const now = worldNow();
      stand(spikes, 26, { ...at, from: now, until: now + RIDGE.standsMs, yaw: Math.atan2(dx, dz), h: 1.3 + 0.9 * Math.min(1, i / 5) + 0.3 * Math.sin(i * 2.4), seed: Math.random() });
      show('spike', 'frost', at, 500, 1.2);
      if (i % 2 === 0) sound('blockBreak', at, 1.5, 25);
      for (const e of inOpen({ x, y: at.y + 0.9, z }, 1.5, 3)) {
        if (seen.has(e)) continue;
        seen.add(e);
        world.hurt(e, world.blow('player') * RIDGE.worth, { el: 'frost', by: 'player', force: 4, from: { x: x - dx, y, z: z - dz }, toss: 1.6, stagger: 700 });
        lightUp(e, 'frost', 'player', 1);
      }
      met ||= meetsRival(at, at, 1.8);
      dragon ||= woundDragon(at, 1.6, world.blow('player') * 1.8, 'frost');
      rang ||= rings({ x, y: at.y + 0.9, z });
    });
  }
  freezeSea(b.x + dx * 6, b.z + dz * 6, 6.5);
}

const STEP = { m: 17, wide: 1.7, worth: 1.15, ring: 3.4, ringWorth: 0.8, ms: 95 };
/** The storm step under way: from and to, for PowersRig to carry the body and the drawing to follow. */
export const step: { on: boolean; from: THREE.Vector3; to: THREE.Vector3; at: number; onto: Mob | null } = { on: false, from: new THREE.Vector3(), to: new THREE.Vector3(), at: 0, onto: null };
const _from = new THREE.Vector3(), _way = new THREE.Vector3(), _level = new THREE.Vector3();
/** How far the way is clear for the feet, the middle and the head. A rise of the land under the feet is gone over, as one walks over it. */
function clearFor(way: THREE.Vector3, far: number) {
  for (const dy of [-0.55, 0, 0.6]) {
    const hit = GameMethods.castWorldRay?.({ x: _from.x, y: _from.y + dy, z: _from.z }, way, far + 0.6);
    if (!hit) continue;
    const m = hit.toi + 0.3, y = _from.y + dy + way.y * m, g = dy < 0 ? floorAt(_from.x + way.x * m, _from.z + way.z * m, y + 0.6) : null;
    if (g === null || g < y - 0.2 || g > y + 0.7) far = Math.min(far, Math.max(0, hit.toi - 0.6));
  }
  return far;
}
/** Where a step would end: before the monster in view, else where the look ends, as far as the way is clear. */
function stepTo(out: THREE.Vector3): Mob | null {
  const b = playerBody()?.translation();
  if (!b) return null;
  _from.set(b.x, b.y, b.z);
  const e = aimed(STEP.m + 2, 0.2);
  if (e) _way.set(e.position.x - b.x, e.position.y + 0.4 - b.y, e.position.z - b.z);
  else {
    // As the body stands there: a glance at the ground ahead is a way along it, and not into it.
    const to = looksAt(STEP.m), g = floorAt(to.x, to.z, to.y + 0.5);
    _way.set(to.x - b.x, Math.max(to.y - eye.at.y, g === null || g > to.y + 0.5 ? -Infinity : g + stands() - b.y), to.z - b.z);
  }
  let far = e ? Math.max(0, _way.length() - 1.7 - bodyRadius(e)) : Math.min(STEP.m, _way.length());
  _way.normalize();
  const clear = clearFor(_way, far), flat = Math.hypot(_way.x, _way.z);
  // Down over an edge: level out past it first.
  if (clear < far - 0.5 && _way.y < 0 && flat > 0.1) {
    const past = clearFor(_level.set(_way.x / flat, 0, _way.z / flat), far * flat);
    if (past > clear) { _way.copy(_level); far = past; } else far = clear;
  } else far = clear;
  const dragon = along(_from, _way, far, (p) => nearDragon(p, 1.2));
  if (dragon !== null) far = Math.max(0, dragon - 0.5);
  setDown(out, _from, _way, far);
  return e;
}
/** `far` along the way, on the floor there; or as far short of it as its floor is no more than a step up: the rays pass beside a trunk or a wall that
 *  the body would end inside of, and its top is a crown or the hill over a cave. */
export function setDown(out: THREE.Vector3, from: THREE.Vector3, way: THREE.Vector3, far: number) {
  for (let m = far; m > 0; m -= 0.5) {
    out.copy(from).addScaledVector(way, m);
    const g = floorAt(out.x, out.z, out.y), up = g === null ? 0 : g + stands() - out.y;
    if (up < STEP_UP) { out.y += Math.max(0, up); return; }
  }
  out.copy(from);
}
/** A body that is carried goes over what rises under it, and not through. */
export function overGround(p: THREE.Vector3) {
  const g = floorAt(p.x, p.z, p.y), up = g === null ? 0 : g + stands() - p.y;
  if (up > 0 && up < STEP_UP) p.y += up;
  return p;
}
export const STEP_UP = 1.2;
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
  slash(2, step.from);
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
  goesOff('storm', 2, at);
  s.triggerBloomSpike?.(90);
  if (onto) stop(80);
  for (const e of inOpen(at, STEP.ring, 3.5)) {
    if (e === onto) continue;
    world.hurt(e, world.blow('player') * STEP.ringWorth, { el: 'storm', by: 'player', force: 3, from: at, stagger: 500 });
    lightUp(e, 'storm', 'player', 0.8);
  }
  meetsRival(at, at, STEP.ring);
  woundDragon(at, STEP.ring, world.blow('player') * 1.8, 'storm');
  _way.subVectors(at, step.from);
  const len = _way.length();
  if (len > 0.1) along(step.from, _way.divideScalar(len), len + 1.6, rings);
  hooks.arrived('storm');
}

/** Move the body along the step: PowersRig calls it every frame. */
export function carryStep() {
  if (!step.on) return;
  const b = playerBody();
  if (!b || !S().isAlive) { step.on = false; return; }
  const u = Math.min(1, (worldNow() - step.at) / STEP.ms);
  overGround(_a.lerpVectors(step.from, step.to, u));
  GameMethods.carry?.({ x: _a.x, y: _a.y, z: _a.z });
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
  setsOut();
  const sends = () => { if (!hooks.thrown(el)) QUICK[el](); };
  sends();
  if (cursed('blood')) later(190, sends);
  cast(el);
  return true;
}
/** What every spell does to the caster: the blade takes its element, the quests count it, the body throws it. */
function cast(el: Cast, great = false) {
  show('flash', el, { ...eye.hand }, 110, 0.32);
  show('motes', el, { ...eye.hand }, 300, 0.7);
  lightBlade(el);
  S().onSpellCast?.();
  deeds.casts += 1; // a friend's screen moves the hand by it
  GameMethods.castPose?.(great ? GREATS[el] : el);
  GameMethods.mission?.cast?.(el, eye.hand, eye.dir);
}

export function press(el: Cast) {
  if (GameMethods.ship?.steering()) return; // both hands are on her wheel, and a click is her gun's
  if (!build.open.includes(el)) { notifyDenied('element-shut', String(ELEMENT_AT[el])); return; }
  if (S().activeSpell !== SPELL[el]) S().setActiveSpell?.(SPELL[el]);
  takeInHand(el);
  down[el] = worldNow();
  castQuick(el);
}
export function release(el: Cast) {
  // Let go behind a panel or a film: as with the sword's heavy, what was held is called off and never thrown.
  if (!isInputLive(S(), getInput().active)) { callOff(); return; }
  const at = down[el];
  delete down[el];
  if (at !== undefined && held.el === el) letGo(el);
}
/** Nothing is held any more, and nothing is sent: a panel opened, the window was lost, the player fell. */
export function callOff() {
  for (const k of Object.keys(down)) delete down[k as Cast];
  queued = null;
  held.el = null;
  if (hand.mob) putDown(hand.mob);
  hand.mob = hand.rock = hand.wants = hand.toss = null;
}

function begin(el: Cast) {
  // A rune's own great spell wants somebody to fall on, or a thing of the mission's that takes a blow, the giant's back or a bell.
  const own = !hooks.replaces(el, !!quarry() || !!GameMethods.mission?.aimsPast?.(eye.at, eye.dir, null));
  // The hand is paid for as it takes hold; the others as they are let go.
  if (el === 'void' && own && !pay(COST.void.great)) { delete down.void; notifyDenied('no-mana'); return; }
  held.el = el;
  held.from = worldNow();
  held.to = null;
  held.own = own;
  if (el === 'void' && own) takeHold();
  if (el === 'fire' && held.own) sound('dragonBreath', eye.hand, 1.4, 24);
  else sound('rune', eye.hand, el === 'storm' ? 1.6 : 1, 16);
}
function letGo(el: Cast) {
  held.el = null;
  if (el === 'fire' && held.own) return;
  if (el === 'void' && held.own) { throwHeld(eye.dir); return; }
  if (!pay(COST[el].great)) { notifyDenied('no-mana'); return; }
  setsOut();
  if (!held.own) { const sends = () => hooks.sent(el, quarry()); sends(); if (cursed('blood')) later(420, sends); } else if (el === 'frost') ridge(); else stormStep();
  cast(el, true);
}

// ---- the hand (void, held): it takes whoever is in view, or a stone out of the ground, and throws it when it is let go
/** What the hand holds: a body (bodies.ts carries it) or a stone; `wants` is a body a friend's
 *  browser has been asked for, and `toss` the way it is to go if the hand let go before it came. */
export const hand: { mob: Mob | null; rock: Point | null; wants: Mob | null; toss: Point | null; since: number } = { mob: null, rock: null, wants: null, toss: null, since: 0 };
const HAND_M = 3.4, WAIT_MS = 600;
function takeHold(e = aimed(16, 0.4)) {
  hand.since = worldNow();
  emit(EVENTS.verbUsed, 'grab');
  hand.wants = hand.toss = null;
  if (e && grip(e)) {
    hand.mob = e;
    show('ring', 'void', { x: e.position.x, y: e.position.y - 0.45, z: e.position.z }, 520, 1.8);
    show('motes', 'void', chest(e), 420, 1.2);
  } else if (e && asks(e)) hand.wants = e;
  else {
    const b = playerBody()?.translation();
    if (!b) return;
    const x = b.x + eye.dir.x * 2.4, z = b.z + eye.dir.z * 2.4, g = floorAt(x, z, b.y) ?? b.y - 0.9;
    hand.rock = { x, y: g + 0.1, z };
    show('burst', 'dust', { x, y: g + 0.2, z }, 420, 2);
    sound('blockBreak', hand.rock, 0.6, 30);
  }
  sound('rune', eye.hand, 0.8, 20);
}
/** Throw what the hand holds along `dir`; looking down brings it down. False when it holds nothing. */
export function throwHeld(dir: { x: number; y: number; z: number }): boolean {
  const e = hand.mob, k = hand.rock;
  hand.mob = hand.rock = null;
  if (held.el === 'void') held.el = null;
  if (hand.wants) hand.toss = { x: dir.x, y: dir.y, z: dir.z };
  if (!e && !k) return false;
  const at = aimedPast(e);
  const from = e ? e.position : k!, to = at ? chest(at) : { x: eye.at.x + dir.x * 24, y: eye.at.y + dir.y * 24, z: eye.at.z + dir.z * 24 };
  const x = to.x - from.x, y = to.y - from.y, z = to.z - from.z, d = Math.hypot(x, y, z) || 1;
  sound('hurl', from, 0.9, 40);
  S().triggerCameraShake?.(0.9);
  setsOut();
  if (e) letFly(e, { x: x / d, y: y / d, z: z / d }, 'player', 2);
  else flights.push({ kind: 'rock', el: 'dust', x: k!.x, y: k!.y, z: k!.z, vx: (x / d) * 27, vy: (y / d) * 27 + 2, vz: (z / d) * 27, born: worldNow(), life: 1700, r: 0.9, hit: new Set(), worth: 1.8, by: 'player', size: 1.5 });
  cast('void', true);
  return true;
}
/** Whoever is in view behind the one that is held. */
function aimedPast(but: Mob | null) {
  let best: Mob | null = null, score = 0.22;
  for (const e of mobsQuery.entities) {
    if (e === but || !mayHold(e)) continue;
    const c = chest(e);
    _a.set(c.x - eye.at.x, c.y - eye.at.y, c.z - eye.at.z);
    const d = _a.length(), off = _a.angleTo(eye.dir) + d * 0.004;
    if (d > 4 && d < 30 && off < score && inSight(e)) { score = off; best = e; }
  }
  return best;
}
/** Every frame it holds something: before the eye, and never through the ground or a wall. */
function carryHeld(dt: number) {
  if (hand.wants) {
    const e = hand.wants, way = hand.toss, late = worldNow() - hand.since > WAIT_MS;
    if (e.remote && !late) return;
    takeHold(late ? null : e);
    if (way) throwHeld(way);
  }
  if (!hand.mob && !hand.rock) return;
  const r = hand.mob ? bodyRadius(hand.mob) : 0.3, before = GameMethods.castWorldRay?.(eye.at, eye.dir, HAND_M + 2 * r)?.toi ?? Infinity;
  const far = Math.max(0.6, Math.min(HAND_M + r, before - r)), x = eye.at.x + eye.dir.x * far, z = eye.at.z + eye.dir.z * far;
  const g = floorAt(x, z, eye.at.y) ?? -Infinity, y = Math.max(g + 0.9, eye.at.y + eye.dir.y * far - 0.4 + Math.sin(worldNow() * 0.005) * 0.1), k = 1 - Math.exp(-dt * 12);
  if (hand.mob) { if (!heldAt(hand.mob, x, y, z, k)) { hand.mob = null; if (held.el === 'void') held.el = null; delete down.void; } return; } // it died there: the next one is a new press
  const it = hand.rock!;
  it.x += (x - it.x) * k; it.y += (y - it.y) * k; it.z += (z - it.z) * k;
}

const _to = new THREE.Vector3();
/** One frame of what is held. */
export function stepHeld(dt: number) {
  carryHeld(dt);
  const now = worldNow();
  if (queued && now >= nextQuick) { const el = queued; queued = null; if (down[el] !== undefined || now - nextQuick < 200) castQuick(el); }
  if (!held.el) for (const k of Object.keys(down) as Cast[]) if (now - down[k]! >= HOLD_MS && now >= nextQuick - 120) { begin(k); break; }
  if (!held.el) return;
  if (!held.own) return;
  if (held.el === 'fire') stream();
  else if (held.el === 'storm') { stepTo(_to); held.to = { x: _to.x, y: _to.y - stands() + 0.05, z: _to.z }; }
}

// ---- what flies

function endBall(f: Flight, on?: Mob) {
  f.over = true;
  // Orbit sends lightning and the void as balls too.
  const el = f.el as Cast, share = QUICK_SHARE[el], r = 2.9, at = { x: f.x, y: f.y, z: f.z }, blow = world.blow(f.by) * f.worth;
  show('burst', el, at, 520, r);
  show('ring', el, at, 420, r);
  show('flash', el, at, 130, 1.8);
  goesOff(el, 1, at);
  if (!f.worth) return;
  // A crust or an ox: the blast leaves them alone, but not what struck them.
  if (on && !mayHold(on)) world.hurt(on, blow * share, { el, by: f.by, force: 3, from: at });
  const g = floorAt(f.x, f.z, f.y + 0.5);
  if (el === 'fire' && g !== null && f.y - g < 1.8) lay('fire', { x: f.x, y: g, z: f.z }, 1.7, 5200, f.by);
  for (const e of inOpen(at, r, 3)) {
    const near = Math.hypot(e.position.x - at.x, e.position.z - at.z) < 1.2;
    world.hurt(e, blow * (near ? share : Math.min(0.7, share)), { el, by: f.by, force: near ? 3 : 2, from: at, stagger: 350 });
    lightUp(e, el, f.by);
  }
  woundDragon(at, r, blow * share * ON_DRAGON, el);
}
function endStar(f: Flight) {
  f.over = true;
  const at = { x: f.x, y: f.y, z: f.z };
  show('implode', 'void', at, 420, 3.4);
  show('ring', 'void', { ...at, y: (floorAt(f.x, f.z, f.y) ?? f.y) + 0.05 }, 600, 3.6);
  goesOff('void', 1.6, at);
  if (!f.worth) return;
  for (const e of inOpen(at, 3.4, 4)) { world.hurt(e, world.blow(f.by) * QUICK_SHARE.void, { el: 'void', by: f.by, force: 2 }); lightUp(e, 'void', f.by); }
  woundDragon(at, 3, world.blow(f.by) * f.worth * ON_DRAGON, 'void');
}

/** A stone, a seed or a running beast comes to its end. */
function endHeavy(f: Flight) {
  f.over = true;
  const at = { x: f.x, y: f.y, z: f.z };
  if (f.kind === 'seed') { show('motes', f.el, at, 300, 0.6); return; }
  const el = f.el === 'steel' || f.el === 'dust' ? null : f.el, r = f.kind === 'rock' ? 2.4 : 2.2;
  show('burst', f.el, at, 420, r);
  show('burst', 'dust', at, 420, 2);
  show('ring', f.el === 'dust' ? 'steel' : f.el, { ...at, y: (floorAt(f.x, f.z, f.y + 0.5) ?? f.y) + 0.03 }, 460, r * 1.4);
  pounds(at, f.kind === 'rock' ? 4 : 3);
  if (!f.worth) return;
  for (const e of inOpen(at, r, 3)) { if (f.hit.has(e.id)) continue; world.hurt(e, world.blow(f.by) * f.worth * 0.8, { el, by: f.by, force: 4, from: at, toss: 1.2, stagger: 700 }); if (el) lightUp(e, el, f.by); }
}

const inGround = (f: Flight) => { const g = floorAt(f.x, f.z, f.y); return g !== null && f.y <= g + 0.15; };
/** A mission's own thing takes what flies into it as one blow, however long it is inside. */
const ringsIt = (f: Flight) => !!f.worth && !f.rang && (f.rang = rings(f));
/** Whom it can meet: anyone a blade can. What is wide goes over the animals. */
const wideMeets = (e: Mob) => mayHold(e) || (!!e.crusted && canPlayerDamage(e));
/** What counts in a friendly battle: the spells everyone has, and nothing a rune throws. */
const duels = (f: Flight) => f.by === 'player' && !f.rival && f.el !== 'steel' && (f.kind === 'ball' || f.kind === 'spear' || f.kind === 'star' || f.kind === 'rock');

/** One frame of what flies. A friend's, worth nothing here, flies and bursts as it does for them; and this player's own does on every friend's page. */
/** And whether a rival's has met this player, on whose page it is only seen: theirs says what it took. */
function meetsMe(f: Flight) {
  if (f.theirs === undefined || f.rival || !net.rivals?.().length) return false;
  const p = me();
  return Math.hypot(p.x - f.x, p.y - 0.6 - f.y, p.z - f.z) <= f.r + 0.8;
}

/** What a bond lets go does not fly straight (bondDeeds.ts steers this player's own): a friend's wheel goes out and comes back, and their hounds go from one to the next. */
function roams(f: Flight, dt: number, now: number) {
  if (f.kind === 'wheel') { f.out ??= { x: f.vx, z: f.vz }; const k = Math.cos(Math.min(1, (now - f.born) / 1000) * Math.PI); f.vx = f.out.x * k; f.vz = f.out.z * k; }
  if (f.kind !== 'beast' || f.life < 2000) return;
  const a = now * 0.0016 + f.born, to = nearest(f, 14, undefined, 5).find((e) => !f.hit.has(e.id)), v = Math.hypot(f.vx, f.vz) || 1, x = to ? to.position.x - f.x : Math.cos(a), z = to ? to.position.z - f.z : Math.sin(a), d = Math.hypot(x, z) || 1, k = 1 - Math.exp(-dt * 6);
  if (!to) f.hit.clear();
  f.vx += ((x / d) * v - f.vx) * k; f.vz += ((z / d) * v - f.vz) * k;
}

export function stepFlights(dt: number) {
  followFlights(dt);
  stage.hush = stage.theirs = false;
}
function followFlights(dt: number) {
  if (dt <= 0) return;
  const now = worldNow();
  for (let i = flights.length - 1; i >= 0; i--) {
    const f = flights[i];
    stage.theirs = f.theirs !== undefined;
    if (stage.theirs) f.shown ||= !!mayFlash(f, Math.max(f.size, f.kind === 'crescent' ? f.r : 0));
    stage.hush = stage.theirs || !!f.told; // one that ends before friends heard of it is told by its end
    const n = Math.max(1, Math.ceil((Math.hypot(f.vx, f.vy, f.vz) * dt) / 0.45));
    if (f.kind === 'ball' || f.kind === 'seed') f.vy -= 5 * dt;
    if (f.kind === 'rock') f.vy -= 13 * dt;
    if (f.kind === 'beast') { const g = floorAt(f.x + f.vx * 0.06, f.z + f.vz * 0.06, f.y + 1.2); if (g === null || g > f.y + 1.3) { endHeavy(f); flights.splice(i, 1); continue; } f.y += (g + 0.55 - f.y) * Math.min(1, dt * 14); }
    if (f.theirs !== undefined) roams(f, dt, now);
    if (f.kind === 'star') { const k = Math.exp(-0.9 * dt); f.vx *= k; f.vy *= k; f.vz *= k; }
    const wall = GameMethods.wallBetween?.(f, { x: f.x + f.vx * dt, y: f.y + f.vy * dt, z: f.z + f.vz * dt }) ?? Infinity, one = (Math.hypot(f.vx, f.vy, f.vz) * dt) / n;
    for (let k = 0; k < n && !f.over; k++) {
      const x = f.x, y = f.y, z = f.z, walled = (k + 1) * one >= wall;
      f.x += (f.vx * dt) / n; f.y += (f.vy * dt) / n; f.z += (f.vz * dt) / n;
      if ((duels(f) && meetsRival(f, f, f.kind === 'star' ? 1.6 : f.r + 1)) || meetsMe(f)) {
        f.rival = true;
        if (f.kind === 'ball') { endBall(f); break; }
        if (f.kind === 'star') { endStar(f); break; }
        show('burst', f.el, f, 300, 1);
      }
      if (f.kind === 'star') {
        ringsIt(f);
        // It goes over the ground as it rises, and stays before a wall.
        const g = floorAt(f.x, f.z, f.y) ?? -Infinity;
        if (walled || g - f.y > STEP_UP) { Object.assign(f, { x, y, z, vx: 0, vy: 0, vz: 0 }); break; }
        if (f.y <= g + 0.15) f.y = g + 0.3;
        continue;
      }
      if (f.kind === 'beast') { ringsIt(f); if (walled) { endHeavy(f); break; } } else if (walled || inGround(f) || ringsIt(f)) {
        // It goes off before what it met, not inside it: from in there nobody on this side is in the open.
        Object.assign(f, { x, y, z });
        if (f.kind === 'ball') endBall(f);
        else if (f.kind === 'rock' || f.kind === 'seed') endHeavy(f);
        else if (f.kind === 'crescent' || f.kind === 'wheel' || f.el === 'steel') { f.over = true; show('burst', f.el, f, 260, 0.9); } else {
          f.over = true;
          show('burst', 'frost', f, 380, 1);
          sound('freezeShatter', f, 1.6, 20);
          if (f.worth) lay('frost', { x: f.x, y: floorAt(f.x, f.z, f.y + 0.6) ?? f.y, z: f.z }, 1.5, 6000, f.by);
          freezeSea(f.x, f.z, 4);
        }
        break;
      }
      for (const e of nearest(f, f.r, undefined, 2.2, f.kind === 'crescent' || f.kind === 'beast' || f.kind === 'wheel' ? wideMeets : canPlayerDamage)) {
        if (f.hit.has(e.id) || Math.abs(chest(e).y - f.y) > heightOf(e) * 0.75 + f.r || !opens(f, e)) continue;
        f.hit.add(e.id);
        if (f.kind === 'ball') { endBall(f, e); break; }
        if (!f.worth && !e.crusted) { show('burst', f.el, chest(e), 260, 0.8); if (f.kind === 'rock') { f.vx *= 0.75; f.vz *= 0.75; } if (f.kind === 'seed') { f.over = true; break; } continue; }
        if (e.crusted) { if (f.worth) world.hurt(e, 1, { el: null, by: f.by }); show('burst', f.el, f, 260, 0.9); f.over = true; break; }
        if (f.kind === 'seed') { hooks.planted(e, f.el as Cast, f.size); world.hurt(e, world.blow(f.by) * f.worth, { el: f.el as Cast, by: f.by, force: 1 }); lightUp(e, f.el as Cast, f.by, 0.5); f.over = true; break; }
        if (f.kind === 'spear' && f.el === 'steel') { world.hurt(e, world.blow(f.by) * f.worth, { el: null, by: f.by, force: 2 }); show('burst', 'steel', chest(e), 240, 0.8); continue; }
        if (f.kind === 'spear') {
          // Bearers sends blades of whatever the sword holds.
          const el = f.el as Cast;
          world.hurt(e, world.blow(f.by) * f.worth, { el, by: f.by, force: 2, from: { x: f.x - f.vx, y: f.y, z: f.z - f.vz } });
          show('burst', el, chest(e), 300, 0.8);
          bites(e, 'point', 2);
          lightUp(e, el, f.by, 0.6);
        } else if (f.kind === 'rock' || f.kind === 'beast') {
          const el = f.el === 'steel' || f.el === 'dust' ? null : f.el;
          world.hurt(e, world.blow(f.by) * f.worth, { el, by: f.by, force: 4, from: { x: f.x - f.vx, y: f.y, z: f.z - f.vz }, toss: f.kind === 'beast' ? 1.4 : 0.8, stagger: 800 });
          if (el) lightUp(e, el, f.by);
          show('burst', f.el, chest(e), 260, 1);
          bites(e, 'blunt', f.kind === 'rock' ? 4 : 3);
          if (f.kind === 'rock') { f.vx *= 0.75; f.vz *= 0.75; }
        } else if (f.kind === 'crescent' || f.kind === 'wheel') {
          const el = f.el === 'steel' || f.el === 'dust' ? null : f.el;
          world.hurt(e, world.blow(f.by) * f.worth, { el, by: f.by, force: 3, from: { x: f.x - f.vx, y: f.y, z: f.z - f.vz }, stagger: 400 });
          bites(e, 'edge', f.r > 2.4 ? 4 : 3);
          show('burst', f.el, chest(e), 240, 1);
          grow(e, f.by);
          if (el) lightUp(e, el, f.by);
        }
      }
      if (f.over) break;
      if (f.kind === 'ball') { if (nearDragon(f, f.r)) endBall(f); }
      else if (f.worth && f.dragon !== true && woundDragon(f, f.r, world.blow(f.by) * f.worth * ON_DRAGON, f.el)) {
        f.dragon = true;
        if (f.kind === 'seed') { hooks.planted(bossCombat, f.el as Cast, f.size); f.over = true; }
      }
    }
    if (f.kind === 'star' && !f.over) {
      if (f.worth) for (const e of nearest(f, f.r, undefined, 5)) {
        if (!opens(f, e)) continue; // it draws nobody through a wall
        const x = f.x - e.position.x, z = f.z - e.position.z, d = Math.hypot(x, z);
        if (d > 0.9) { if (e.gripped) nudge(e, (x / d) * 14 * dt, 0, (z / d) * 14 * dt); else slideMob(e, x, z, Math.min(d, 1.5) * 0.5, now); }
      }
      if (now - f.born > f.life) endStar(f);
    } else if (!f.over && now - f.born > f.life) { if (f.kind === 'ball') endBall(f); else if (f.kind === 'rock' || f.kind === 'beast') endHeavy(f); else f.over = true; }
    if (f.over) flights.splice(i, 1);
  }
}

// ---- what lies on the ground

export function stepPatches() {
  const now = worldNow();
  for (let i = patches.length - 1; i >= 0; i--) {
    const p = patches[i];
    if (now > p.until) { patches.splice(i, 1); continue; }
    if (now < p.tick || p.theirs !== undefined) continue;
    p.tick = now + 400;
    for (const e of nearest(p, p.r, undefined, 2)) if (spreadsTo(p, e)) lightUp(e, p.el, p.by, p.el === 'frost' ? 0.2 : 0.5);
  }
  for (let i = spikes.length - 1; i >= 0; i--) if (now > spikes[i].until) spikes.splice(i, 1);
}

export function clearSpells() {
  callOff();
  step.on = false;
  clearOwn(spikes);
  nextQuick = streamed = rangAt = 0;
}
