// view.ts: what a monster leaves, drawn. It reads the pickups where they are (game/xpOrbStepper.ts moves them) and decides nothing: wisps of
// experience with their tails, coins and things in their own shapes, the light over a rare one, the flash as each reaches the player, the
// motes that rise off the dead. One draw for all that is light (light.ts), one for each kind of thing that is out (goods.ts).
import { isTrophy } from '../game/sets.ts';
import * as THREE from 'three';
import type { LootDrop, XpOrb } from '../ecs/entity.ts';
import type { Point } from '../types/place.ts';
import { lootDropsQuery, xpOrbsQuery } from '../ecs/world.ts';
import { fightLook } from '../fight/fightView.ts';
import { BREAKING, goesAfter, shownAfter } from '../game/crates.ts';
import { playerPoint } from '../game/playerPoint.ts';
import { CRATE_RARITIES, type Rarity } from '../game/weapons.ts';
import { makeLightRequest } from '../render/lightPool.tsx';
import { skyLevel } from '../render/skyLight.ts';
import { HOME, chillOf, freedFrom, seenOf, stepFreed, type Fallen, type Freed } from './freed.ts';
import { Goods } from './goods.ts';
import { BEAM, GLOW, HAZE, HEART, Light, RING, STAR, TAIL, type Tint } from './light.ts';
import { lookOf, lookOfItem, type DropLook } from './look.ts';
import { LID_UP_S, chestsSeen, type SeenChest } from './chestsSeen.ts';
import { TAU, clamp01, roll, smoothstep } from '../utils/maths.ts';

// The old light the world was mended with: white at its heart, gold, and red gold where it thins out.
const GOLD: Tint = [1.5, 0.82, 0.2], PALE: Tint = [2, 1.5, 0.75], RED: Tint = [1, 0.34, 0.05], WHITE: Tint = [1.2, 1.16, 1.05];
/** A fire that the dark has had (freed.ts), and the most of them in the air at once. */
const COLD: Tint = [0.5, 1.7, 1.35], COLD_HEART: Tint = [1.3, 2, 1.8], MOST_FREED = 12;
const between = (a: Tint, b: Tint, k: number): Tint => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
/** A lord's crate (night/spoils.ts) stands under the light of its own fire. */
const CRATE_LOOK: DropLook = { colour: '#FF7A2B', light: [1.4, 0.36, 0.06], beam: 9, lamp: 2.6, float: 0 };

/** What comes out of a chest as its lid goes up: its colour, how high the light leaps, how many motes. And what stands over it while it is shut: over a gold one a light as over
 *  the rarest things, seen across a valley. */
const OPENS = {
  oak: { light: [1.25, 0.86, 0.4] as Tint, tall: 1.5, motes: 9 }, iron: { light: [0.35, 0.85, 1.35] as Tint, tall: 3.2, motes: 18 }, gold: { light: [1.5, 0.8, 0.16] as Tint, tall: 8, motes: 40 },
} as const;
const GOLD_CHEST: DropLook = { ...lookOf('legendary'), beam: 11 };
/** The light out of an open one is gone after this, seconds. */
const OPENS_S = 1.9;
/** The same out of a crate that breaks (night/crateBreak.ts), by what was in it. */
const BREAKS = Object.fromEntries(CRATE_RARITIES.map((r, i) => [r, { light: lookOf(r).light, tall: [2.2, 3, 5, 9, 14][i], motes: [16, 24, 36, 60, 90][i] }])) as Record<Rarity, Opens>;
interface Opens { readonly light: Tint; readonly tall: number; readonly motes: number }
/** Past this the light over one is too thin to be worth its place. */
const CHEST_SEEN_M = 150;

/** Where one has just been: twelve places, a sixtieth of a second and a half apart whatever the frame rate. */
const BEEN = 12, BEEN_S = 0.022;
class Tail {
  readonly at = new Float32Array(BEEN * 3);
  n = 0;
  private since = 0;
  constructor(p: Point) { for (let i = 0; i < BEEN; i++) { this.at[i * 3] = p.x; this.at[i * 3 + 1] = p.y; this.at[i * 3 + 2] = p.z; } }
  /** The newest first. */
  follow(p: Point, dt: number) {
    this.since += dt;
    if (this.since < BEEN_S) return;
    this.since %= BEEN_S;
    this.at.copyWithin(3, 0, (BEEN - 1) * 3);
    this.at[0] = p.x; this.at[1] = p.y; this.at[2] = p.z;
    this.n = Math.min(BEEN, this.n + 1);
  }
}

/** A speck that flies by itself: below zero of its age it has yet to start. */
interface Bit { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; size: number; drag: number; fall: number; c: Tint; /** It goes with the player. */ held: boolean; /** The place of the body it has yet to leave. */ of: Point | null }
interface Flash { x: number; y: number; z: number; age: number; life: number; size: number; c: Tint; held: boolean }

const MOST_BITS = 160, MOST_FLASHES = 24;
const _r = new THREE.Vector3(), _u = new THREE.Vector3(), _f = new THREE.Vector3(), _eye = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _w = new THREE.Vector3(), _from = new THREE.Vector3(), _to = new THREE.Vector3(), _spot = new THREE.Vector3();
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _t = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const EAST = new THREE.Vector3(1, 0, 0), NORTH = new THREE.Vector3(0, 0, 1);

/** `tell`: a light has come out of somebody, or is home, for the ear. `unlit`: the last fire is still out. */
export function makeDropsView(tell?: (what: 'freed' | 'home', at: Point) => void, unlit = () => false) {
  const group = new THREE.Group(), light = new Light(2000), goods = new Goods();
  group.name = 'drops';
  group.add(light.mesh, goods.group);
  const tails = new WeakMap<object, Tail>();
  const bits: Bit[] = [], flashes: Flash[] = [], freed: Freed[] = [];
  group.userData.freed = freed; // the robot counts them (tests/robot/corners/foes.js)
  // Two wishes to the game's pool of lights (render/lightPool.tsx): the wisps and what has just been taken, and the rarest thing that lies near.
  const glow = makeLightRequest(), lamp = makeLightRequest();
  for (const l of [glow, lamp]) l.anchor = new THREE.Object3D();
  Object.assign(glow, { distance: 5, decay: 1.7 });
  Object.assign(lamp, { distance: 6, decay: 1.6 });
  glow.color.setRGB(1, 0.6, 0.2);
  let time = 0, _dt = 0, day = 1, flare = 0, laid = false;

  const near = (x: number, y: number, z: number) => Math.hypot(x - _eye.x, y - _eye.y, z - _eye.z);
  /** A picture turned to the eye, `turn` round. */
  const facing = (cell: number, x: number, y: number, z: number, size: number, c: Tint, k: number, cover = 0, turn = 0) => {
    if (turn) { const s = Math.sin(turn) * size, q = Math.cos(turn) * size; _a.copy(_r).multiplyScalar(q).addScaledVector(_u, s); _b.copy(_r).multiplyScalar(-s).addScaledVector(_u, q); } else { _a.copy(_r).multiplyScalar(size); _b.copy(_u).multiplyScalar(size); }
    light.put(cell, x, y, z, _a, _b, c, k, cover);
  };
  /** The band through where it has been, thinning out. */
  const tail = (t: Tail, at: Point, wide: number, from: Tint, to: Tint, k: number, cover: number, d: number) => {
    if (t.n < 2) return;
    let was = k, w = Math.max(wide, d * 0.0016), u = 0;
    _from.copy(at);
    _b.set(0, 0, 0);
    for (let i = 0; i < t.n; i++) {
      _to.fromArray(t.at, i * 3);
      _d.copy(_from).sub(_to);
      if (_d.length() < 0.004) continue;
      const v = (i + 1) / t.n, l = k * (1 - v) ** 1.5;
      _d.cross(_w.copy(_to).sub(_eye)).normalize();
      if (_b.lengthSq() === 0) _a.copy(_d).multiplyScalar(w); else _a.copy(_b);
      w = Math.max(wide * (1 - v) ** 0.8, d * 0.0012);
      light.band(TAIL, _from, _a, _to, _b.copy(_d).multiplyScalar(w), from, to, u, v, was, l, cover);
      _from.copy(_to); was = l; u = v;
    }
  };
  const tailOf = (o: LootDrop | XpOrb, dt: number) => {
    let t = tails.get(o);
    if (!t) tails.set(o, t = new Tail(o.position));
    t.follow(o.position, dt);
    return t;
  };

  function wisp(o: XpOrb, dt: number) {
    if (o.age < 0) return 0;
    const p = o.position, d = near(p.x, p.y, p.z), seed = o.spin ?? 0;
    // In the hero's own eyes it is gone before it could fill them.
    const clear = (fightLook.out < 0.5 ? smoothstep(1, 4, d) : smoothstep(0.45, 1.5, d)) * smoothstep(0, 0.12, o.age);
    const t = tailOf(o, dt);
    if (clear <= 0.01) return 0;
    const waits = o.flying === undefined && o.age > 1, size = Math.min(1.5, 0.85 + o.amount / 45), k = clear * day * (1 + 0.16 * Math.sin(o.age * 8 + seed * 5));
    const y = p.y + (waits ? Math.sin(o.age * 1.9 + seed * 3) * 0.09 : 0), far = Math.max(1, d / 9);
    facing(GLOW, p.x, y, p.z, 0.34 * size * far, RED, k * 0.55);
    tail(t, p, 0.05 * size, GOLD, RED, k * 1.15, 0.5, d);
    facing(HEART, p.x, y, p.z, 0.115 * size * far, PALE, k * 1.1, 0.75);
    // It throws a ray now and then, each in its own time.
    const wink = Math.max(0, Math.sin(o.age * 5.2 + seed * 9)) ** 6;
    facing(STAR, p.x, y, p.z, (0.16 + 0.22 * wink) * size * far, GOLD, k * (0.35 + 0.65 * wink), 0, seed + o.age * 0.6);
    return clear * size;
  }

  /** A light on its way home. From afar it keeps the size of a star, so that the eye can follow it to the fire. */
  function goesHome(f: Freed, dt: number) {
    const over = stepFreed(f, dt), p = f.at, d = near(p.x, p.y, p.z);
    if (over) {
      if (!f.flies) return true;
      tell?.('home', HOME);
      flash({ ...HOME, age: 0, life: 0.55, size: 1.7, c: GOLD, held: false });
      for (let i = 0; i < 9; i++) { const a = Math.random() * TAU; speck(HOME.x + Math.cos(a) * 0.2, HOME.y - 0.4, HOME.z + Math.sin(a) * 0.2, Math.cos(a) * 0.8, 1.6 + Math.random() * 2, Math.sin(a) * 0.8, 0.7 + Math.random() * 0.6, 0.03, GOLD); }
      return true;
    }
    let t = tails.get(f);
    if (!t) tails.set(f, t = new Tail(p));
    t.follow(p, dt);
    const chill = chillOf(f), k = seenOf(f) * (0.5 + 0.5 * day) * smoothstep(0.4, 1.4, d) * (1 + 0.14 * Math.sin(f.age * 9 + f.turn)), far = Math.max(1, d / 14), c = between(GOLD, COLD, chill), heart = between(PALE, COLD_HEART, chill);
    facing(GLOW, p.x, p.y, p.z, 0.62 * far, between(RED, COLD, chill), k * 0.75);
    tail(t, p, 0.085 * far, c, between(RED, COLD, chill), k * 1.3, 0.4, d);
    facing(HEART, p.x, p.y, p.z, 0.17 * far, heart, k * 1.3, 0.75);
    facing(STAR, p.x, p.y, p.z, 0.42 * far, c, k * 0.7, 0, f.turn + f.age * 0.8);
    return false;
  }

  /** A star on the edge of a thing, once in a while: metal and glass catch the light as they turn. */
  function glint(x: number, y: number, z: number, age: number, seed: number, every: number, size: number, c: Tint) {
    const n = Math.floor((age + seed * every) / every), u = (age + seed * every) / every - n;
    if (u > 0.22) return;
    const s = Math.sin((u / 0.22) * Math.PI), h = roll(n + seed * 31), g = roll(n * 3 + seed * 17);
    facing(STAR, x + _r.x * (h - 0.5) * 0.2 - _f.x * -0.12, y + (g - 0.3) * 0.16, z + _r.z * (h - 0.5) * 0.2 - _f.z * -0.12, size * s, c, s * day, 0.2 * s, u * 3 + h * 2);
  }

  /** A thing's own turn and place. How far it is off the hand that takes it makes it small. */
  function thing(o: LootDrop | XpOrb, item: LootDrop['item'] | 'Coin', scale: number, float: number, dt: number) {
    const p = o.position, seed = o.spin ?? 0, lies = o.landedAt === undefined ? 0 : 1 - Math.exp(-(o.age - o.landedAt) * 5);
    const fly = o.flying ?? 0, me = playerPoint(_eye), gap = Math.hypot(me.x - p.x, me.y - 0.5 - p.y, me.z - p.z);
    const small = o.flying === undefined ? 1 : smoothstep(0.35, 2.2, gap), up = float * lies * Math.max(0, 1 - fly * 4) + 0.1;
    const y = p.y + up + Math.sin(o.age * 1.7 + seed) * 0.035 * lies * (float ? 1 : 0);
    if (item === 'Coin') _q.setFromEuler(_e.set(o.landedAt === undefined || fly ? o.age * 11 : 1.35, seed + o.age * 1.3, 0));
    else {
      // Head over heels through the air, then slowly round, leaning.
      _q.setFromEuler(_e.set(0.28, seed + o.age * 0.75 + fly * fly * 9, 0.12));
      const spin = (1 - lies) * (o.landedAt === undefined ? 1 : 0.4);
      if (spin > 0.01 && !fly) _q.multiply(_t.setFromEuler(_e.set(o.age * 8 * spin, 0, o.age * 5 * spin)));
    }
    const pop = smoothstep(0, 0.14, o.age), k = scale * small * pop;
    goods.put(item, _m.compose(_p.set(p.x, y, p.z), _q, _s.setScalar(Math.max(0.001, k))));
    if (!fly && lies) tails.delete(o); // where it was thrown is no part of where it goes next
    if (fly) tail(tailOf(o, dt), _spot.set(p.x, y, p.z), 0.045, WHITE, GOLD, 0.55 * day * smoothstep(0.6, 1.6, gap), 0.25, near(p.x, y, p.z));
    return y;
  }

  /** The light a rare thing stands in. */
  function beam(x: number, foot: number, z: number, y: number, age: number, seed: number, look: DropLook, k: number) {
    const d = near(x, y, z), { light: c } = look, own = k * day * smoothstep(0.7, 2.6, d);
    // It leaps up as the thing lands, past its height and back.
    const u = clamp01(age / 0.42), up = (1 - (1 - u) ** 3) * (1 + 0.14 * Math.sin(u * Math.PI)), tall = look.beam * up;
    const wide = Math.max(0.26 + look.beam * 0.012, d * 0.012), run = time * 0.42 + seed;
    _d.set(_eye.x - x, 0, _eye.z - z);
    _a.set(_d.z, 0, -_d.x).normalize();
    _w.copy(_a);
    const STEPS = 6;
    const flick = 0.9 + 0.1 * Math.sin(time * 5 + seed);
    _from.set(x, foot, z);
    for (let i = 0, k0 = 0.5; i < STEPS; i++) {
      const t0 = i / STEPS, t1 = (i + 1) / STEPS, k1 = (1 - t1) ** 1.7;
      _to.set(x, foot + tall * t1, z);
      light.band(BEAM, _from, _a.copy(_w).multiplyScalar(wide * (1 + t0 * 0.5)), _to, _b.copy(_w).multiplyScalar(wide * (1 + t1 * 0.5)), c, c, 0, 0, own * k0 * 1.15 * flick, own * k1 * 1.15 * flick, 0.32, _from.y * 0.22 - run, _to.y * 0.22 - run);
      light.band(TAIL, _from, _a.multiplyScalar(0.3), _to, _b.multiplyScalar(0.2), c, c, 0, 0, own * k0 * 0.8, own * k1 * 0.8, 0.2);
      _from.copy(_to); k0 = k1;
    }
    // Behind the thing and at its foot, so its shape stands out against its own light.
    const back = 0.34;
    facing(GLOW, x + _f.x * -back, y, z + _f.z * -back, 0.62, c, own * 0.85, 0.12, 0);
    _a.copy(_r).multiplyScalar(0.95); _b.set(0, 0.3, 0);
    light.put(HAZE, x + _f.x * -0.1, foot + 0.16, z + _f.z * -0.1, _a, _b, c, own * 0.7, 0.1);
    if (age < 0.6) { const s = 0.3 + 2.1 * (1 - (1 - age / 0.6) ** 3); light.put(RING, x, foot + 0.12, z, _a.copy(EAST).multiplyScalar(s), _b.copy(NORTH).multiplyScalar(s), c, own * (1 - age / 0.6) * 1.3, 0.1); }
    for (let i = 0; i < 7; i++) {
      const h = roll(i * 3.1 + seed), t = (time * (0.24 + 0.16 * h) + h * 7) % 1, a = h * 40 + time * 0.7, q = 0.2 + 0.28 * roll(i + seed * 5);
      facing(HEART, x + Math.cos(a) * q, foot + 0.1 + t * (1.2 + look.beam * 0.16), z + Math.sin(a) * q, 0.034, c, own * Math.sin(t * Math.PI) * 1.4, 0.4);
    }
    return own;
  }

  function drop(o: LootDrop, dt: number) {
    if (o.crate) { // night/spoilsViews.tsx draws the crate itself
      const { x, y, z } = o.position, it = o.strike;
      if (o.landedAt === undefined) return CRATE_LOOK;
      if (it?.burstAt !== undefined) {
        if (it.dim) return null; // a friend's, and there is light of theirs enough (net/gentle.ts)
        const t = o.age - it.burstAt, { rarity } = it.won.weapon;
        // Its light is out before the weapon is to be looked at.
        if (t < OPENS_S * 0.6) pour(x, y + 0.35, z, o.spin ?? 0, t / 0.6, BREAKS[rarity], dt / 0.6);
        risen(x, y + BREAKING.risesM, z, t, rarity);
        return lookOf(rarity);
      }
      // What its light says is in it, and it leaps with every blow.
      const look = it && it.n > 1 ? lookOf(shownAfter(it.n)) : CRATE_LOOK, since = it ? o.age - it.at : 9;
      beam(x, y, z, y + 0.5, it && !it.dim ? since * 0.9 + 0.12 : o.age - o.landedAt, o.spin ?? 0, look.beam ? look : CRATE_LOOK, it ? 0.7 + (it.dim ? 0 : 0.8 * Math.exp(-since * 3)) : 1);
      return look;
    }
    if (o.age < 0) return null;
    const look = lookOfItem(o.item), p = o.position, seed = o.spin ?? 0, d = near(p.x, p.y, p.z);
    const y = thing(o, o.item, isTrophy(o.item) ? 1.05 : look.beam ? 1.5 : 1.25, look.float, dt);
    if (!goods.ready) facing(HEART, p.x, y, p.z, 0.16, look.light, day, 0.6);
    glint(p.x, y, p.z, o.age, seed, look.beam ? 0.9 : 1.7, look.beam ? 0.3 : 0.2, look.beam ? look.light : WHITE);
    if (look.beam) {
      const gone = Math.exp(-(o.flying ?? 0) * 7);
      if (o.landedAt !== undefined) beam(p.x, p.y - 0.12, p.z, y, o.age - o.landedAt, seed, look, gone);
      else { facing(GLOW, p.x, y, p.z, 0.5, look.light, day * 0.8 * smoothstep(0.6, 2, d)); tail(tailOf(o, dt), _spot.set(p.x, y, p.z), 0.09, look.light, look.light, day, 0.3, d); }
    }
    return look;
  }

  function chest(c: SeenChest) {
    const [x, y, z] = c.foot, own = OPENS[c.kind];
    if (c.open < 0) {
      if (c.kind === 'gold') beam(x, y + 0.5, z, y + 0.7, c.age, c.turn, GOLD_CHEST, 0.8);
      if (c.kind !== 'oak') glint(x + Math.sin(c.turn) * 0.4, y + 0.55, z + Math.cos(c.turn) * 0.4, c.age, c.turn, 1.3, 0.34, own.light);
      return;
    }
    if (c.open < OPENS_S) pour(x, y + 0.5, z, c.turn, c.open, own, _dt);
  }

  /** The light that one held: out of the crack first, then up past everything, and gone. `mid` is the height it comes out at, `t` seconds since it opened. */
  function pour(x: number, mid: number, z: number, turn: number, t: number, own: Opens, dt: number) {
    const up = smoothstep(0.04, 0.34, t), out = 1 - smoothstep(0.5, OPENS_S, t), tall = own.tall * up * (1 + 0.12 * Math.sin(Math.min(1, t / 0.5) * Math.PI));
    const sx = Math.cos(turn), sz = -Math.sin(turn), wide = 0.4 + 0.12 * own.tall ** 0.5;
    _w.set(sx, 0, sz);
    _d.set(_eye.x - x, 0, _eye.z - z);
    _a.set(_d.z, 0, -_d.x).normalize();
    _w.lerp(_a, Math.abs(_w.dot(_a)) < 0.5 ? 0.6 : 0).normalize(); // seen from its end it is still a light, not a line
    _from.set(x, mid, z); _to.set(x, mid + tall, z);
    light.band(BEAM, _from, _a.copy(_w).multiplyScalar(wide), _to, _b.copy(_w).multiplyScalar(wide * 1.9), own.light, own.light, 0, 0, out * 0.95 * day, 0, 0.25);
    light.band(TAIL, _from, _a.copy(_w).multiplyScalar(wide * 0.5), _to, _b.copy(_w).multiplyScalar(wide * 0.6), PALE, own.light, 0, 0, out * 0.8 * day, 0, 0.2);
    facing(GLOW, x, mid + 0.15, z, 0.5 + 0.4 * up, own.light, out * up * day, 0.1);
    if (t - dt < LID_UP_S && t >= LID_UP_S) {
      flash({ x, y: mid + 0.3, z, age: 0, life: 0.4, size: 0.5 + own.tall * 0.12, c: own.light, held: false });
      for (let i = 0; i < own.motes; i++) {
        const a = Math.random() * TAU, v = 0.3 + Math.random() * 1.1;
        speck(x + sx * (Math.random() - 0.5) * 0.7, mid, z + sz * (Math.random() - 0.5) * 0.7, Math.cos(a) * v, 1.8 + Math.random() * (1.6 + own.tall * 0.35), Math.sin(a) * v, 0.8 + Math.random() * 0.9, 0.022 + Math.random() * 0.024, Math.random() < 0.4 ? PALE : own.light, Math.random() * 0.25, 1.3, 1.6);
      }
    }
  }
  /** What rose out of a crate hangs before a star of its own light, which turns, so that its shape is plain against the day. */
  function risen(x: number, y: number, z: number, t: number, rarity: Rarity) {
    const k = smoothstep(0.12, 0.45, t) * (1 - smoothstep(goesAfter(rarity) - 0.1, goesAfter(rarity) + 0.2, t)) * day, rank = CRATE_RARITIES.indexOf(rarity), { light: c } = lookOf(rarity);
    if (k <= 0) return;
    const bx = x - _f.x * 0.5, bz = z - _f.z * 0.5, size = (0.55 + 0.14 * rank) * (1 + 0.06 * Math.sin(t * 9));
    facing(GLOW, bx, y, bz, size * 1.6, c, k * 0.5, 0.1);
    for (let i = 0; i < 1 + Math.ceil(rank / 2); i++) facing(STAR, bx, y, bz, size * (1.7 - i * 0.35), c, k * (0.62 - i * 0.12), 0.1, t * (0.7 - i * 0.5) + i * 0.6);
  }

  const flash = (f: Flash) => { if (flashes.length >= MOST_FLASHES) flashes.shift(); flashes.push(f); };
  const speck = (x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, c: Tint, wait = 0, drag = 1.6, fall = 0, held = false, of: Point | null = null) => {
    if (bits.length >= MOST_BITS) bits.shift();
    bits.push({ x, y, z, vx, vy, vz, age: -wait, life, size, drag, fall, c, held, of });
  };

  return {
    group, goods, lights: [glow, lamp] as const,
    /** A wisp is in: it goes into the player's own breast. */
    breathed(at: Point) {
      if (fightLook.out < 0.5) { flare = Math.min(1.6, flare + 0.4); return; } // in the hero's own eyes only its light is seen
      const me = playerPoint(at), x = (at.x - me.x) * 0.5, z = (at.z - me.z) * 0.5;
      flash({ x, y: -0.5, z, age: 0, life: 0.22, size: 0.3, c: PALE, held: true });
      for (let i = 0; i < 3; i++) { const a = Math.random() * TAU; speck(x + Math.cos(a) * 0.16, -0.6 + Math.random() * 0.3, z + Math.sin(a) * 0.16, Math.cos(a) * 0.5, 0.9 + Math.random() * 0.8, Math.sin(a) * 0.5, 0.4 + Math.random() * 0.3, 0.024, GOLD, 0, 1.5, 0, true); }
      flare = Math.min(1.6, flare + 0.45);
    },
    /** A thing is in the bag. */
    taken(at: Point, colour: THREE.ColorRepresentation) {
      const c = new THREE.Color(colour), top = Math.max(c.r, c.g, c.b, 0.01), tint: Tint = [(c.r / top) ** 1.5 * 1.3, (c.g / top) ** 1.5 * 1.3, (c.b / top) ** 1.5 * 1.3];
      if (fightLook.out < 0.5) return;
      const me = playerPoint(at), x = (at.x - me.x) * 0.5, z = (at.z - me.z) * 0.5;
      flash({ x, y: -0.6, z, age: 0, life: 0.3, size: 0.42, c: tint, held: true });
      for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + Math.random() * 0.5, v = 1.1 + Math.random(); speck(x, -0.6, z, Math.cos(a) * v, 0.7 + Math.random() * 1.4, Math.sin(a) * v, 0.35 + Math.random() * 0.25, 0.03, tint, 0, 2.4, 2, true); }
    },
    /** What it was leaves a body as it falls: a breath of motes off it, wherever it has been thrown to by then. */
    leaves(body: Fallen) {
      const { position, bodyTop = 1.1 } = body, light = freedFrom(body, unlit());
      if (light) { if (freed.length >= MOST_FREED) freed.shift(); freed.push(light); tell?.('freed', light.from); }
      for (let i = 0; i < 16; i++) {
        const a = Math.random() * TAU, q = 0.08 + Math.random() * 0.28;
        speck(Math.cos(a) * q, bodyTop * (0.9 * Math.random() - 0.1), Math.sin(a) * q, Math.cos(a) * 0.35, 0.35 + Math.random() * 0.9, Math.sin(a) * 0.35, 0.7 + Math.random() * 0.7, 0.02 + Math.random() * 0.018, Math.random() < 0.4 ? PALE : GOLD, 0.1 + Math.random() * 0.75, 0.9, -0.5, false, position);
      }
    },
    /** One frame, `dt` of the world's seconds on. */
    step(dt: number, camera: THREE.Camera) {
      const orbs = xpOrbsQuery.entities, drops = lootDropsQuery.entities;
      let chests = false;
      for (const c of chestsSeen.values()) if (c.open < 0 ? c.kind !== 'oak' : c.open < OPENS_S) { chests = true; break; }
      if (!orbs.length && !drops.length && !bits.length && !flashes.length && !freed.length && !chests && flare < 0.02) {
        if (laid) { laid = false; light.clear(); light.send(); goods.clear(); goods.send(); }
        glow.intensity = lamp.intensity = flare = 0;
        return;
      }
      laid = true;
      _dt = dt;
      time += dt;
      day = 0.42 + 0.58 * clamp01(skyLevel.value * 1.1);
      camera.matrixWorld.extractBasis(_r, _u, _f);
      _eye.setFromMatrixPosition(camera.matrixWorld);
      light.clear();
      goods.clear();
      // The wisps light what they pass: one lamp for all, where most of them are.
      let sum = 0, gx = 0, gy = 0, gz = 0;
      for (const o of orbs) {
        const p = o.position;
        if (o.coin) {
          if (o.age < 0) continue;
          const y = thing(o, 'Coin', 1.15, 0, dt);
          if (!goods.ready) facing(HEART, p.x, y, p.z, 0.1, GOLD, day, 0.6);
          glint(p.x, y, p.z, o.age, o.spin ?? 0, 0.8, 0.16, WHITE);
          continue;
        }
        const w = wisp(o, dt);
        sum += w; gx += p.x * w; gy += p.y * w; gz += p.z * w;
      }
      for (let i = freed.length - 1; i >= 0; i--) {
        const f = freed[i], p = f.at, w = seenOf(f) * 1.5 * smoothstep(40, 8, near(p.x, p.y, p.z));
        if (goesHome(f, dt)) { freed.splice(i, 1); continue; }
        sum += w; gx += p.x * w; gy += p.y * w; gz += p.z * w;
      }
      const me = playerPoint(_eye);
      flare *= Math.exp(-dt * 5);
      if (sum > 0) glow.anchor!.position.set(gx / sum, gy / sum + 0.25, gz / sum); else glow.anchor!.position.set(me.x, me.y - 0.4, me.z);
      glow.intensity = (Math.min(3.2, sum * 0.75) + flare * 1.6) * (1.15 - 0.75 * clamp01(skyLevel.value));
      let best = -Infinity;
      lamp.intensity = 0;
      for (const o of drops) {
        const look = drop(o, dt);
        if (!look?.lamp || o.landedAt === undefined && o.crate) continue;
        const p = o.position, rank = look.lamp - near(p.x, p.y, p.z) * 0.12;
        if (rank <= best) continue;
        best = rank;
        // On what has risen out of a crate it falls from where it is looked at.
        const seen = o.strike?.burstAt === undefined ? 0 : 1.3;
        lamp.anchor!.position.set(p.x + _f.x * seen, p.y + (seen ? BREAKING.risesM + 0.5 : 0.7), p.z + _f.z * seen);
        if (seen) lamp.color.setRGB(1.1, 1.05, 0.95); else lamp.color.setRGB(...look.light);
        lamp.intensity = (look.lamp + seen * 4) * Math.exp(-(o.flying ?? 0) * 4) * (1.1 - 0.5 * clamp01(skyLevel.value));
      }
      if (chests) for (const c of chestsSeen.values()) {
        if (near(...c.foot) > CHEST_SEEN_M) continue;
        chest(c);
        const k = c.open < 0 || c.open >= OPENS_S ? 0 : smoothstep(0.04, 0.3, c.open) * (1 - smoothstep(0.5, OPENS_S, c.open)), rank = 2 + k * 3 - near(...c.foot) * 0.12;
        if (k <= 0 || rank <= best) continue;
        best = rank;
        lamp.anchor!.position.set(c.foot[0], c.foot[1] + 1, c.foot[2]);
        lamp.color.setRGB(...OPENS[c.kind].light);
        lamp.intensity = k * (2 + OPENS[c.kind].tall * 0.5);
      }
      for (let i = flashes.length - 1; i >= 0; i--) {
        const f = flashes[i], t = (f.age += dt) / f.life;
        if (t >= 1) { flashes.splice(i, 1); continue; }
        const x = f.x + (f.held ? me.x : 0), y = f.y + (f.held ? me.y : 0), z = f.z + (f.held ? me.z : 0), s = f.size * (0.35 + 0.65 * (1 - (1 - t) ** 3)), k = (1 - t) ** 1.8 * day * smoothstep(0.6, 1.6, near(x, y, z));
        facing(STAR, x, y, z, s, f.c, k, 0.15 * k, 0.4 + t);
      }
      for (let i = bits.length - 1; i >= 0; i--) {
        const b = bits[i];
        b.age += dt;
        if (b.age < 0) continue;
        if (b.of) { b.x += b.of.x; b.y += b.of.y; b.z += b.of.z; b.of = null; }
        const t = b.age / b.life;
        if (t >= 1) { bits[i] = bits[bits.length - 1]; bits.pop(); continue; }
        const slow = Math.exp(-b.drag * dt);
        b.vx *= slow; b.vy = b.vy * slow - b.fall * dt; b.vz *= slow;
        b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
        const x = b.x + (b.held ? me.x : 0), y = b.y + (b.held ? me.y : 0), z = b.z + (b.held ? me.z : 0), k = Math.min(1, t * 8) * (1 - t) ** 1.3 * day * smoothstep(0.4, 1.4, near(x, y, z));
        facing(HEART, x, y, z, b.size * 1.6, b.c, k * 1.3, 0.5 * k);
      }
      light.send();
      goods.send();
    },
    dispose() { light.dispose(); goods.dispose(); },
  };
}
