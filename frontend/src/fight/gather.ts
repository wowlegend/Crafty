// gather.ts: a great blow being held for, as it is seen. Light runs up the blade from the guard to the point as it fills, lines of it are drawn in out of
// the air, the wind turns about the feet with the dust in it, and what lies loose on the ground comes up off it and hangs there, until it is all let go.
import * as THREE from 'three';
import type { Dust } from './dust.ts';
import type { Earth } from './earth.ts';
import { CLOD, GLOW, LENS, RING, STAR, type Quads } from './quads.ts';
import { filled, stageOf, type Stage } from './charge.ts';
import { press } from '../render/wind.ts';

export type RGB = readonly [number, number, number];
/** What is told of it each frame while the weapon is back. */
export interface Held {
  /** How long it has been. */
  ms: number;
  /** Where the light begins on what is held, and its far end, world. */
  from: THREE.Vector3; to: THREE.Vector3;
  /** Where they stand. */
  x: number; y: number; z: number;
  /** The light's own colour, and the white at its heart. */
  glow: RGB; core: RGB;
  /** What is swung is heavy at its end: the light is there, and not along it. */
  head: boolean;
  /** Seen through the eyes of the one who holds it. */
  eyes: boolean;
  /** It has been let go at this stage and is on its way: all that was in it still is, until its edge comes live. */
  goes: 0 | Stage;
}
/** Where a frame is drawn: the lights, the things that fly, the dust. */
export interface Easel {
  light: Quads; thing: Quads; clouds: Dust;
  /** The eye, and what lies to its right and over it. */
  eye: THREE.Vector3; right: THREE.Vector3; up: THREE.Vector3;
  /** Half of what it sees across and up, a metre before it. */
  across: number; tall: number;
  /** How much light there is by day for what gives none; and how much of a flash the player wants, 0 to 1. */
  day: number; bright: number;
}
interface Streak { x: number; y: number; z: number; far: number; on: number; age: number; life: number; wide: number }
interface Stone { x: number; z: number; y: number; vy: number; high: number; floor: number; size: number; turn: number; spin: number; cell: number; tone: number; r: number; g: number; b: number }

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _p = new THREE.Vector3(), _q = new THREE.Vector3(), _d = new THREE.Vector3(), _n = new THREE.Vector3(), _c = new THREE.Color();
/** How fast the lines come in, a second, and how many stones each stage lifts. */
const GOES = [0, 0.4, 0.7, 1] as const;
const LINES = [26, 40, 58, 74] as const, STONES = [0, 5, 6, 8] as const;
/** The flash as a stage is reached: how long it lasts, s, and how big it is, m. */
const FLASH_S = 0.26, FLASH = [0, 0.4, 0.58, 0.9] as const;

export class Gather {
  /** What it was last told; null once the weapon has gone. */
  held: Held | null = null;
  private fill = 0; private stage: 0 | Stage = 0; private since = 9; private clock = 0; private dust = 0; private line = 0;
  private readonly lines: Streak[] = [];
  /** Where the light is seen to be. Through the holder's own eyes what is held back is behind them: then it comes in round the edge of sight, from that side. */
  private readonly aim = new THREE.Vector3(); private hidden = false;
  readonly stones: Stone[] = [];
  private readonly R: () => number;
  constructor(random: () => number) { this.R = random; }
  /** Nothing of the last one is left. */
  get idle() { return !this.held && !this.lines.length; }
  /** Told as the weapon goes back. */
  begin() { this.fill = this.stage = 0; this.since = 9; this.lines.length = this.stones.length = 0; }

  /** One frame of it, `dt` s. Says which stage it has just reached, 0 for none. */
  step(dt: number, on: Easel, earth: Earth, floor: (x: number, z: number) => number): 0 | Stage {
    const { held: h } = this;
    let reached: 0 | Stage = 0;
    this.clock += dt; this.since += dt;
    if (h) {
      const s = h.goes || stageOf(h.ms), w = h.goes ? GOES[h.goes] : filled(h.ms);
      if (s > this.stage && !h.goes) { reached = s as Stage; this.since = 0; this.lifts(h, s as Stage, earth, floor); }
      this.stage = s;
      this.fill += (w - this.fill) * (1 - Math.exp(-dt * 14));
      this.looks(h, on);
      if (!h.goes) this.draws(h, w, on, dt, earth, floor);
      this.blade(h, on);
      this.comes(h, on, dt);
      this.hangs(h, on, dt);
    } else this.lines.length = 0;
    return reached;
  }

  /** Finds where the light is seen to be. */
  private looks(h: Held, on: Easel) {
    const { aim } = this;
    aim.lerpVectors(h.from, h.to, h.head ? 0.8 : 0.55); this.hidden = false;
    if (!h.eyes) return;
    _n.crossVectors(on.up, on.right); _p.subVectors(aim, on.eye);
    const ahead = _p.dot(_n), y = _p.dot(on.up) / on.tall, off = Math.max(Math.abs(_p.dot(on.right) / on.across), Math.abs(y)) || 1;
    if (ahead > 0.25 && off < ahead * 0.92) return;
    // To the side of the hand that has it, clear of whoever is before them.
    const x = _p.subVectors(h.from, on.eye).dot(on.right) < 0 ? -off : off;
    this.hidden = true;
    aim.copy(on.eye).addScaledVector(_n, 0.9).addScaledVector(on.right, (x / off) * on.across * 0.88).addScaledVector(on.up, (y / off) * on.tall * 0.88);
  }

  /** What comes to it from all round: the wind, the dust and the light. */
  private draws(h: Held, w: number, on: Easel, dt: number, earth: Earth, floor: (x: number, z: number) => number) {
    const { R } = this;
    press(h.x, h.z, 0.35 + 0.65 * w, on.bright);
    // The wind goes round them, and takes the dust with it.
    this.dust += dt * (4 + 15 * w);
    for (; this.dust >= 1; this.dust--) {
      const a = R() * 6.283, r = (h.eyes ? 1.7 : 1.05) + R() * 0.45, v = 1.5 + 2.6 * w, x = Math.cos(a), z = Math.sin(a);
      const px = h.x + x * r, pz = h.z + z * r, size = 0.3 + 0.32 * w * R();
      on.clouds.throw({ x: px, y: floor(px, pz) + 0.06, z: pz, vx: -z * v - x * 0.9, vy: 0.25 + 0.7 * w * R(), vz: x * v - z * 0.9, drag: 1.7, from: size * 0.4, to: size, colour: earth.dust, thick: 0.3 + 0.3 * w, life: 0.45 + R() * 0.4, lies: false }, R());
    }
    this.line += dt * LINES[this.stage];
    for (; this.line >= 1; this.line--) {
      const a = R() * 6.283, u = R() * 1.7 - 0.7, c = Math.sqrt(Math.max(0, 1 - u * u));
      this.lines.push({ x: Math.cos(a) * c, y: u, z: Math.sin(a) * c, far: (0.75 + R() * (0.6 + 0.5 * w)) * (h.eyes ? 0.6 : 1), on: R(), age: 0, life: 0.3 - 0.1 * w + R() * 0.12, wide: 0.007 + 0.007 * R() });
    }
  }

  /** What lies loose jumps up off the ground at each stage, and stays up. */
  private lifts(h: Held, s: Stage, earth: Earth, floor: (x: number, z: number) => number) {
    const { R } = this;
    for (const k of this.stones) k.vy += 1.1 + R();
    for (let i = 0; i < STONES[s] * (h.eyes ? 2 : 1); i++) {
      // Through their own eyes, they come up where those look.
      const a = R() * 6.283, r = (h.eyes ? 1.5 : 0.5) + R() * 0.85, x = h.x + Math.cos(a) * r, z = h.z + Math.sin(a) * r, y = floor(x, z);
      _c.setHex(i % 3 ? earth.crumbs : earth.dust);
      this.stones.push({ x, z, y, floor: y, vy: 1.6 + R() * 1.6, high: (h.eyes ? 0.6 : 0.2) + R() * (0.25 + 0.3 * s), size: 0.022 + R() * R() * (0.03 + 0.02 * s), turn: R() * 6, spin: (R() - 0.5) * 7, cell: CLOD + (i & 1), tone: 0.75 + R() * 0.4, r: _c.r, g: _c.g, b: _c.b });
    }
  }
  private hangs(h: Held, on: Easel, dt: number) {
    const w = this.fill;
    for (const k of this.stones) {
      // A spring to where it hangs, which shakes the more there is in the blade.
      const to = k.floor + k.high * (0.55 + 0.6 * w) + Math.sin(this.clock * 2.3 + k.turn * 3) * 0.035, x = k.x - h.x, z = k.z - h.z, round = dt * (0.35 + 0.9 * w);
      k.vy += ((to - k.y) * 46 - k.vy * 6.5) * dt; k.y = Math.max(k.floor + 0.02, k.y + k.vy * dt);
      k.x = h.x + x - z * round; k.z = h.z + z + x * round;
      k.turn += k.spin * dt * (0.4 + w);
      const shake = 0.006 * w * on.bright, c = Math.cos(k.turn) * k.size, s = Math.sin(k.turn) * k.size, tone = k.tone * on.day;
      _a.copy(on.right).multiplyScalar(c).addScaledVector(on.up, s); _b.copy(on.right).multiplyScalar(-s).addScaledVector(on.up, c);
      on.thing.add(k.x + Math.sin(this.clock * 71 + k.spin) * shake, k.y + Math.sin(this.clock * 83 + k.turn) * shake, k.z, _a, _b, k.cell, k.r * tone, k.g * tone, k.b * tone, 1);
    }
  }

  /** The light on what is held. */
  private blade(h: Held, on: Easel) {
    const { fill: w, since } = this, { light, eye, bright } = on, [gr, gg, gb] = h.glow, [cr, cg, cb] = h.core, long = _d.subVectors(h.to, h.from).length() || 1;
    const jump = Math.max(0, 1 - since / FLASH_S) * bright, full = this.stage === 3, beat = full ? 0.86 + 0.14 * Math.sin(this.clock * 9) * bright : 1;
    const seen = Math.min(1, Math.max(0.3, eye.distanceTo(h.to) / 2.2)), up = h.head ? 1 : 0.16 + 0.84 * w;
    _d.divideScalar(long);
    // Across it, as the eye sees it.
    _p.lerpVectors(h.from, h.to, 0.5); _n.subVectors(eye, _p).normalize(); _q.crossVectors(_n, _d).normalize(); // `_n`: before the steel, so that its light lies on it
    const n = h.head ? 3 : 7, power = (0.18 + 0.82 * w) * beat + jump * 0.9;
    for (let i = 0; i < n; i++) {
      const v = ((i + 0.5) / n) * up, lick = 1 + 0.22 * Math.sin(this.clock * (17 + i * 3.1) + i * 2.4) * bright, wide = (h.head ? 0.22 : 0.055 + 0.035 * v) * (0.55 + 0.6 * w + 0.5 * jump) * lick * seen;
      _p.lerpVectors(h.from, h.to, h.head ? 0.55 + v * 0.45 : v).addScaledVector(_n, h.head ? 0.26 : 0.06);
      _a.copy(_d).multiplyScalar(h.head ? wide : (long * up / n) * 1.6); _b.copy(_q).multiplyScalar(wide);
      light.add(_p.x, _p.y, _p.z, _a, _b, GLOW, gr * 1.15 * power, gg * 1.15 * power, gb * 1.15 * power, 0.8);
    }
    if (this.hidden) for (let i = 0; i < 3; i++) {
      const wide = (0.26 + 0.3 * w + 0.2 * jump) * (1 + i * 0.5) * (1 + 0.1 * Math.sin(this.clock * (11 + i * 5)) * bright), k = (0.5 - i * 0.13) * power;
      _a.copy(on.right).multiplyScalar(wide); _b.copy(on.up).multiplyScalar(wide);
      light.add(this.aim.x, this.aim.y, this.aim.z, _a, _b, GLOW, (gr + cr * 0.2) * k, (gg + cg * 0.2) * k, (gb + cb * 0.2) * k, 0.8);
    }
    if (!h.head) {
      _p.lerpVectors(h.from, h.to, up * 0.5).addScaledVector(_n, 0.065); _a.copy(_d).multiplyScalar(long * up * 0.62); _b.copy(_q).multiplyScalar((0.03 + 0.03 * w + 0.05 * jump) * seen);
      light.add(_p.x, _p.y, _p.z, _a, _b, LENS, (cr + gr) * 0.95 * power, (cg + gg) * 0.95 * power, (cb + gb) * 0.95 * power, 0.9);
    }
    // A spark that runs up it as a stage is reached, and stands at its point while it is full.
    const t = since / FLASH_S, run = Math.min(1, t * 2.4), size = h.head ? 1 : Math.min(1, Math.max(0.5, long)), big = size * FLASH[this.stage] * (t < 1 ? 0.35 + 0.65 * Math.sin(Math.min(1, t * 1.6) * Math.PI * 0.72) : 0) * (0.35 + 0.65 * bright);
    const star = Math.max(big, full ? (0.26 + 0.06 * Math.sin(this.clock * 6) * bright) * size : 0) * seen;
    if (star > 0.01) {
      _p.lerpVectors(h.from, h.to, h.head ? 0.8 : run); if (this.hidden) _p.copy(this.aim); else if (h.head) _p.addScaledVector(_n, 0.3);
      _a.copy(on.right).multiplyScalar(star); _b.copy(on.up).multiplyScalar(star);
      const k = t < 1 ? 1.3 - 0.5 * t : 0.8;
      light.add(_p.x, _p.y, _p.z, _a, _b, STAR, (cr * 0.7 + gr * 1.9) * k, (cg * 0.7 + gg * 1.9) * k, (cb * 0.7 + gb * 1.9) * k, 1);
    }
    if (t < 1 && bright > 0.3) {
      const r = size * FLASH[this.stage] * 1.35 * (1 - (1 - t) ** 3) * seen, a = (1 - t) ** 1.6 * bright;
      _a.copy(on.right).multiplyScalar(r); _b.copy(on.up).multiplyScalar(r);
      light.add(_p.x, _p.y, _p.z, _a, _b, RING, gr * 1.6, gg * 1.6, gb * 1.6, a);
    }
  }

  /** The lines that are drawn in: each ends on the blade, wherever that has gone meanwhile, and goes faster the nearer it is. */
  private comes(h: Held, on: Easel, dt: number) {
    const { lines, fill: w } = this, { light, eye } = on, [gr, gg, gb] = h.glow, [cr, cg, cb] = h.core;
    for (let i = lines.length - 1; i >= 0; i--) {
      const l = lines[i];
      l.age += dt;
      const t = l.age / l.life;
      if (t >= 1) { lines[i] = lines[lines.length - 1]; lines.pop(); continue; }
      const near = 1 - t ** 1.7, long = l.far * Math.min(near, 0.1 + 0.34 * t);
      if (this.hidden) _p.copy(this.aim); else _p.lerpVectors(h.from, h.to, h.head ? 0.5 + l.on * 0.5 : l.on * (0.25 + 0.75 * w));
      _d.set(l.x, l.y, l.z);
      _p.addScaledVector(_d, l.far * near);
      const clear = Math.min(1, Math.max(0, (eye.distanceTo(_p) - 0.35) * 1.6));
      if (clear <= 0) continue;
      _q.crossVectors(_d, _a.copy(_p).sub(eye)).normalize();
      _a.copy(_d).multiplyScalar(long * 0.5); _b.copy(_q).multiplyScalar(l.wide * (1 + w * 0.8));
      const k = 1.2 + 1.6 * t, a = Math.min(1, t * 3.5) * clear;
      light.add(_p.x, _p.y, _p.z, _a, _b, LENS, (gr + cr * t) * k, (gg + cg * t) * k, (gb + cb * t) * k, a);
    }
  }
}
