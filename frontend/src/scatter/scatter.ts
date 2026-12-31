// scatter.ts: the small things that fly when something happens in the world: sparks, embers, splinters of frost, crooked bits of storm, motes
// of magic, dust off the ground, and the pieces a broken block falls into. What a blow throws off a body is the fight's own (fight/effects.ts).
//
// All that is light or dust is quads in one draw (drops/light.ts), every piece an instance of one stone (Chips); nothing here has a body in
// the physics world, and with nothing in the air it costs nothing.
import * as THREE from 'three';
import { raise, sinks, type Whose } from '../game/flashes.ts';
import { mayLightHere } from '../net/gentle.ts';
import type { DamageKind } from '../GameMethods.ts';
import type { Point, Triple } from '../types/place.ts';
import { FLAME as TONGUE, GLOW, HEART, Light, PUFF as LUMP, RING, STAR, TAIL, type Tint } from '../drops/light.ts';
import { Dust } from '../fight/dust.ts';
import { earthOf } from '../fight/earth.ts';
import { makeLightRequest } from '../render/lightPool.tsx';
import { Chips } from './chips.ts';
import { Petals } from './petals.ts';
import { Steps } from './steps.ts';
import { stuffOf } from './stuff.ts';

/** What something at (x, z) and height `y` would come down on: null inside something solid, or where no ground is known. */
export type Floor = (x: number, z: number, y: number) => number | null;
export interface Sight { camera: THREE.Camera; /** How light the day is, 0 to 1. */ day: number; /** How much the hero is seen from behind, 0 through their own eyes. */ out: number }

const STREAK = 0, EMBER = 1, SPLINTER = 2, ARC = 3, MOTE = 4, PUFF = 5, FLASH = 6, FLAME = 7, DROP = 8, RIPPLE = 9;
interface Bit { kind: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; size: number; drag: number; fall: number; seed: number; /** Its colour, and for a puff how thick it is. */ c: [number, number, number]; k: number }

/** Ground that burns, and the black it leaves. `alight` is the fire's own id while it burns. */
interface Scorch { alight: number; age: number; since: number; blots: { x: number; y: number; z: number; ax: number; ay: number; az: number; bx: number; by: number; bz: number; turn: number }[]; x: number; y: number; z: number; r: number }
export interface Fire { id: number; pos: Point; radius: number; expiresAt: number }
const SCORCH_S = 16, SCORCHES = 12, BLOTS = 9;

const MOST = 640;
/** A flash of a hit further off than this is a speck in the view, m. */
const FAR_M = 25;
const TAU = Math.PI * 2;
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const hash = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
const _c = new THREE.Color(), _r = new THREE.Vector3(), _u = new THREE.Vector3(), _f = new THREE.Vector3(), _eye = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _from = new THREE.Vector3(), _to = new THREE.Vector3(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _s = new THREE.Vector3(), _q = new THREE.Vector3();
const FIRE = [1.3, 0.36, 0.05], SPRAY = [0.8, 0.92, 0.97], SMOKE = [0.2, 0.18, 0.17], JADE: Tint = [0.12, 1.25, 0.6], PALE_JADE: Tint = [0.9, 1.7, 1.3], SOOT: [number, number, number] = [0, 0, 0];
const _hot: [number, number, number] = [0, 0, 0], _cold: [number, number, number] = [0, 0, 0];

const JADE_LIGHT: Tint = [0.2, 1.35, 0.85];
export class Scatter {
  readonly group = new THREE.Group();
  readonly light = new Light(1500);
  readonly chips: Chips;
  readonly clouds = new Dust();
  readonly petals: Petals;
  /** What comes up where heroes tread. */
  readonly steps: Steps;
  /** One wish to the game's pool of lights, for fire and storm. */
  readonly lamp = makeLightRequest();
  private readonly bits: Bit[] = [];
  /** How much of everything there is: under 1 on a machine that should draw less. */
  much = 1;
  private n = 0;
  private turn = 0;
  private time = 0;
  private readonly random: () => number;

  private readonly floor: Floor;
  constructor(floor: Floor, random: () => number = Math.random) {
    this.floor = floor;
    this.random = random;
    this.chips = new Chips(floor, random);
    this.petals = new Petals(random);
    this.steps = new Steps(random);
    this.lamp.anchor = new THREE.Object3D();
    Object.assign(this.lamp, { distance: 6, decay: 1.7 });
    this.group.name = 'scatter';
    this.light.mesh.name = 'scatter-light';
    this.group.add(this.chips.mesh, this.clouds.mesh, this.light.mesh, this.petals.mesh, this.steps.group);
  }

  /** How many are in the air: quads and pieces. */
  get live() { return this.n + this.chips.live; }

  private bit(kind: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, drag: number, fall: number, c: readonly number[], k = 1) {
    let b: Bit;
    if (this.n < MOST) b = this.bits[this.n] ??= { kind, x, y, z, vx, vy, vz, age: 0, life, size, drag, fall, seed: 0, c: [0, 0, 0], k };
    else { this.turn = (this.turn + 1) % MOST; b = this.bits[this.turn]; this.n--; }
    this.n++;
    b.kind = kind; b.x = x; b.y = y; b.z = z; b.vx = vx; b.vy = vy; b.vz = vz; b.age = 0; b.life = life; b.size = size; b.drag = drag; b.fall = fall; b.k = k;
    b.seed = this.random() * 10;
    b.c[0] = c[0]; b.c[1] = c[1]; b.c[2] = c[2];
  }

  /** A burst of `kind` in `colour`; `amount` 6 for a tick of a fuse, 25 for a hit, 100 and more for something great. `dir` leans it one way; a light
   *  of nobody's own blow is a glint. */
  burst(at: Point, colour: THREE.ColorRepresentation, amount = 25, kind: DamageKind = 'physical', dir: Point | Triple | null = null, whose: Whose = 'blow') {
    const R = this.random, big = Math.min(2.4, 0.55 + Math.sqrt(amount) * 0.09), { x, y, z } = at;
    _c.set(colour);
    const most = Math.max(_c.r, _c.g, _c.b, 0.05), c: Tint = [_c.r / most * 1.25, _c.g / most * 1.25, _c.b / most * 1.25];
    let dx = 0, dy = 0, dz = 0;
    if (dir) { if ('x' in dir) { dx = dir.x; dy = dir.y; dz = dir.z; } else [dx, dy, dz] = dir; }
    const throwOut = (what: number, n: number, speed: number, up: number, life: number, size: number, drag: number, fall: number, tint: readonly number[] = c, k = 1) => {
      for (let i = 0; i < n; i++) {
        const a = R() * TAU, v = speed * (0.3 + R() * 0.9), rise = up * (0.25 + R());
        this.bit(what, x, y, z, Math.cos(a) * v + dx * speed * 0.7, rise + Math.max(0, dy) * speed * 0.4, Math.sin(a) * v + dz * speed * 0.7, life * (0.55 + R() * 0.8), size * (0.7 + R() * 0.7), drag, fall, tint, k);
      }
    };
    const some = (share: number, most: number) => Math.ceil(Math.min(most, amount * share) * this.much);
    const may = () => mayLightHere(whose, at, big);
    // Of a quick chain of hits the first flashes, and the rest throw their sparks.
    const flash = (size: number, life: number, k: number) => { if (Math.hypot(x - _eye.x, y - _eye.y, z - _eye.z) > FAR_M || may()) this.bit(FLASH, x, y, z, 0, 0, 0, life, size, 0, 0, c, k); };
    const lit = (k: number) => { if (raise(this.lamp, k * Math.min(9, 1 + amount * 0.09), may)) { this.lamp.color.setRGB(c[0], c[1], c[2]); this.lamp.anchor?.position.set(x, y + 0.2, z); } };
    switch (kind) {
      case 'fireball':
        throwOut(STREAK, some(0.45, 60), 4.8 * big, 4.8, 0.46, 0.015, 1.5, 10);
        throwOut(EMBER, some(0.5, 70), 1.8 * big, 2.4, 1.3, 0.034, 1.6, -0.9);
        if (amount >= 16) { flash(0.62 * big, 0.26, 1.2); lit(1); throwOut(PUFF, some(0.09, 9), 1.5 * big, 1.9, 1.2, 0.2 * big, 1.8, -0.9, [0.26, 0.23, 0.21], 0.18); }
        break;
      case 'iceball':
        throwOut(SPLINTER, some(0.6, 80), 2.9 * big, 3.2, 0.85, 0.07, 1.4, 7.5);
        throwOut(PUFF, some(0.13, 9), 2.3 * big, 0.35, 0.95, 0.17 * big, 3.2, 0.5, [0.6, 0.76, 0.95], 0.13);
        if (amount >= 16) flash(0.42 * big, 0.16, 0.6);
        break;
      case 'lightning':
        throwOut(ARC, 2 + some(0.09, 12), 3.2 * big, 2.2, 0.26, 0.4 * big, 3, 0);
        throwOut(STREAK, some(0.45, 60), 7.5 * big, 4.5, 0.26, 0.011, 2.4, 9);
        if (amount >= 12) { flash(0.55 * big, 0.12, 1); lit(1.1); }
        break;
      case 'arcane':
        throwOut(MOTE, some(0.6, 90), 1.5 * big, 2.1, 1.25, 0.03, 1.9, -0.35);
        if (amount >= 16) { flash(0.5 * big, 0.26, 0.6); lit(0.6); }
        break;
      default:
        throwOut(STREAK, some(0.6, 50), 4.4 * big, 4.4, 0.4, 0.015, 1.7, 12);
        if (amount >= 20) throwOut(PUFF, 4, 1.3 * big, 0.8, 0.7, 0.16 * big, 3, 0, [0.46, 0.4, 0.33], 0.4);
    }
  }

  /** Dust rolling out over the ground from (x, y, z): `size` 0.2 under a running foot, 1 under a crate. */
  dust(x: number, y: number, z: number, colour: THREE.ColorRepresentation, size: number, many: number, thick = 0.42, from = size * 0.3) {
    const R = this.random, turn = R() * TAU, n = Math.ceil(many * this.much);
    _c.set(colour);
    for (let i = 0; i < n; i++) {
      const a = turn + (i / n) * TAU + R() * 0.5, v = size * (3 + R() * 2.4), to = size * (0.62 + R() * 0.5);
      this.clouds.throw({ x: x + Math.cos(a) * from, y, z: z + Math.sin(a) * from, vx: Math.cos(a) * v, vy: R() * 0.3 * size, vz: Math.sin(a) * v, drag: 5, from: to * 0.36, to, colour: _c, thick: Math.min(0.85, thick * 1.8), life: 0.55 + size * 0.4 + R() * 0.3, lies: true }, R());
    }
  }

  /** A bough at (x, y, z) lets its snow go: lumps of it first, and the powder after them in a veil. */
  slide(x: number, y: number, z: number) {
    const R = this.random, n = Math.ceil(16 * this.much), turn = R() * TAU;
    _c.set(earthOf('snow').dust);
    for (let i = 0; i < n; i++) {
      const a = turn + (i / n) * TAU, off = R() * 0.75, lump = i % 3 === 0, to = lump ? 0.3 + R() * 0.14 : 0.45 + R() * 0.4;
      this.clouds.throw({ x: x + Math.cos(a) * off, y: y + R() * 0.7, z: z + Math.sin(a) * off, vx: Math.cos(a) * 0.35, vy: lump ? -3.6 - R() : -1.3 - R() * 1.2, vz: Math.sin(a) * 0.35, drag: lump ? 0.35 : 0.7, from: to * 0.4, to, colour: _c, thick: lump ? 0.85 : 0.5, life: lump ? 0.9 : 1.7 + R() * 0.8 }, R());
    }
  }

  /** One spark of light that hangs in the air and rises at `up` metres a second: a warm place, or a trail behind something small that flies. */
  glint(x: number, y: number, z: number, colour: THREE.ColorRepresentation, size: number, life: number, up = 0) {
    _c.set(colour);
    this.bit(EMBER, x, y, z, 0, up, 0, life, size, 0, 0, [_c.r, _c.g, _c.b]);
  }

  /** The wave of light goes by whoever stands at (x, y, z) (render/goldWave.ts): motes of gold get up out of the grass round them, and the petals with them. */
  gilds(x: number, y: number, z: number) {
    const R = this.random;
    for (let i = 0; i < Math.ceil(46 * this.much); i++) { const a = R() * TAU, r = 0.6 + 6.5 * Math.sqrt(R()); this.glint(x + Math.cos(a) * r, y + R() * 0.5 - 0.7, z + Math.sin(a) * r, 0xffb84d, 0.03 + R() * 0.05, 1.6 + R() * 2.2, 0.5 + R() * 1.3); }
    this.petals.raise(x, y, z, 0, 0, 2.6, 60, 0, 5);
  }

  /** A wave runs out over the water from (x, z) to `wide` metres off: a wall of foam that thins as it goes. */
  surge(x: number, y: number, z: number, wide: number) {
    const R = this.random, n = Math.ceil(54 * this.much), T = 1.35;
    for (let i = 0; i < n * 2; i++) {
      const a = ((i % n) / n) * TAU + R() * 0.1, v = (wide / T) * (i < n ? 1.55 : 1.3) * (0.94 + R() * 0.12), out = 1.4;
      if (i < n) this.bit(PUFF, x + Math.cos(a) * out, y + 0.35, z + Math.sin(a) * out, Math.cos(a) * v, 0.3 + R() * 0.5, Math.sin(a) * v, T * (0.85 + R() * 0.3), 0.55 + R() * 0.35, 0.75, 0.5, SPRAY, 0.5);
      else this.bit(DROP, x + Math.cos(a) * out, y + 0.1, z + Math.sin(a) * out, Math.cos(a) * v * 0.7, 4 + R() * 4, Math.sin(a) * v * 0.7, T, 0.015 + R() * 0.02, 0.9, 9.8, SPRAY, y);
    }
    for (let i = 0; i < 3; i++) this.bit(RIPPLE, x, y + 0.08, z, 0, 0, 0, T * (1 + i * 0.25), wide * (1 - i * 0.22), 0, 0, SPRAY, 0.5);
  }

  /** Something meets the water at (x, y, z), `y` its face: `force` 0.3 a hurried step, 1 a dive, 2 a fall from high up, 8 a sea serpent. */
  splash(x: number, y: number, z: number, force: number) {
    const R = this.random, n = Math.ceil((8 + force * 26) * this.much), high = Math.sqrt(force), tall = force > 3 ? 2.6 : 1; // a great one stands in its own mist
    for (let i = 0; i < n; i++) {
      // A crown that leans out, and a taller spout in the middle of it.
      const a = R() * TAU, spout = i % 4 === 0, r = (spout ? 0.08 : 0.24) * (0.6 + force * 0.5), out = (spout ? 0.35 : 1.5) * high * (0.6 + R() * 0.8);
      this.bit(DROP, x + Math.cos(a) * r, y, z + Math.sin(a) * r, Math.cos(a) * out, (spout ? 3.9 : 2.5) * high * (0.45 + R() * 0.75), Math.sin(a) * out, 0.55 + R() * 0.35 + force * 0.12, 0.011 + R() * 0.02 * Math.min(1.7, 0.7 + force * 0.4), 0.5, 9.8, SPRAY, y);
    }
    for (let i = 0; i < 2 + force * 5; i++) {
      const a = R() * TAU, v = 1.5 * high * R();
      this.bit(PUFF, x + Math.cos(a) * 0.2, y + 0.1, z + Math.sin(a) * 0.2, Math.cos(a) * v, (0.7 + R() * 1.1) * high * tall, Math.sin(a) * v, 0.45 + R() * 0.3 + force * 0.05, (0.12 + R() * 0.1) * (0.7 + force * 0.6), 1.5, 3.2, SPRAY, 0.19);
    }
    for (let i = 0; i < (force > 0.6 ? 2 : 1); i++) this.bit(RIPPLE, x, y + 0.05, z, 0, 0, 0, 1 + force * 0.4 + i * 0.4, 0.7 + force * 0.8 - i * 0.3, 0, 0, SPRAY, 0.24);
  }

  /** The block whose lowest corner is (x, y, z) comes apart. `share` under 1 for one of many. */
  breakUp(block: number, colour: string, x: number, y: number, z: number, share = 1) {
    const s = stuffOf(block, colour), R = this.random;
    this.chips.burst(s, x + 0.5, y + 0.5, z + 0.5, Math.max(3, Math.round(s.pieces * share)));
    const n = Math.ceil(s.puffs * share * this.much);
    _c.set(s.dust);
    for (let i = 0; i < n; i++) {
      const to = 0.5 + R() * 0.36;
      this.clouds.throw({ x: x + 0.2 + R() * 0.6, y: y + 0.2 + R() * 0.6, z: z + 0.2 + R() * 0.6, vx: (R() - 0.5) * 3.8, vy: 0.3 + R() * 0.8, vz: (R() - 0.5) * 3.8, drag: 3, from: to * 0.4, to, colour: _c, thick: 0.8, life: 0.8 + R() * 0.5 }, R());
    }
    if (!s.gleam) return;
    _c.set(s.gleam);
    const g = [_c.r * 1.6, _c.g * 1.6, _c.b * 1.6];
    for (let i = 0; i < 9 * share; i++) this.bit(SPLINTER, x + R(), y + R(), z + R(), (R() - 0.5) * 2.4, 1 + R() * 2, (R() - 0.5) * 2.4, 0.5 + R() * 0.5, 0.05, 1.4, 8, g);
  }

  /** A block is set down with its middle at `at`: dust from under its edges, a crumb or two. */
  settle(at: Point, block: number, colour: string) {
    const s = stuffOf(block, colour);
    this.dust(at.x, at.y - 0.5, at.z, s.dust, 0.62, 9, 0.4, 0.56);
    this.chips.crumbs(s, at.x, at.y - 0.42, at.z, 6);
  }

  /** The ground burns at each of `fires`, and stays black for a while where one has gone out. */
  fires(fires: readonly Fire[], dt: number) {
    const R = this.random, { floor } = this;
    for (const f of fires) {
      let s = this.scorched.find((o) => o.alight === f.id);
      if (!s) {
        const y = floor(f.pos.x, f.pos.z, f.pos.y + 1) ?? f.pos.y;
        this.scorched.push(s = { alight: f.id, age: 0, since: 0, blots: [], x: f.pos.x, y, z: f.pos.z, r: f.radius });
        if (this.scorched.length > SCORCHES) this.scorched.shift();
        for (let i = 0; i < BLOTS; i++) {
          const a = i * 2.4, out = f.radius * 0.72 * Math.sqrt(i / BLOTS), r = f.radius * (0.4 + R() * 0.18), x = f.pos.x + Math.cos(a) * out, z = f.pos.z + Math.sin(a) * out;
          const at = (px: number, pz: number) => { const h = floor(px, pz, y + 1); return h !== null && Math.abs(h - y) < 2 ? h : y; };
          s.blots.push({ x, y: at(x, z) + 0.07, z, ax: r, ay: (at(x + r, z) - at(x - r, z)) / 2, az: 0, bx: 0, by: (at(x, z + r) - at(x, z - r)) / 2, bz: r, turn: R() });
        }
        this.burst({ x: f.pos.x, y: y + 0.2, z: f.pos.z }, '#FF7A24', 30, 'fireball');
      }
      s.age = 0;
      // Fewer flames each when a whole trail burns.
      s.since += dt * (fires.length > 4 ? 24 : 44) * this.much;
      for (; s.since > 1; s.since--) {
        const a = R() * TAU, out = f.radius * Math.sqrt(R()) * 0.92, x = f.pos.x + Math.cos(a) * out, z = f.pos.z + Math.sin(a) * out, y = floor(x, z, s.y + 1) ?? s.y;
        if (Math.abs(y - s.y) > 1.5) continue;
        this.bit(FLAME, x, y - 0.02, z, (R() - 0.5) * 0.3, 0.1 + R() * 0.3, (R() - 0.5) * 0.3, 0.4 + R() * 0.45, 0.14 + (0.1 + R() * 0.26) * (1.25 - out / f.radius), 0.5, -1, FIRE);
        if (R() < 0.22) this.bit(EMBER, x, y + 0.3, z, (R() - 0.5) * 0.8, 1.4 + R(), (R() - 0.5) * 0.8, 1 + R() * 0.8, 0.026, 0.8, -0.7, FIRE);
        if (R() < 0.07) this.bit(PUFF, x, y + 0.8, z, 0, 1.2, 0, 1.5, 0.34, 1, -0.4, SMOKE, 0.2);
      }
    }
    for (const s of this.scorched) if (s.alight && !fires.some((f) => f.id === s.alight)) s.alight = 0;
  }
  private readonly scorched: Scorch[] = [];

  /** The thread between the hand at `from` and the creature at `to` that it takes in: two strands that wind tighter as `done` goes to 1. */
  tether(from: Point, to: Point, done: number) { Object.assign(this.held, { on: true, from, to, done }); }
  private readonly held = { on: false, from: { x: 0, y: 0, z: 0 } as Point, to: { x: 0, y: 0, z: 0 } as Point, done: 0 };

  /** One that can be bound now lies or stands at `at`, `wide` metres round: a ring of the binding's light breathes on the ground about it. */
  bindable(at: Point, wide: number) { Object.assign(this.ready, { on: true, wide }); Object.assign(this.ready.at, { x: at.x, y: at.y, z: at.z }); }
  private readonly ready = { on: false, wide: 1, at: { x: 0, y: 0, z: 0 } as Point };

  /** A creature joins the player: light winds up round it. */
  joined(at: Point, colour: THREE.ColorRepresentation) {
    this.burst({ x: at.x, y: at.y + 0.5, z: at.z }, colour, 30, 'arcane');
    _c.set(colour);
    const c = [_c.r * 1.25, _c.g * 1.25, _c.b * 1.25];
    for (let i = 0; i < 44; i++) { const a = (i / 44) * TAU * 2, r = 0.95; this.bit(MOTE, at.x + Math.cos(a) * r, at.y - 0.4 + (i / 44) * 0.7, at.z + Math.sin(a) * r, -Math.sin(a) * 2.6, 1.5 + (i / 44) * 1.2, Math.cos(a) * 2.6, 1.1 + this.random() * 0.4, 0.034, 0.5, 0, c); }
  }

  private facing(cell: number, x: number, y: number, z: number, size: number, c: Tint, k: number, cover = 0, turn = 0) {
    const s = Math.sin(turn) * size, q = Math.cos(turn) * size;
    this.light.put(cell, x, y, z, _a.copy(_r).multiplyScalar(q).addScaledVector(_u, s), _b.copy(_r).multiplyScalar(-s).addScaledVector(_u, q), c, k, cover);
  }
  /** A thread of light from `_from` to `_to`, `wide` at its head and `tail` of that at its end. */
  private thread(wide: number, tail: number, c: Tint, d: Tint, k: number, l: number, cover: number) {
    _v.copy(_from).sub(_to).cross(_f.copy(_from).sub(_eye)).normalize();
    this.light.band(TAIL, _from, _a.copy(_v).multiplyScalar(wide), _to, _b.copy(_v).multiplyScalar(wide * tail), c, d, 0, 1, k, l, cover);
  }

  step(dt: number, { camera, day, out }: Sight) {
    this.chips.step(dt, camera);
    this.clouds.step(dt);
    this.petals.step(dt, this.much);
    this.steps.step(dt);
    sinks(this.lamp, Math.exp(-dt * (7 + day * 9))); // by day it is over in a blink
    const { light, bits } = this;
    light.clear();
    this.time += dt;
    if (this.live || this.scorched.length || this.held.on || this.ready.on) {
      camera.updateWorldMatrix(true, false);
      camera.matrixWorld.extractBasis(_r, _u, _f);
      _eye.setFromMatrixPosition(camera.matrixWorld);
    }
    const glow = 0.45 + 0.55 * clamp(day * 1.1), lit = Math.max(0.08, day * (0.5 + 0.42 * day));
    for (let i = this.scorched.length - 1; i >= 0; i--) {
      const s = this.scorched[i];
      if (!s.alight && (s.age += dt) > SCORCH_S) { this.scorched.splice(i, 1); continue; }
      const k = 0.8 * Math.min(1, (SCORCH_S - s.age) / 5), hot = s.alight ? 1 : Math.exp(-s.age * 1.4);
      SOOT[0] = 0.035 * lit + 0.2 * hot; SOOT[1] = 0.03 * lit + 0.045 * hot; SOOT[2] = 0.028 * lit;
      for (const b of s.blots) light.put(LUMP, b.x, b.y, b.z, _a.set(b.ax, b.ay, b.az), _b.set(b.bx, b.by, b.bz), SOOT, k, 1);
    }
    if (this.held.on) this.strands(glow);
    if (this.ready.on) {
      const { at, wide } = this.ready, beat = this.time * 1.1 % 1, k = 0.9 + 0.25 * Math.sin(this.time * 5);
      light.put(RING, at.x, at.y + 0.08, at.z, _a.set(wide, 0, 0), _b.set(0, 0, wide), JADE_LIGHT, k, 0.6);
      const out = wide * (1.5 - beat * 0.5);
      light.put(RING, at.x, at.y + 0.08, at.z, _a.set(out, 0, 0), _b.set(0, 0, out), JADE_LIGHT, k * beat * (1 - beat) * 2.4, 0.4);
      this.ready.on = false;
    }
    for (let i = this.n - 1; i >= 0; i--) {
      const b = bits[i];
      b.age += dt;
      const t = b.age / b.life;
      if (t >= 1) { this.n--; bits[i] = bits[this.n]; bits[this.n] = b; continue; }
      const slow = Math.exp(-b.drag * dt);
      b.vx *= slow; b.vz *= slow; b.vy = b.vy * slow - b.fall * dt;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      const { x, y, z } = b, d = Math.hypot(x - _eye.x, y - _eye.y, z - _eye.z);
      // Nothing flies in the player's own face, and what is far off is never thinner than the eye can hold.
      const clear = out < 0.5 ? smooth(0.7, 1.8, d) : smooth(0.4, 1.2, d), far = Math.max(1, d / 8);
      if (clear <= 0.01) continue;
      const k = clear * glow;
      switch (b.kind) {
        case STREAK: {
          // White as it leaves, its own colour in the air, a dull red-brown of it at the end.
          const h = (1 - t) ** 2;
          for (let j = 0; j < 3; j++) { _hot[j] = b.c[j] * (1 + h) + h * 1.1; _cold[j] = b.c[j] * (1 - t * (0.2 + j * 0.3)); }
          _from.set(x, y, z);
          _to.set(x - b.vx * 0.024, y - b.vy * 0.024, z - b.vz * 0.024);
          this.thread(b.size * far * (1 - t * 0.5), 0.2, _hot, _cold, k * 1.5 * (1 - t) ** 0.6, 0, 0.4);
          break;
        }
        case EMBER: {
          b.x += Math.sin(b.age * 5 + b.seed * 7) * dt * 0.5; b.z += Math.cos(b.age * 4.1 + b.seed * 5) * dt * 0.5;
          const flick = 0.65 + 0.35 * Math.sin(b.age * 23 + b.seed * 9), a = k * flick * smooth(0, 0.08, t) * (1 - t) ** 0.8;
          for (let j = 0; j < 3; j++) { _hot[j] = b.c[j] * 1.3 + 0.55 * (1 - t); _cold[j] = b.c[j] * (1 - t * 0.3 * j); }
          this.facing(GLOW, x, y, z, b.size * 3.4 * far, _cold, a * 0.55, 0.12);
          this.facing(HEART, x, y, z, b.size * 1.4 * far * (1 - t * 0.5), _hot, a * 1.7, 0.8);
          break;
        }
        case SPLINTER: {
          // A flake that turns: it catches the light for a moment, and is nearly nothing between.
          const spin = b.age * (7 + b.seed) + b.seed * 3, gl = Math.abs(Math.sin(spin)) ** 3, s = b.size * far, a = k * (1 - t) ** 0.5;
          for (let j = 0; j < 3; j++) _hot[j] = b.c[j] * 0.9 + 0.35 + gl * 0.9;
          _from.set(x, y, z).addScaledVector(_r, Math.cos(spin) * s * 0.8).addScaledVector(_u, Math.sin(spin) * s * 0.8);
          _to.set(x, y, z).multiplyScalar(2).sub(_from);
          this.thread(s * (0.12 + 0.2 * Math.abs(Math.cos(spin * 0.7))), 0.5, _hot, b.c, a * 0.9, a * 0.8, 0.75);
          if (gl > 0.6) this.facing(STAR, x, y, z, s * 2.1, _hot, a * (gl - 0.6) * 2, 0, b.seed);
          break;
        }
        case ARC: {
          // It is somewhere else every fortieth of a second, and as bright: it fades and does not flicker.
          const n = Math.floor(b.age / 0.026) + b.seed * 40, a = k * 0.9 * (1 - t) ** 0.5;
          for (let j = 0; j < 3; j++) _hot[j] = b.c[j] * 0.8 + 1;
          const v = Math.hypot(b.vx, b.vy, b.vz) || 1, far0 = b.size * 0.4;
          _from.set(x - (b.vx / v) * far0, y - (b.vy / v) * far0, z - (b.vz / v) * far0);
          for (let s = 0; s < 4; s++) {
            const g = far0 + b.size * 0.32, w = b.size * 0.26;
            _to.set(_from.x + (b.vx / v) * g * 0.8 + (hash(n + s * 3) - 0.5) * w * 2, _from.y + (b.vy / v) * g * 0.8 + (hash(n + s * 3 + 1) - 0.5) * w * 2, _from.z + (b.vz / v) * g * 0.8 + (hash(n + s * 3 + 2) - 0.5) * w * 2);
            this.thread(0.055 * far * (1 - s * 0.18), 0.8, b.c, b.c, a * 0.5, a * 0.4, 0);
            this.thread(0.016 * far * (1 - s * 0.18), 0.8, _hot, _hot, a * 1.5, a * 1.3, 0.5);
            _from.copy(_to);
          }
          break;
        }
        case MOTE: {
          // It winds upward round where it began.
          const w = 2.6 * dt, vx = b.vx; b.vx += -b.vz * w; b.vz += vx * w;
          const wink = Math.max(0, Math.sin(b.age * 9 + b.seed * 9)) ** 4, a = k * smooth(0, 0.1, t) * (1 - t) ** 0.7;
          for (let j = 0; j < 3; j++) _hot[j] = b.c[j] * 1.1 + 0.75;
          this.facing(GLOW, x, y, z, b.size * 4 * far, b.c, a * 0.5);
          this.facing(HEART, x, y, z, b.size * 1.35 * far, _hot, a * 1.1, 0.6);
          if (wink > 0.1) this.facing(STAR, x, y, z, b.size * 4.4 * far, _hot, a * wink * 0.8, 0, b.seed + b.age);
          break;
        }
        case FLAME: {
          // A tongue: yellow at its root, red as it lets go.
          for (let j = 0; j < 3; j++) _hot[j] = b.c[j] * (1.25 - t * 0.5) + (j === 1 ? 0.3 * (1 - t) ** 2 : j === 2 ? 0.05 * (1 - t) ** 3 : 0.1);
          const w = b.size * (1.1 - t * 0.55), h = b.size * (0.9 + Math.sin(t * Math.PI) * 1.1), lean = Math.sin(b.age * 11 + b.seed * 6) * 0.22 * h;
          _a.copy(_r).multiplyScalar(w * (b.seed > 5 ? 1 : -1));
          light.put(TONGUE, x + _r.x * lean, y + h, z + _r.z * lean, _a, _b.set(_r.x * lean, h, _r.z * lean), _hot, clear * (0.6 + 0.4 * glow) * Math.min(1, t * 8) * (1 - t) ** 0.7 * 1.15, 0.4);
          break;
        }
        case DROP: {
          if (y < b.k && b.vy < 0) { b.age = b.life; continue; } // back in the water
          for (let j = 0; j < 3; j++) _hot[j] = b.c[j] * lit * 1.15;
          // Drawn out the way it goes, a bead as it hangs.
          const v = Math.hypot(b.vx, b.vy, b.vz) || 1, wide = b.size * far * 2.6;
          _b.set(b.vx / v, b.vy / v, b.vz / v);
          _a.copy(_b).cross(_v.set(x, y, z).sub(_eye)).normalize().multiplyScalar(wide);
          light.put(HEART, x, y, z, _a, _b.multiplyScalar(wide * (1 + v * 0.55)), _hot, clear * Math.min(1, (1 - t) * 3) * 1.15, 0.85);
          break;
        }
        case RIPPLE: {
          const wide = b.size * (0.2 + 0.8 * Math.sqrt(t));
          for (let j = 0; j < 3; j++) _hot[j] = b.c[j] * lit;
          light.put(RING, x, y, z, _a.set(wide, 0, 0), _b.set(0, 0, wide), _hot, clear * b.k * (1 - t) ** 1.5 * Math.min(1, t * 10), 1);
          break;
        }
        case PUFF: {
          _cold[0] = b.c[0] * lit; _cold[1] = b.c[1] * lit; _cold[2] = b.c[2] * lit;
          this.facing(LUMP, x, y, z, b.size * (0.6 + 1.9 * Math.sqrt(t)), _cold, clear * b.k * (1 - t) ** 1.3 * Math.min(1, t * 9 + 0.2) * 1.6, 1, b.seed + b.age * (b.seed - 5) * 0.09);
          break;
        }
        default: {
          const grow = 1 - (1 - t) ** 3, a = k * b.k * (1 - t) ** 1.6;
          for (let j = 0; j < 3; j++) _hot[j] = b.c[j] + 0.5;
          this.facing(GLOW, x, y, z, b.size * (0.7 + 0.9 * grow), b.c, a * 1.1);
          this.facing(HEART, x, y, z, b.size * 0.55 * (1 - t), _hot, a * 1.5);
        }
      }
    }
    light.send();
  }
  private strands(glow: number) {
    const { from, to, done } = this.held, STEPS = 14;
    this.held.on = false;
    _w.set(to.x - from.x, to.y - from.y, to.z - from.z);
    const long = _w.length();
    if (long < 0.05) return;
    _w.divideScalar(long);
    _s.set(_w.z, 0, -_w.x).normalize();
    _q.crossVectors(_w, _s);
    const k = glow * (0.45 + 0.75 * done), wide = 0.13 * (1 - done * 0.6);
    for (const turn of [0, Math.PI]) {
      _from.set(from.x, from.y, from.z);
      for (let i = 1; i <= STEPS; i++) {
        const u = i / STEPS, a = turn + u * long * 2.4 - this.time * (7 + done * 9), r = wide * Math.sin(u * Math.PI);
        _to.set(from.x, from.y, from.z).addScaledVector(_w, u * long).addScaledVector(_s, Math.cos(a) * r).addScaledVector(_q, Math.sin(a) * r);
        this.thread(0.05, 1, JADE, JADE, k * 0.5, k * 0.5, 0);
        this.thread(0.014, 1, PALE_JADE, PALE_JADE, k, k, 0.4);
        _from.copy(_to);
      }
    }
    // What it draws out of the creature runs down the thread to the hand.
    for (let i = 0; i < 7; i++) {
      const u = 1 - ((this.time * (0.9 + done) + i / 7) % 1), s = Math.sin(u * Math.PI);
      this.facing(HEART, from.x + _w.x * u * long, from.y + _w.y * u * long, from.z + _w.z * u * long, 0.07, PALE_JADE, k * 1.3 * s, 0.5);
    }
    this.facing(GLOW, to.x, to.y, to.z, 0.34 + 0.3 * done, JADE, k * 0.6);
  }
  dispose() { this.light.dispose(); this.chips.dispose(); this.clouds.dispose(); this.petals.dispose(); this.steps.dispose(); }
}
