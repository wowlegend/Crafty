// herds.ts: the great herds of the open land. They graze, lift their heads when somebody comes, and run as one: the alarm goes through them like a wind through
// grass, they keep off water, rock and houses, and part round whoever stands in their way. Now and then they run for the joy of it, past whoever is there
// to see. How they look and move their legs is render/herdMaterial.ts. Each page has its own, as it has its own birds.
import { hash01 } from '../game/grassVariation.ts';
import type { BiomeName } from './biomeTable.ts';

export type Breed = 'lyrehorn' | 'oryx' | 'caribou' | 'horse';
/** Which land each lives on. In a wood there is no room for one. */
const LIVES: Partial<Readonly<Record<BiomeName, Breed>>> = { savanna: 'lyrehorn', plains: 'horse', meadow: 'horse', desert: 'oryx', mesa: 'oryx', snow: 'caribou' };
/** How big one is beside its model, how many of a full herd there are, what it runs at, metres a second, how high it leaps for joy, and the colours of its coat. */
export const BREEDS: Readonly<Record<Breed, { size: number; share: number; speed: number; leap: number; coats: readonly string[] }>> = {
  lyrehorn: { size: 0.98, share: 1, speed: 13, leap: 1.25, coats: ['#c0925f', '#cb9e6a', '#b3834f', '#c69a6c'] },
  oryx: { size: 1.12, share: 0.55, speed: 12, leap: 0.3, coats: ['#cdbfa6', '#d6c9b4', '#c0b29a'] },
  caribou: { size: 1.1, share: 0.9, speed: 11.5, leap: 0.35, coats: ['#8a705b', '#9a826b', '#775f4d', '#a58d76'] },
  horse: { size: 1.2, share: 0.5, speed: 14, leap: 0.4, coats: ['#8e4722', '#a85f2e', '#c4a472', '#6a6764', '#3a2e29', '#d6c096', '#b3aea7', '#7a3d20'] },
};

/** A square of land that may hold a herd, metres, and how far off one is still there. */
export const CELL = 330, SEEN = 250;
/** Nearer the village than this none comes, metres. */
const VILLAGE = 95;
/** One who runs scares them from here, one who walks from nearer, and one who stands still from nearer yet, metres from the nearest of them. */
const RUNS_M = 27, WALKS_M = 12, STANDS_M = 4;

export interface Herd { key: string; x: number; z: number; breed: Breed }
export interface Land { biome: BiomeName; isWater: boolean; groundY: number }
/** The herd whose place is about (x, z), if they have the room there: dry, open and even enough. */
function roomAt(x: number, z: number, key: string, landAt: (x: number, z: number) => Land): Herd | null {
  const here = landAt(x, z), breed = LIVES[here.biome];
  if (!breed || here.isWater || Math.hypot(x, z) < VILLAGE + 35) return null;
  let room = 0;
  for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2, r = k % 2 ? 34 : 18, l = landAt(x + Math.cos(a) * r, z + Math.sin(a) * r); if (!l.isWater && LIVES[l.biome] && Math.abs(l.groundY - here.groundY) < r * 0.3) room++; }
  return room >= 7 ? { key, x, z, breed } : null;
}
/** Every world has one within sight of the village, on the first good land round it, so that whoever sets out meets it. */
export function homeHerd(seed: number, landAt: (x: number, z: number) => Land): Herd | null {
  const from = hash01(seed | 0, 77, 5) * Math.PI * 2;
  for (const r of [140, 165, 195, 230]) for (let i = 0; i < 16; i++) {
    const a = from + (i / 16) * Math.PI * 2, h = roomAt(Math.sin(a) * r, Math.cos(a) * r, 'home', landAt);
    if (h) return h;
  }
  return null;
}
/** The herd of a square of land, or null: about six in ten that have the room hold one. */
export function herdIn(cx: number, cz: number, seed: number, landAt: (x: number, z: number) => Land): Herd | null {
  const of = (n: number) => hash01(cx * 5113 + n * 97, cz * 8513 + n * 29, seed | 0);
  if (of(1) > 0.62) return null;
  // Three places in it are looked at: the first with room for them all is theirs.
  for (let i = 0; i < 3; i++) {
    const h = roomAt((cx + 0.12 + of(2 + i * 2) * 0.76) * CELL, (cz + 0.12 + of(3 + i * 2) * 0.76) * CELL, `${cx}_${cz}`, landAt);
    if (h) return h;
  }
  return null;
}

export interface Beast {
  x: number; y: number; z: number; yaw: number; /** Metres a second. */ v: number;
  /** Where in its stride it is; how much of a gallop that is, under 0 where it stands; how far down its head is; how far round it looks, radians. */
  phase: number; gait: number; graze: number; look: number;
  slope: number; bank: number; size: number; dice: number;
  /** Where it means to feed, and till when it stays there. */ spotX: number; spotZ: number; stays: number;
  /** Its place in the herd that runs, 0 in front to 1 behind and -1 to 1 across; when the alarm reaches it. */ back: number; across: number; starts: number;
  /** Seconds into a leap, or -1; how high it goes; and what it goes round a tree by. */ leapt: number; high: number; round: number; floor: number; /** How often in a row the ground was not where it goes. */ lost: number;
}
export interface Who { x: number; z: number; /** Metres a second. */ speed: number }
/** What is on top at a place, a tree's crown too, or null where none is known; `land`: the bare land there, whatever stands on it; `open` where a herd may run. */
export interface Ground { height: (x: number, z: number) => number | null; land: (x: number, z: number) => number; open: (x: number, z: number) => boolean }

const TAU = Math.PI * 2, LEAP_S = 0.78;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** The shorter way round from `a` to `b`. */
const way = (a: number, b: number) => { const d = (((b - a) % TAU) + TAU) % TAU; return d > Math.PI ? d - TAU : d; };
const WAYS = [0, 0.35, -0.35, 0.7, -0.7, 1.1, -1.1, 1.6, -1.6, 2.2, -2.2, Math.PI] as const;

/** One herd, as it lives while somebody is near. */
export class Roaming {
  readonly beasts: Beast[]; readonly of: Herd;
  mode: 'graze' | 'run' = 'graze';
  /** Its middle. */ x: number; z: number;
  /** How much they mind somebody, 0 to 1. */ wary = 0;
  private time = 0; private until = 0; private next: number; private turn = 0;
  /** Who leads: where, which way and how fast. */ private lx: number; private lz: number; private heading = 0; private speed = 0; private bend = 0; private calm = 0; private asked = 0; private aim: { x: number; z: number } | null = null;
  private readonly draw: () => number; private readonly ground: Ground;

  constructor(of: Herd, many: number, draw: () => number, ground: Ground) {
    this.of = of; this.draw = draw; this.ground = ground; this.x = this.lx = of.x; this.z = this.lz = of.z;
    const { size } = BREEDS[of.breed], n = Math.max(8, Math.round(many * BREEDS[of.breed].share)), wide = 3.5 + Math.sqrt(n) * 2.3;
    this.next = 14 + draw() * 22;
    this.beasts = Array.from({ length: n }, (_, i) => {
      const a = draw() * TAU, r = Math.sqrt(draw()) * wide, x = of.x + Math.cos(a) * r, z = of.z + Math.sin(a) * r, y = Math.min(ground.height(x, z) ?? Infinity, ground.land(x, z));
      return {
        x, y, z, yaw: draw() * TAU, v: 0, phase: draw(), gait: -1, graze: draw() < 0.7 ? 1 : 0, look: 0, slope: 0, bank: 0, dice: draw() * 0.999, floor: y,
        size: size * (i % 7 === 3 ? 0.62 + 0.1 * draw() : 0.9 + 0.17 * draw()), // one in seven is a young one
        spotX: x, spotZ: z, stays: draw() * 9, back: i / n, across: draw() * 2 - 1, starts: 0, leapt: -1, high: 0, round: 0, lost: 0,
      };
    });
  }

  /** They go: along `heading`, the nearest to (x, z) first. */
  run(heading: number, x: number, z: number, seconds: number) {
    if (this.mode === 'graze') { this.lx = this.x; this.lz = this.z; this.speed = 0; this.heading = heading; }
    this.mode = 'run'; this.until = this.time + seconds; this.calm = this.time + 2.6; this.bend = (this.draw() < 0.5 ? -1 : 1) * (0.05 + 0.13 * this.draw());
    // Those in front are in front from the first: each takes the place in the herd that it stands nearest to.
    const s = Math.sin(heading), c = Math.cos(heading), order = [...this.beasts].sort((a, b) => b.x * s + b.z * c - (a.x * s + a.z * c)), wide = 4 + this.beasts.length * 0.14;
    order.forEach((b, i) => { b.back = i / order.length; b.across = clamp(((b.x - this.x) * c - (b.z - this.z) * s) / wide, -1, 1); b.starts = this.time + Math.hypot(b.x - x, b.z - z) * 0.022 + b.dice * 0.25; });
  }

  /** Whether they can go that way for the next while. */
  private free(heading: number) {
    const s = Math.sin(heading), c = Math.cos(heading);
    let last = this.ground.height(this.lx, this.lz);
    for (const d of [9, 19, 31]) {
      const x = this.lx + s * d, z = this.lz + c * d;
      if (!this.ground.open(x, z)) return false;
      const y = this.ground.height(x, z);
      if (y !== null && last !== null && Math.abs(y - last) > 6.5) return false;
      last = y;
    }
    return true;
  }

  step(dt: number, who: readonly Who[]) {
    this.time += dt; this.turn++;
    const { beasts } = this, n = beasts.length, { speed, leap } = BREEDS[this.of.breed];
    let mx = 0, mz = 0;
    for (const b of beasts) { mx += b.x; mz += b.z; }
    this.x = mx / n; this.z = mz / n;
    // Who is nearest to any of them, and how near.
    let near = 1e9, by: Who | null = null;
    for (const w of who) if (Math.hypot(w.x - this.x, w.z - this.z) < near + 60) for (const b of beasts) { const d = Math.hypot(w.x - b.x, w.z - b.z); if (d < near) { near = d; by = w; } }
    const scares = by ? (by.speed > 3.2 ? RUNS_M : by.speed > 0.4 ? WALKS_M : STANDS_M) : 0;
    this.wary += clamp((by && near < Math.max(scares * 2, 14) ? 1 : 0) - this.wary, -dt * 0.35, dt * 2.2);
    if (by && this.mode === 'graze' && near < scares) this.run(Math.atan2(this.x - by.x, this.z - by.z) + (this.draw() - 0.5) * 0.7, by.x, by.z, 11 + this.draw() * 6);
    else if (by && this.mode === 'graze' && this.time > this.next) {
      const far = Math.hypot(by.x - this.x, by.z - this.z);
      if (far > 34 && far < 175) {
        // For the joy of it, and by whoever is there: past them, at twenty paces.
        const to = Math.atan2(by.x - this.x, by.z - this.z), side = this.draw() < 0.5 ? -1 : 1;
        this.aim = { x: by.x + Math.cos(to) * 19 * side, z: by.z - Math.sin(to) * 19 * side };
        this.run(Math.atan2(this.aim.x - this.x, this.aim.z - this.z), this.x, this.z, far / speed + 7 + this.draw() * 4);
        this.calm = this.time + far / speed + 1;
      }
      this.next = this.time + 42 + this.draw() * 40;
    }
    if (this.mode === 'run') this.lead(dt, speed);
    const s = Math.sin(this.heading), c = Math.cos(this.heading), runs = this.mode === 'run', long = 4 + n * 0.42, wide = 4 + n * 0.14;
    for (let i = 0; i < n; i++) {
      const b = beasts[i]!, off = runs && this.time > b.starts;
      let vx = 0, vz = 0;
      if (off) {
        const back = b.back * long, across = b.across * wide * (0.75 + 0.35 * Math.sin(this.time * 0.6 + b.dice * 40)), px = this.lx - s * back + c * across - b.x, pz = this.lz - c * back - s * across - b.z, d = Math.hypot(px, pz) || 1, pull = Math.min(5, d * 0.5) / d;
        vx = s * this.speed + px * pull; vz = c * this.speed + pz * pull;
      } else if (this.time > b.stays) {
        const dx = b.spotX - b.x, dz = b.spotZ - b.z, d = Math.hypot(dx, dz);
        if (d < 0.7 || this.time > b.stays + 9) {
          // It stays and feeds, and then sees a better tuft near its own, never far from the others.
          b.stays = this.time + 3 + this.draw() * 11;
          const a = this.draw() * TAU, r = 1.5 + this.draw() * 4.5, k = Math.hypot(b.x - this.x, b.z - this.z) > 4 + Math.sqrt(n) * 2.4 ? 0.35 : 0;
          b.spotX = b.x + Math.cos(a) * r + (this.x - b.x) * k; b.spotZ = b.z + Math.sin(a) * r + (this.z - b.z) * k;
          if (!this.ground.open(b.spotX, b.spotZ)) { b.spotX = this.x; b.spotZ = this.z; }
        } else if (this.wary < 0.5) { vx = (dx / d) * 0.95; vz = (dz / d) * 0.95; }
      }
      // Each keeps clear of the next, and at a run of whoever stands in the way.
      const room = off ? 2.7 : 1.7, push = off ? 5 : 1.1;
      for (let j = 0; j < n; j++) {
        if (j === i) continue;
        const o = beasts[j]!, dx = b.x - o.x, dz = b.z - o.z, d2 = dx * dx + dz * dz;
        if (d2 < room * room && d2 > 1e-6) { const d = Math.sqrt(d2), k = ((1 - d / room) * push) / d; vx += dx * k; vz += dz * k; }
      }
      if (off) {
        for (const w of who) { const dx = b.x - w.x, dz = b.z - w.z, d = Math.hypot(dx, dz) || 1; if (d < 8) { const k = ((1 - d / 8) * 15) / d; vx += dx * k; vz += dz * k; } }
        if (b.round) { vx += Math.cos(b.yaw) * b.round; vz -= Math.sin(b.yaw) * b.round; }
      }
      this.move(b, i, dt, vx, vz, off, leap, by);
    }
  }

  private lead(dt: number, speed: number) {
    let want = this.heading;
    if (this.aim) {
      const dx = this.aim.x - this.lx, dz = this.aim.z - this.lz;
      if (Math.hypot(dx, dz) < 14 || this.time > this.calm) this.aim = null; else want = Math.atan2(dx, dz);
    } else if (this.time > this.calm) {
      const hx = this.of.x - this.lx, hz = this.of.z - this.lz;
      want = Math.hypot(hx, hz) > 150 ? Math.atan2(hx, hz) : this.heading + this.bend;
    }
    if ((this.asked += dt) > 0.15) {
      this.asked = 0;
      const free = WAYS.find((w) => this.free(want + w));
      if (free === undefined) this.until = 0; else if (free) { want += free; this.bend = Math.sign(free) * Math.abs(this.bend); this.heading += clamp(way(this.heading, want), -0.3, 0.3); }
    }
    this.heading += clamp(way(this.heading, want), -dt * 0.9, dt * 0.9);
    const over = this.time > this.until;
    this.speed += clamp((over ? 0 : speed) - this.speed, -dt * 4.2, dt * 5.5);
    this.lx += Math.sin(this.heading) * this.speed * dt; this.lz += Math.cos(this.heading) * this.speed * dt;
    if (over && this.speed < 1.5) {
      this.mode = 'graze'; this.next = this.time + 42 + this.draw() * 40; this.aim = null;
      for (const b of this.beasts) { b.spotX = b.x + (this.draw() - 0.5) * 5; b.spotZ = b.z + (this.draw() - 0.5) * 5; b.stays = this.time + this.draw() * 5; b.round = 0; }
    }
  }

  private move(b: Beast, i: number, dt: number, vx: number, vz: number, off: boolean, leap: number, by: Who | null) {
    const want = Math.hypot(vx, vz), goes = want > 0.25, turns = goes ? clamp(way(b.yaw, Math.atan2(vx, vz)), -dt * (off ? 3.4 : 1.5), dt * (off ? 3.4 : 1.5)) : 0;
    b.yaw += turns;
    // It slows for a turn it cannot make at that pace.
    const to = goes ? want * (0.35 + 0.65 * smooth(1.6, 0.4, Math.abs(way(b.yaw, Math.atan2(vx, vz))))) : 0;
    b.v = Math.max(0, b.v + clamp(to - b.v, -dt * (off ? 7 : 5), dt * (off ? 8.5 : 1.6)));
    const s = Math.sin(b.yaw), c = Math.cos(b.yaw);
    b.x += s * b.v * dt; b.z += c * b.v * dt;
    const run = smooth(2.6, 7.5, b.v), air = b.leapt >= 0;
    b.gait = b.v < 0.5 ? -1 + 0.8 * b.v : run;
    b.phase = (b.phase + ((b.v * dt) / (b.size * (1.25 + (4.3 - 1.25) * run))) * (air ? 0.45 : 1)) % 1;
    b.bank += (clamp((-turns / Math.max(dt, 1e-3)) * b.v * 0.02, -0.28, 0.28) - b.bank) * Math.min(1, dt * 5);
    // Head down to feed, up to look, and round to whoever comes.
    const feeds = b.v < 1.1 && this.wary < 0.3 + b.dice * 0.4 && Math.sin(this.time * (0.13 + b.dice * 0.1) + b.dice * 60) > -0.45;
    b.graze += clamp((feeds ? 1 : 0) - b.graze, -dt * 2.6, dt * 1.1);
    const round = by && this.wary > 0.3 && !off ? clamp(way(b.yaw, Math.atan2(by.x - b.x, by.z - b.z)), -1.1, 1.1) : 0;
    b.look += clamp(round - b.look, -dt * 2.4, dt * 2.4);
    // The ground under it and a step ahead: a few of them ask each frame.
    if ((i + this.turn) % (off ? 3 : 9) === 0) {
      const top = this.ground.height(b.x, b.z), near = (g: number) => Math.abs(g - b.floor) < 1.6 + b.v * 0.2, bare = top !== null && near(top) ? top : this.ground.land(b.x, b.z), g1 = this.ground.height(b.x + s * 1.3, b.z + c * 1.3), g2 = off ? this.ground.height(b.x + s * 5, b.z + c * 5) : null;
      // Under a crown it goes on along the land; and what has lost the ground, over a bank or a wall, stands on it again half a second later.
      const g0 = near(bare) ? bare : ++b.lost > 4 ? Math.min(top ?? Infinity, bare) : null;
      if (g0 === null) b.slope = 0; else { b.lost = 0; b.floor = g0; if (g1 !== null && Math.abs(g1 - g0) < 1.6) b.slope += (clamp(Math.atan((g1 - g0) / 1.3), -0.6, 0.6) - b.slope) * 0.5; }
      // A tree or a rock ahead: round it, to the side it is on its way to.
      b.round = g2 !== null && g2 - b.floor > 2.6 ? (b.round || (b.dice < 0.5 ? -9 : 9)) : 0;
    } else b.floor += Math.tan(b.slope) * b.v * dt;
    if (air) { b.leapt += dt; if (b.leapt > LEAP_S) b.leapt = -1; } else if (run > 0.9 && this.draw() < dt * 0.16) { b.leapt = 0; b.high = leap * (0.45 + 0.55 * this.draw()); }
    const u = b.leapt / LEAP_S, y = b.floor + (b.leapt >= 0 ? b.high * 4 * u * (1 - u) : 0);
    b.y += (y - b.y) * Math.min(1, dt * 16);
  }
}
