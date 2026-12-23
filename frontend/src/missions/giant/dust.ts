// dust.ts — what the giant's fight throws up: sand, water, stone and crystal, as flecks that each know where they began, how
// they were thrown and when, so nothing is moved from frame to frame. Its feet, claws and rocks throw them as they go (`emit`),
// and each blow all at once (`burst`). fx.tsx draws them.
import { Matrix4, Vector3 } from 'three';
import { BEAT, beamAt, looseAt, rise, sweepAt, type Fight, type Flat } from './moves.ts';
import { BARNACLES, footOf, shellPoint } from './plan.ts';
import { CELL, type Cell } from './fxArt.ts';
import type { GiantRun, Puff } from './run.ts';
import type { Rgb, Xyz } from './quads.ts';

export const TINT = {
  sand: { r: 1.0, g: 0.91, b: 0.77 }, damp: { r: 0.80, g: 0.68, b: 0.52 }, stone: { r: 0.74, g: 0.68, b: 0.60 },
  water: { r: 0.72, g: 0.95, b: 0.98 }, foam: { r: 1.05, g: 1.08, b: 1.08 }, steam: { r: 1.0, g: 0.98, b: 0.95 },
  // What gives light of its own: it takes none.
  crystal: { r: 0.35, g: 1.5, b: 1.45 }, white: { r: 1.5, g: 1.9, b: 1.9 }, ember: { r: 2.4, g: 1.05, b: 0.30 },
} satisfies Record<string, Rgb>;
type Tint = keyof typeof TINT;

/** A fleck: a billboard, or one with a foot on the ground (`plume`), drawn out along its flight (`streak`), or a
 *  light at the ground that lights the ground too (`flash`). */
export interface Fleck {
  how: 'ball' | 'plume' | 'streak' | 'flash'; glows: boolean; cell: Cell; tint: Tint;
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  drag: number; fall: number; at: number; life: number; from: number; to: number; alpha: number; spin: number; turn: number; floor: number;
}
/** A lump of stone or a splinter of crystal: drawn as itself. */
export interface Lump { kind: 'stone' | 'splinter'; x: number; y: number; z: number; vx: number; vy: number; vz: number; at: number; life: number; size: number; seed: number; floor: number }
/** The mark a blow leaves in the sand. */
export interface Scuff { x: number; z: number; r: number; at: number; life: number; turn: number }

const FLECKS = 460, LUMPS = 48, SCUFFS = 14;
let seed = 1;
const rnd = (): number => { seed = Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x6d2b79f5 | 0; const t = Math.imul(seed ^ (seed >>> 13), 3266489917); return ((t ^ (t >>> 16)) >>> 0) / 4294967296; };
const between = (a: number, b: number): number => a + (b - a) * rnd();
const nothing = (): Fleck => ({ how: 'ball', glows: false, cell: CELL.cloud, tint: 'sand', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, drag: 0, fall: 0, at: -1e9, life: 0, from: 1, to: 1, alpha: 0, spin: 0, turn: 0, floor: -1e9 });

export function makeDust() {
  const flecks = Array.from({ length: FLECKS }, nothing);
  const lumps: Lump[] = Array.from({ length: LUMPS }, () => ({ kind: 'stone', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, at: -1e9, life: 0, size: 1, seed: 0, floor: 0 }));
  const scuffs: Scuff[] = Array.from({ length: SCUFFS }, () => ({ x: 0, z: 0, r: 1, at: -1e9, life: 0, turn: 0 }));
  let nextFleck = 0, nextLump = 0, nextScuff = 0, last = NaN, share = 1, now = 0, act = '', flown = 0;
  const due = new Map<string, number>();
  /** How many of what comes `rate` times a second are due after `dt`. */
  const count = (what: string, rate: number, dt: number): number => { const n = (due.get(what) ?? 0) + rate * share * dt, k = Math.floor(n); due.set(what, n - k); return Math.min(k, 40); };

  const BLANK = nothing();
  const add = (o: Partial<Fleck>): void => { const f = flecks[nextFleck]!; nextFleck = (nextFleck + 1) % FLECKS; Object.assign(f, BLANK, { at: now, spin: (rnd() - 0.5) * 0.9, turn: (rnd() - 0.5) * 0.7 }, o); };
  const cloud = (x: number, y: number, z: number, vx: number, vy: number, vz: number, from: number, to: number, life: number, alpha: number, tint: Tint = 'sand'): void =>
    add({ cell: rnd() < 0.5 ? CELL.cloud : CELL.cloud2, tint, x, y, z, vx, vy, vz, drag: 2.4, fall: tint === 'steam' ? -1.2 : 0.7, from, to, life, alpha, floor: y - 0.3 });
  /** A plume from the ground, `h` high, leaning by (lx, lz). */
  const plume = (x: number, y: number, z: number, lx: number, lz: number, h: number, wide: number, life: number, alpha = 0.95, tint: Tint = 'sand', cell: Cell = CELL.plume): void =>
    add({ how: 'plume', cell, tint, x, y, z, vx: lx, vy: h, vz: lz, from: wide, to: wide * 1.5, life, alpha });
  const grains = (x: number, y: number, z: number, vx: number, vy: number, vz: number, from: number, to: number, life: number, tint: Tint = 'damp'): void =>
    add({ cell: CELL.grains, tint, x, y, z, vx, vy, vz, drag: 0.4, fall: 15, from, to, life, alpha: 1 });
  const lump = (kind: Lump['kind'], x: number, y: number, z: number, out: number, up: number, size: number, life: number, floor: number): void => {
    const l = lumps[nextLump]!, a = rnd() * 6.283, v = out * between(0.35, 1);
    nextLump = (nextLump + 1) % LUMPS;
    Object.assign(l, { kind, x, y, z, vx: Math.cos(a) * v, vy: up * between(0.5, 1), vz: Math.sin(a) * v, at: now, life: life * between(0.7, 1.1), size: size * between(0.5, 1), seed: rnd() * 99, floor });
  };
  const scuff = (x: number, z: number, r: number, life: number): void => { Object.assign(scuffs[nextScuff]!, { x, z, r, at: now, life, turn: rnd() * 6.283 }); nextScuff = (nextScuff + 1) % SCUFFS; };
  const round = (n: number, each: (cos: number, sin: number, k: number) => void): void => { const m = Math.max(3, Math.round(n * share)), a0 = rnd() * 6.283; for (let i = 0; i < m; i++) { const a = a0 + ((i + rnd() * 0.8) / m) * 6.283; each(Math.cos(a), Math.sin(a), i / m); } };

  function burst(p: Puff, ground: number): void {
    const { x, y, z, r } = p;
    now = p.at;
    switch (p.kind) {
      case 'slam': case 'rock': {
        const big = p.kind === 'slam', k = big ? 1 : 0.62;
        scuff(x, z, r * (big ? 1.15 : 1.05), big ? 9 : 6);
        round(big ? 17 : 10, (c, s) => { const d = r * between(0.2, 0.62); plume(x + c * d, y - 0.3, z + s * d, c * between(1.6, 4.2) * k, s * between(1.6, 4.2) * k, between(3.6, 7.2) * k, between(1.5, 2.6) * k, between(0.8, 1.25)); });
        round(big ? 22 : 11, (c, s) => { const v = between(5, 13) * k; cloud(x + c * r * 0.4, y + between(0.4, 1.5) * k, z + s * r * 0.4, c * v, between(1.5, 6.5) * k, s * v, 1.3 * k, between(2.8, 4.6) * k, between(1.3, 2.5), 0.8); });
        round(big ? 14 : 8, (c, s) => { const v = between(12, 20) * k; cloud(x + c * r * 0.7, y + 0.5, z + s * r * 0.7, c * v, 0.6, s * v, 1.0 * k, between(2.2, 3.4) * k, between(0.9, 1.6), 0.7); });
        round(big ? 11 : 6, (c, s) => { const v = between(2, 7) * k; grains(x + c * r * 0.3, y + 0.6, z + s * r * 0.3, c * v, between(8, 14) * k, s * v, 1.3 * k, 2.8 * k, between(1.0, 1.5)); });
        for (let i = 0; i < (big ? 9 : 11); i++) lump('stone', x, y + 0.6, z, big ? 9 : 8, big ? 11 : 10, big ? 0.34 : 0.5, 1.7, ground);
        break;
      }
      case 'wave':
        round(6, (c, s) => { cloud(x + c * r * 0.5, y + 1, z + s * r * 0.5, c * 8, between(2, 8), s * 8, 2.0, between(4.2, 6.8), between(1.3, 2.5), 0.8); });
        round(5, (c, s) => { plume(x + c * r * 0.4, y - 0.3, z + s * r * 0.4, c * 2.4, s * 2.4, between(4.5, 9), between(2, 3.4), between(0.8, 1.25)); });
        grains(x, y + 1, z, 0, between(8, 12), 0, 1.6, 3.2, 1.2);
        break;
      case 'dust': {
        const k = r / 5;
        round(4, (c, s) => { cloud(x + c * r * 0.3, y + 0.4 * k, z + s * r * 0.3, c * 5 * k, between(0.8, 2.6) * k, s * 5 * k, 0.8 * k, between(2.2, 3.4) * k, between(1.1, 1.9), 0.7); });
        round(3, (c, s) => { plume(x + c * r * 0.2, y - 0.3, z + s * r * 0.2, c * 1.2 * k, s * 1.2 * k, between(1.8, 3.6) * k, between(0.9, 1.5) * k, between(0.5, 0.85)); });
        break;
      }
      case 'splash':
        round(4, (c, s) => { plume(x, y - 0.2, z, c * r * 0.6, s * r * 0.6, r * between(1.2, 2.4), r * between(0.4, 0.7), between(0.4, 0.65), 1, 'water', CELL.water); });
        round(5, (c, s) => { add({ cell: CELL.drops, tint: 'foam', x, y: y + 0.3, z, vx: c * between(1, 4) * r, vy: between(3, 6.5), vz: s * between(1, 4) * r, fall: 14, from: 0.25 * r, to: 0.6 * r, life: between(0.5, 0.8), alpha: 0.95 }); });
        cloud(x, y + 0.4, z, 0, 0.8, 0, 0.4 * r, 1.0 * r, 0.6, 0.4, 'foam');
        break;
      case 'shards':
        for (let i = 0; i < 9; i++) lump('splinter', x, y, z, 5 * r, 6.5, 0.24 * r, 0.95, -1e9);
        round(7, (c, s) => { add({ how: 'streak', glows: true, cell: CELL.glow, tint: 'white', x, y, z, vx: c * between(3, 9), vy: between(1, 7), vz: s * between(3, 9), fall: 12, from: 0.07, to: 0.02, life: between(0.25, 0.5), alpha: 1 }); });
        add({ glows: true, cell: CELL.star, tint: 'crystal', x, y, z, from: 1.4 * r, to: 0.6 * r, life: 0.2, alpha: 1, spin: rnd() * 1.5 });
        cloud(x, y, z, 0, 0.8, 0, 0.3, 0.9 * r, 0.5, 0.5, 'water');
        break;
      case 'chips':
        for (let i = 0; i < 7 + 2 * r; i++) lump('stone', x, y + 0.2, z, 3 + r * 1.1, 5 + r * 0.7, 0.10 + 0.045 * r, 1.0, -1e9);
        round(3 + r, (c, s) => { cloud(x + c * r * 0.2, y + 0.2, z + s * r * 0.2, c * 1.8 * r, between(0.6, 1.8) * r * 0.6, s * 1.8 * r, 0.25 * r, 0.75 * r, between(0.6, 1.2), 0.7, 'stone'); });
        break;
      case 'burst':
        scuff(x, z, r, 5);
        add({ how: 'flash', glows: true, cell: CELL.star, tint: 'white', x, y: y + 0.8, z, from: r * 1.9, to: r * 0.8, life: 0.28, alpha: 1, spin: 0.3 });
        add({ how: 'flash', glows: true, cell: CELL.glow, tint: 'crystal', x, y: y + 0.6, z, from: r * 1.4, to: r * 2.2, life: 0.4, alpha: 0.9 });
        for (let i = 0; i < 6; i++) lump('splinter', x, y + 0.4, z, 9, 9, 0.38, 1.2, ground);
        round(9, (c, s) => { add({ how: 'streak', glows: true, cell: CELL.glow, tint: 'crystal', x, y: y + 0.3, z, vx: c * between(5, 13), vy: between(4, 13), vz: s * between(5, 13), fall: 16, from: 0.13, to: 0.04, life: between(0.4, 0.8), alpha: 1 }); });
        round(8, (c, s) => { plume(x + c * r * 0.3, y - 0.3, z + s * r * 0.3, c * 1.5, s * 1.5, between(2.4, 4.4), between(0.9, 1.5), between(0.5, 0.9)); });
        round(7, (c, s) => { cloud(x + c * r * 0.4, y + 0.6, z + s * r * 0.4, c * 6, between(1, 3), s * 6, 0.8, between(1.8, 2.8), between(0.9, 1.6), 0.65); });
        break;
    }
  }

  const spot = { x: 0, y: 0, z: 0 };
  /** What it throws up between its blows, from `t - dt` to `t`. `eye` is the camera, for what only those near it would see. */
  function emit(run: GiantRun, f: Fight, s: number, dt: number, eye: Xyz): void {
    const site = run.site();
    if (!site) return;
    const pose = run.pose, gx = site.x + pose.x, gz = site.z + pose.z, floor = site.floor, B = BEAT;
    /** A place on its rim, and which way is out from it. */
    const rim = (r: number, y: number): { x: number; y: number; z: number; ox: number; oz: number } => { const a = rnd() * 6.283, w = run.bodyWorld(shellPoint(r, y, a)); const d = Math.hypot(w.x - gx, w.z - gz) || 1; return { ...w, ox: (w.x - gx) / d, oz: (w.z - gz) / d }; };
    /** Sand that runs off its edges, and what it raises where it falls. */
    const pour = (rate: number): void => {
      for (let i = count('pour', rate, dt); i > 0; i--) { const p = rim(27.1, -0.5), h = Math.max(0.3, p.y - floor), life = Math.sqrt((2 * h) / 9) + 0.25; add({ how: 'streak', cell: CELL.spray, tint: 'sand', x: p.x, y: p.y, z: p.z, vx: p.ox * 0.8, vy: -0.8, vz: p.oz * 0.8, fall: 9, from: 0.9, to: 1.5, life, alpha: 0.95, floor }); }
      for (let i = count('foot', rate * 0.55, dt); i > 0; i--) { const p = rim(between(26, 30), -1); cloud(p.x, floor + 0.7, p.z, p.ox * between(3, 7), between(0.6, 2), p.oz * between(3, 8), 1.8, between(3.8, 6.2), between(1.3, 2.4), 0.72); }
    };
    switch (f.act) {
      case 'rise': {
        if (s > B.rise.shake && s < 2.0) {
          for (let i = count('spurt', 46, dt); i > 0; i--) { const p = rim(between(27.2, 30.5), 0); plume(p.x, floor - 0.2, p.z, p.ox * 0.9, p.oz * 0.9, between(2, 7) * (0.5 + s / 2.6), between(1.2, 2.6), between(0.5, 0.95)); }
          for (let i = count('shake', 24, dt); i > 0; i--) { const p = rim(between(27.5, 30), 0); cloud(p.x, floor + 0.5, p.z, p.ox * 3, between(0.5, 2), p.oz * 3, 1.4, between(3, 5.6), between(1.1, 2.1), 0.7); }
        }
        // Its legs and claws come up through the beach.
        if (s > 1.4 && s < 3.4) for (let i = count('limbs', 70, dt); i > 0; i--) {
          const foot = run.rig.feet[Math.floor(rnd() * 8)], a = 0.55 * (rnd() < 0.5 ? 1 : -1);
          const x = foot ? site.x + foot.x : gx + Math.sin(a) * between(27, 38), z = foot ? site.z + foot.z : gz + Math.cos(a) * between(27, 38), c = rnd() * 6.283, d = between(0, 3.5);
          if (rnd() < 0.45) plume(x + Math.cos(c) * d, floor - 0.2, z + Math.sin(c) * d, Math.cos(c) * 1.4, Math.sin(c) * 1.8, between(4, 9.5), between(1.8, 3.4), between(0.7, 1.2));
          else cloud(x + Math.cos(c) * d, floor + 0.8, z + Math.sin(c) * d, Math.cos(c) * 5, between(1, 4), Math.sin(c) * 5, 2.0, between(4, 6.6), between(1.3, 2.5), 0.8);
        }
        if (s > B.rise.up && s < B.rise.stood + 1.6) pour(120 * (1 - rise(s, B.rise.stood, B.rise.stood + 1.6)));
        break;
      }
      case 'stomp': if (s < B.stomp.hit) pour(36); break;
      // Its belly comes down all at once, and the sand goes out from under it.
      case 'topple': if (s > B.topple.down - 0.04 && s < B.topple.down + 0.42) for (let i = count('drop', 260, dt); i > 0; i--) {
        const p = rim(between(27, 31), -1);
        if (rnd() < 0.3) plume(p.x, floor - 0.2, p.z, p.ox * 2.4, p.oz * 2.4, between(3, 7.5), between(1.6, 3), between(0.7, 1.2)); else cloud(p.x, floor + 0.9, p.z, p.ox * between(6, 14), between(1, 5), p.oz * between(6, 14), 1.8, between(4, 6.4), between(1.3, 2.4), 0.78);
      } break;
      case 'reel': {
        if (s < B.reel.throw + 0.4) pour(30);
        const c = run.bodyWorld({ x: 0, y: 17.5, z: 0 });
        for (let i = count('gleam', 34, dt); i > 0 && s < 1.6; i--) { const a = rnd() * 6.283, v = between(3, 11); add({ how: 'streak', glows: true, cell: CELL.glow, tint: rnd() < 0.4 ? 'white' : 'crystal', x: c.x, y: c.y, z: c.z, vx: Math.cos(a) * v, vy: between(6, 15), vz: Math.sin(a) * v, fall: 13, from: 0.2, to: 0.05, life: between(0.7, 1.4), alpha: 1 }); }
        for (let i = count('splinter', 16, dt); i > 0 && s < 0.9; i--) lump('splinter', c.x, c.y, c.z, 10, 14, 0.7, 1.9, -1e9);
        break;
      }
      case 'buck': case 'swat': {
        // Pebbles and dust jump on its ledges as it shudders.
        if (f.act === 'buck' && s < B.buck.throw + 0.1) for (let i = count('ledge', 34, dt); i > 0; i--) { const r = between(8, 21), p = rim(r, 0), y = run.bodyWorld(shellPoint(r, r > 13.6 ? 8.4 : 14.2, 0)).y; if (rnd() < 0.4) lump('stone', p.x, y, p.z, 1.6, 4.5, 0.12, 0.7, y); else cloud(p.x, y + 0.2, p.z, p.ox * 1.5, between(0.6, 1.6), p.oz * 1.5, 0.4, between(0.9, 1.7), between(0.6, 1.1), 0.5, 'stone'); }
        break;
      }
      case 'settle': if (s > B.settle.down && s < B.settle.flat + 0.2) for (let i = count('press', 46 * Math.min(1, Math.max(0, 1.3 - pose.y / 8)), dt); i > 0; i--) { const p = rim(between(26, 30), -1); cloud(p.x, floor + 0.6, p.z, p.ox * between(5, 9), between(0.6, 2.2), p.oz * between(5, 9), 1.2, between(2.8, 4.4), between(1.2, 2.1), 0.7); } break;
      case 'sweep': {
        if (sweepAt(f, s) === null) break;
        for (const i of [0, 1] as const) {
          const dir = i ? 1 : -1;
          for (let n = count(`claw${i}`, 120, dt); n > 0; n--) {
            const w = clawAt(run, i, between(0, 12.5), spot), ox = w.x - gx, oz = w.z - gz, d = Math.hypot(ox, oz) || 1, tx = (-oz / d) * -dir, tz = (ox / d) * -dir; // the way the claw goes
            if (rnd() < 0.36) plume(w.x + tx * 2, floor - 0.2, w.z + tz * 2, tx * between(1, 3), tz * between(1, 3), between(1.8, 4.6), between(1, 1.9), between(0.45, 0.8));
            else if (rnd() < 0.2) grains(w.x, floor + 0.8, w.z, tx * 8, between(5, 10), tz * 8, 0.9, 2, 0.9);
            else cloud(w.x, floor + between(0.4, 1.6), w.z, tx * between(3, 10), between(1, 3.4), tz * between(3, 10), 1.6, between(3.2, 5.4), between(0.9, 1.9), 0.78);
          }
        }
        break;
      }
      case 'slam': {
        const pull = looseAt(f);
        if (f.aim && s > pull - 1.1 && s < pull + 0.45) for (let i = count('pull', s > pull ? 80 : 26, dt); i > 0; i--) {
          const a = rnd() * 6.283, d = between(0.5, 3), x = site.x + f.aim.x + Math.cos(a) * d, z = site.z + f.aim.z + Math.sin(a) * d;
          if (rnd() < 0.5) plume(x, floor - 0.2, z, Math.cos(a), Math.sin(a), between(1.2, s > pull ? 5.5 : 2.6), between(0.7, 1.6), between(0.45, 0.85)); else cloud(x, floor + 0.5, z, Math.cos(a) * 3, between(1, 3), Math.sin(a) * 3, 0.7, between(1.6, 3), between(0.8, 1.5), 0.6);
        }
        break;
      }
      case 'volley': {
        f.spots.forEach((_, i) => {
          const k = (s - B.volley.first - i * B.volley.every) / B.volley.fly;
          if (k < 0 || k > 1) return;
          if (i >= flown) { // out of its jaws with a cough of sand
            flown = i + 1;
            const m = run.bodyWorld({ x: 0, y: -1.5, z: 28 });
            for (let n = 0; n < 5; n++) cloud(m.x, m.y, m.z, Math.sin(pose.yaw) * between(4, 12) + between(-3, 3), between(1, 5), Math.cos(pose.yaw) * between(4, 12) + between(-3, 3), 0.9, between(2, 3.2), between(0.7, 1.3), 0.7);
          }
          for (let n = count(`rock${i}`, 52, dt); n > 0; n--) {
            const p = rockAt(run, f, i, k - rnd() * (dt / B.volley.fly), spot);
            if (rnd() < 0.3) grains(p.x, p.y, p.z, between(-1, 1), between(-1, 1), between(-1, 1), 0.7, 1.2, 0.7, 'sand'); else cloud(p.x + between(-0.8, 0.8), p.y + between(-0.7, 0.7), p.z + between(-0.8, 0.8), between(-1, 1), between(-0.8, 0.8), between(-1, 1), between(0.4, 0.9), between(1.2, 2.6), between(0.6, 1.2), 0.55);
          }
        });
        break;
      }
      case 'beam': case 'storm': {
        const t = run.target(), c = run.bodyWorld({ x: t.x, y: t.y + 3.4, z: t.z }), warn = f.act === 'beam' ? B.beam.warn : B.storm.first;
        // Light runs in to the crystal as it gathers.
        if (s < warn - 0.2) for (let i = count('gather', 60, dt); i > 0; i--) { const a = rnd() * 6.283, e = between(-0.4, 1.2), d = between(4, 9), life = between(0.35, 0.6), x = Math.cos(a) * Math.cos(e) * d, y = Math.sin(e) * d, z = Math.sin(a) * Math.cos(e) * d; add({ how: 'streak', glows: true, cell: CELL.glow, tint: rnd() < 0.5 ? 'white' : 'crystal', x: c.x + x, y: c.y + y, z: c.z + z, vx: -x / life, vy: -y / life, vz: -z / life, from: 0.05, to: 0.16, life, alpha: 1 }); }
        const on = beamAt(f, s);
        if (on) {
          const x = site.x + on.x, z = site.z + on.z;
          for (let i = count('spark', 90, dt); i > 0; i--) { const a = rnd() * 6.283, v = between(3, 13); add({ how: 'streak', glows: true, cell: CELL.glow, tint: rnd() < 0.55 ? 'ember' : 'white', x, y: floor + 0.3, z, vx: Math.cos(a) * v, vy: between(5, 15), vz: Math.sin(a) * v, fall: 18, from: 0.13, to: 0.03, life: between(0.35, 0.8), alpha: 1, floor }); }
          for (let i = count('steam', 40, dt); i > 0; i--) { const a = rnd() * 6.283; cloud(x + Math.cos(a), floor + 0.8, z + Math.sin(a), Math.cos(a) * 4, between(3, 7), Math.sin(a) * 4, 0.8, between(2, 3.6), between(0.9, 1.9), 0.55, 'steam'); }
          for (let i = count('spew', 26, dt); i > 0; i--) { const a = rnd() * 6.283; plume(x + Math.cos(a) * 0.8, floor - 0.2, z + Math.sin(a) * 0.8, Math.cos(a) * 1.8, Math.sin(a) * 1.8, between(2, 5), between(0.8, 1.5), between(0.35, 0.65)); }
        }
        break;
      }
    }
    // A broken barnacle blows water: what falls back from the top of its spout.
    BARNACLES.forEach((b, i) => {
      if (f.buds[i]) return;
      const foot = footOf(b), w = run.bodyWorld({ x: foot.x, y: foot.y + 4.6, z: foot.z });
      if (Math.hypot(w.x - eye.x, w.z - eye.z) > 110) return;
      for (let n = count(`spout${i}`, 17, dt); n > 0; n--) { const a = rnd() * 6.283, v = between(0.8, 2.8); add({ cell: rnd() < 0.7 ? CELL.drops : CELL.wisp, tint: 'foam', x: w.x, y: w.y - between(0, 1), z: w.z, vx: Math.cos(a) * v, vy: between(0.5, 3), vz: Math.sin(a) * v, fall: 9.5, from: 0.35, to: 0.8, life: between(0.6, 1.05), alpha: 0.85 }); }
    });
    for (const p of run.spits) {
      const k = Math.min(1, (run.clock() - p.at) / p.ms), arc = 4 * k * (1 - k) * 1.3, w = run.bodyWorld({ x: p.from.x + (p.to.x - p.from.x) * k, y: p.from.y + (p.to.y - p.from.y) * k + arc, z: p.from.z + (p.to.z - p.from.z) * k });
      for (let n = count('drip', 34, dt); n > 0; n--) add({ cell: CELL.drops, tint: 'foam', x: w.x, y: w.y, z: w.z, vx: between(-0.8, 0.8), vy: between(-0.5, 0.8), vz: between(-0.8, 0.8), fall: 9, from: 0.2, to: 0.42, life: between(0.3, 0.6), alpha: 0.9 });
    }
  }

  return {
    flecks: flecks as readonly Fleck[], lumps: lumps as readonly Lump[], scuffs: scuffs as readonly Scuff[],
    /** Throw up what the fight has raised since the last call; `tier` is the machine's. */
    tick(run: GiantRun, t: number, eye: Xyz, tier: string): void {
      const site = run.site(), dt = Math.min(0.25, Math.max(0, (t - last) / 1000)) || 0, f = run.fight();
      last = t; share = tier === 'low' ? 0.5 : tier === 'high' ? 1 : 0.8;
      if (!site) return;
      for (const p of run.puffs) if (t - p.at < 900) burst(p, site.floor);
      run.puffs.length = 0;
      now = t;
      const key = f ? `${f.act}${f.n}` : '';
      if (key !== act) { act = key; flown = 0; due.clear(); }
      if (f && dt > 0) emit(run, f, run.into(), dt, eye);
    },
  };
}
export type Dust = ReturnType<typeof makeDust>;

const _m = new Matrix4(), _v = new Vector3();
/** The point `up` metres along claw `i` from its wrist, in the world. */
export function clawAt(run: GiantRun, i: 0 | 1, up: number, out: Xyz): Xyz {
  const site = run.site()!;
  _v.set(0, up, 0).applyMatrix4(_m.copy(run.rig.body).multiply(run.rig.limbs[`arm${i}_claw`]));
  out.x = _v.x + site.x; out.y = _v.y + site.floor; out.z = _v.z + site.z;
  return out;
}
/** Where rock `i` of a volley is, `k` of the way from its jaws to its mark. */
export function rockAt(run: GiantRun, f: Fight, i: number, k: number, out: Xyz): Xyz {
  const site = run.site()!, p = f.spots[i] as Flat, from = run.bodyWorld({ x: 0, y: -1.5, z: 27 });
  out.x = from.x + (site.x + p.x - from.x) * k; out.z = from.z + (site.z + p.z - from.z) * k;
  out.y = from.y + (site.floor + 0.8 - from.y) * k + 15 * 4 * k * (1 - k);
  return out;
}