// fx.tsx — what the giant's fight throws about, drawn from the run each frame: the marks that warn of a blow, the wave its
// stamp sends over the sand, the rocks it spits, the crystal's beam and bolts, the barnacles' water, and the sand, spray and
// splinters of it all (dust.ts). Everything flat is one of three heaps of quads on one sheet of pictures: what lies on the
// sand, what takes light, and what gives it. So a whole blow is a handful of draws, and no material is ever made mid-fight.
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { worldNow } from '../../game/worldClock.ts';
import { useGameStore } from '../../store/useGameStore';
import { PooledLight } from '../../render/lightPool.jsx';
import { mirroredSky, surface } from '../../render/surface.ts';
import { skyFrameRef } from '../../render/mood.js';
import { rockShape } from '../pieces.tsx';
import { BEAT, REACH, beamAt, boltAt, rise, waveAt, type Fight } from './moves.ts';
import { BARNACLES, footOf, shellPoint } from './plan.ts';
import { CELL, fightSheet } from './fxArt.ts';
import { Quads, type Rgb, type Xyz } from './quads.ts';
import { TINT, makeDust, rockAt, type Dust } from './dust.ts';
import type { GiantRun } from './run.ts';

interface RunProps { run: GiantRun }
type Lit = { intensity: number; color?: unknown } | null;
const TAU = Math.PI * 2, MARKS = 14, RIM = 22, SPRAYS = 120, SHEETS = 72;

/** The fight's dust, one for the page: the camera frames of a test drive it by hand. */
export const dust: Dust = makeDust();

const rgb = (r = 0, g = 0, b = 0): Rgb => ({ r, g, b });
const xyz = (): Xyz => ({ x: 0, y: 0, z: 0 });
const frac = (x: number): number => x - Math.floor(x);
const wave01 = (n: number): number => frac(Math.sin(n * 127.1) * 43758.5);
/** The `n`th tongue of a fence of fire: how tall it stands, 0 to 1, and where on the painted flames it begins. It sways and never jumps: a ring
 *  of them round the player that changed fourteen times a second would flicker across the whole view (game/flashes.ts). */
const tongueUp = (n: number, t: number) => 0.5 + 0.5 * Math.sin(t * (0.006 + 0.006 * wave01(n)) + n * 2.4);
const tongueAt = (n: number, t: number) => (1 + Math.sin(t * 0.0006 + n * 1.7)) / 3;

/** The marks and scars on the sand. Hot colours are past white, so they burn through full sun and bloom at night. */
function drawGround(q: Quads, run: GiantRun, f: Fight | null, s: number, t: number, day: number): void {
  const site = run.site()!, y = site.floor + 0.07, { hot, dark, pale } = C;
  const sun = 0.35 + 0.65 * day;
  for (const p of dust.scuffs) {
    const k = (t - p.at) / 1000 / p.life;
    if (k < 0 || k >= 1) continue;
    pale.r = 0.80 * sun; pale.g = 0.68 * sun; pale.b = 0.52 * sun;
    q.flat(CELL.crater, p.x, y, p.z, p.r * (0.72 + 0.28 * Math.min(1, k * p.life * 9)), p.turn, pale, 0.92 * (1 - k ** 3));
  }
  if (!f) return;
  const blaze = 0.55 + 0.75 * day;
  let n = 0;
  for (const m of run.marks()) {
    const left = m.at - s, k = 1 - left / m.lead;
    if (left < -0.05 || k < 0 || n++ >= MARKS) continue;
    const x = site.x + m.x, z = site.z + m.z, grow = 1 - (1 - Math.min(1, k * 5)) ** 3, beat = (0.85 + 0.15 * Math.sin(t * (0.012 + 0.02 * k))) * blaze, r = m.r * grow, bolt = m.kind === 'bolt';
    // The sand scorches under what is coming; cracks run out through it from the middle, and reach the rim as the blow lands.
    dark.r = 0.105 * sun; dark.g = 0.035 * sun; dark.b = 0.028 * sun;
    q.flat(CELL.shade, x, y + 0.01, z, r * 1.02, m.x, dark, 0.60 + 0.25 * k);
    hot.r = (bolt ? 0.35 : 2.5) * beat; hot.g = (bolt ? 1.9 : 0.72 - 0.30 * k) * beat; hot.b = (bolt ? 2.0 : 0.09) * beat;
    q.flat(CELL.crackle, x, y + 0.025, z, r * (0.20 + 0.80 * k), m.z, hot, Math.min(1, k * 6));
    hot.r = (bolt ? 1.15 : 2.7) * beat; hot.g = (bolt ? 0.10 : 0.60 - 0.34 * k) * beat; hot.b = (bolt ? 2.3 : 0.05) * beat;
    q.flat(CELL.rim, x, y + 0.04, z, r * 1.08, m.z, hot, 1);
    // Seen from a man's height a ring on the ground is a line: tongues of fire stand along it.
    const high = (0.5 + 0.8 * k) * (m.r / 4.4), top = C.pale;
    top.r = hot.r * 0.85; top.g = hot.g * 0.30; top.b = hot.b * (bolt ? 1 : 0.4); hot.g *= bolt ? 4 : 1.35;
    for (let i = 0; i < RIM; i++) {
      const a = (i / RIM) * TAU, b = ((i + 1) / RIM) * TAU, u = tongueAt(i, t), d = r * 0.96;
      q.fence(CELL.veil, x + Math.sin(a) * d, z + Math.cos(a) * d, x + Math.sin(b) * d, z + Math.cos(b) * d, y, high * (0.75 + 0.45 * tongueUp(i, t)), hot, top, 0.95, u, u + 0.3333);
    }
  }
  const [p, e] = f.act === 'beam' ? f.spots : [];
  if (!p || !e) return;
  // The beam's line: a hot thread drawn over the sand first, and a seam of glass behind it as it goes.
  const ax = site.x + p.x, az = site.z + p.z, bx = site.x + e.x, bz = site.z + e.z, long = Math.hypot(bx - ax, bz - az), W = BEAT.beam;
  const run1 = Math.min(1, s / (W.warn * 0.55)), gone = Math.min(1, Math.max(0, (s - W.warn) / W.run)), cool = Math.max(0, (s - W.warn - W.run) / (f.len - W.warn - W.run));
  const tile = REACH.beam * 4, parts = Math.ceil(long / tile);
  for (let i = 0; i < parts; i++) {
    const k0 = (i * tile) / long, k1 = Math.min(1, ((i + 1) * tile) / long), at = (k: number, o: Xyz) => { o.x = ax + (bx - ax) * k; o.z = az + (bz - az) * k; return o; };
    if (k0 < run1 && gone < k1) { // to come
      const a = at(Math.max(k0, gone), P.a), b = at(Math.min(k1, run1), P.b), v = (k: number) => ((k - k0) / (tile / long));
      dark.r = 0.17 * sun; dark.g = 0.05 * sun; dark.b = 0.06 * sun;
      q.lane(CELL.ray, a.x, a.z, b.x, b.z, y + 0.01, REACH.beam * 1.05, dark, 0.52, v(Math.max(k0, gone)), v(Math.min(k1, run1)));
      const beat = (0.8 + 0.2 * Math.sin(t * 0.012 - i)) * blaze;
      hot.r = 2.5 * beat; hot.g = 0.42 * beat; hot.b = 0.10 * beat;
      q.lane(CELL.scar, a.x, a.z, b.x, b.z, y + 0.03, REACH.beam * (0.52 + 0.1 * Math.sin(t * 0.012)), hot, 0.95, v(Math.max(k0, gone)), v(Math.min(k1, run1)));
    }
    for (let j = 0; j < 3; j++) { // and tongues of it, to be seen from a man's height
      const f0 = k0 + ((k1 - k0) * j) / 3, f1 = k0 + ((k1 - k0) * (j + 1)) / 3;
      if (f0 < gone || f1 > run1) continue;
      const a = at(f0, P.a), b = at(f1, P.b), n = i * 3 + j, u = tongueAt(n, t);
      C.fire.r = 2.7 * blaze; C.fire.g = 0.75 * blaze; C.fire.b = 0.06 * blaze; C.pale.r = 2.3 * blaze; C.pale.g = 0.14 * blaze; C.pale.b = 0.03 * blaze;
      q.fence(CELL.veil, a.x, a.z, b.x, b.z, y, (0.6 + 0.7 * tongueUp(n, t)) * Math.min(1, s / W.warn + 0.2), C.fire, C.pale, 0.95, u, u + 0.3333);
    }
    if (k0 < gone) {
      const a = at(k0, P.a), b = at(Math.min(k1, gone), P.b), age = Math.max(0, gone - (k0 + k1) / 2) * W.run + cool * 1.2, heat = Math.exp(-age * 1.5);
      hot.r = (0.30 + 3.4 * heat) * (0.4 + 0.6 * blaze); hot.g = (0.24 + 1.2 * heat * heat) * (0.4 + 0.6 * blaze); hot.b = (0.26 + 0.35 * heat ** 3) * (0.4 + 0.6 * blaze);
      q.lane(CELL.scar, a.x, a.z, b.x, b.z, y + 0.02, REACH.beam * 0.95, hot, 0.95 * (1 - cool ** 2), 0, (Math.min(k1, gone) - k0) / (tile / long));
    }
  }
}

/** Every fleck in the air, the beam's own light, and the water that stands on broken barnacles. */
function drawAir(takes: Quads, gives: Quads, run: GiantRun, f: Fight | null, s: number, t: number): void {
  const site = run.site()!, { a, b } = P;
  for (const p of dust.flecks) {
    const age = (t - p.at) / 1000, k = age / p.life;
    if (!(k >= 0 && k < 1)) continue;
    const q = p.glows ? gives : takes, c = TINT[p.tint];
    if (p.how === 'plume') {
      // It leaps, hangs and falls back thin.
      const h = p.vy * (1 - (1 - Math.min(1, k * 2.4)) ** 2.4) * (1 - 0.35 * Math.max(0, k - 0.42)), l = 0.35 + 0.65 * Math.min(1, k * 2);
      a.x = p.x; a.y = p.y; a.z = p.z; b.x = p.x + p.vx * l; b.y = p.y + h; b.z = p.z + p.vz * l;
      const w = p.from + (p.to - p.from) * k, fade = Math.min(1, k * 14) * (1 - Math.max(0, (k - 0.35) / 0.65)) ** 1.2 * p.alpha;
      q.strip(p.cell, a, b, w, w * 1.15, c, fade, fade, !p.glows);
      continue;
    }
    // Where it is, all at once from how it was thrown: drag eats its pace and it falls.
    const g = p.drag, ease = g ? (1 - Math.exp(-g * age)) / g : age, x = p.x + p.vx * ease, z = p.z + p.vz * ease;
    let y = g ? p.y + p.vy * ease - (p.fall / g) * (age - ease) : p.y + p.vy * age - 0.5 * p.fall * age * age;
    const size = p.from + (p.to - p.from) * (1 - (1 - k) ** 2);
    if (y < p.floor + size * 0.4 && p.floor > -1e8) y = p.floor + size * 0.4;
    if (p.how === 'streak') {
      const v = Math.max(0.35, Math.hypot(p.vx, p.vy - p.fall * age, p.vz) * (p.glows ? 0.055 : 0.16)), vy = p.vy - p.fall * age, m = Math.hypot(p.vx, vy, p.vz) || 1;
      a.x = x; a.y = y; a.z = z; b.x = x - (p.vx / m) * v; b.y = y - (vy / m) * v; b.z = z - (p.vz / m) * v;
      const fade = p.alpha * Math.min(1, k * 10) * (1 - k ** 3);
      q.strip(p.cell, a, b, size, size * (p.glows ? 0.7 : 0.8), c, fade, fade, !p.glows);
    } else {
      if (p.how === 'flash') q.flat(CELL.glow, x, site.floor + 0.12, z, size * 1.15, 0, c, p.alpha * (1 - k));
      q.ball(p.cell, x, y, z, size, p.spin + p.turn * age, c, p.alpha * Math.min(1, k * 11) * (1 - k) ** (p.glows ? 1.2 : 0.95), !p.glows);
    }
  }
  if (run.pose.crown > 0.3 && (run.record().open || (f?.crystal ?? 0) > 3)) {
    // Gold in the hollow of its shell: a glow that breathes, and glints that drift up out of it.
    const k = run.pose.crown, c = run.bodyWorld({ x: 0, y: 15.5, z: 0 });
    gives.ball(CELL.glow, c.x, c.y, c.z, 2.3 + 0.2 * Math.sin(t * 0.002), 0, C.gold, 0.42 * k);
    for (let j = 0; j < 12; j++) {
      const g = frac(t / 2600 + wave01(j)), turn = wave01(j + 20) * TAU + g, d = 0.4 + 1.5 * wave01(j + 40);
      gives.ball(CELL.star, c.x + Math.cos(turn) * d, c.y - 0.5 + 2.6 * g, c.z + Math.sin(turn) * d, 0.10 + 0.24 * wave01(j + 60) * Math.sin(g * Math.PI), g * 2, C.gold, Math.sin(g * Math.PI) * k * (0.55 + 0.45 * Math.sin(t * 0.01 + j * 2)));
    }
  }
  if (!f) return;
  // The spouts: a column that surges, and a cap that breaks at its top.
  BARNACLES.forEach((_, i) => {
    if (f.buds[i]) return;
    const o = FEET[i]!, foot = run.bodyWorld({ x: o.x, y: o.y + 0.35, z: o.z }), up = 1 + 0.12 * Math.sin(t * 0.011 + i * 2);
    for (let j = 0; j < 2; j++) {
      const v = 0.5 * frac(-t / 260 + j * 0.4), h = (3.6 + 0.5 * j) * up;
      a.x = foot.x; a.y = foot.y - 0.3; a.z = foot.z; b.x = foot.x + 0.10 * Math.sin(t * 0.005 + j); b.y = foot.y + h; b.z = foot.z + 0.10 * Math.cos(t * 0.004 + j);
      takes.strip(CELL.ray, a, b, 0.34 + 0.12 * j, 0.62 + 0.3 * j, j ? TINT.water : TINT.foam, 0.62, 0.22, true, v, v + 0.5);
    }
    for (let j = 0; j < 4; j++) {
      const k = frac(t / 520 + j / 4 + i * 0.3), h = (2.2 + 3.2 * k) * up, w = 0.42 + 0.5 * k, sway = 0.18 * Math.sin(t * 0.004 + j * 1.7);
      a.x = foot.x; a.y = foot.y - 0.3; a.z = foot.z; b.x = foot.x + sway; b.y = foot.y + h; b.z = foot.z + 0.16 * Math.cos(t * 0.005 + j);
      takes.strip(CELL.water, a, b, w, w * 1.2, j % 2 ? TINT.foam : TINT.water, Math.sin(k * Math.PI) * 0.75, Math.sin(k * Math.PI) * 0.75, true);
    }
    takes.ball(CELL.wisp, foot.x, foot.y + 4.2 * up, foot.z, 1.25, t * 0.0007 + i, TINT.foam, 0.85);
    takes.ball(CELL.cloud, foot.x, foot.y + 0.35, foot.z, 0.8, 0.2, TINT.foam, 0.55);
  });
  // Sand runs off its edges in sheets as it heaves itself up.
  const spill = f.act === 'rise' ? rise(s, BEAT.rise.up, BEAT.rise.up + 0.5) * (1 - rise(s, BEAT.rise.stood + 0.2, BEAT.rise.stood + 2)) : f.act === 'stomp' && s < BEAT.stomp.hit ? 0.55 * rise(s, 0.2, 0.7) : 0;
  if (spill > 0.02) for (let j = 0; j < SHEETS; j++) {
    const thin = wave01(j * 1.7) - 0.75 * (1 - spill), turn = ((j + wave01(j)) / SHEETS) * TAU;
    if (thin < 0.12) continue;
    const e = shellPoint(27.0, -0.5, turn, P.c), o = run.bodyWorld(e), h = o.y - site.floor;
    if (h < 0.4) continue;
    a.x = o.x; a.y = site.floor; a.z = o.z; b.x = o.x; b.y = o.y + 0.2; b.z = o.z;
    const w = 0.35 + 1.5 * wave01(j + 9) * thin, v = 0.5 * frac(t / 340 + wave01(j + 5));
    takes.strip(CELL.ray, a, b, w * 1.5, w, TINT.sand, 0.35 * Math.min(1, thin * 2), 0.9 * Math.min(1, thin * 2.5), true, v, v + 0.5);
  }
  // Spray along the crest of the wave.
  const r = waveAt(f, s);
  if (r !== null) {
    const k = (r - REACH.waveFrom) / (REACH.waveOut - REACH.waveFrom), fade = Math.min(1, (1 - k) * 4) * Math.min(1, k * 14), cx = site.x + run.pose.x, cz = site.z + run.pose.z;
    for (let j = 0; j < SPRAYS; j++) {
      const g = frac(t / 430 + wave01(j)), turn = ((j + 0.8 * wave01(j + 3)) / SPRAYS) * TAU, sn = Math.sin(turn), cs = Math.cos(turn), out = r + 0.35 - 1.0 * g, wide = ((r * TAU) / SPRAYS) * 0.40 + 0.7, h = (1.9 + 2.5 * wave01(j + 7)) * (0.5 + 0.5 * Math.sin(g * Math.PI)) * (1 - 0.35 * k);
      a.x = cx + sn * out; a.y = site.floor + 0.2; a.z = cz + cs * out; b.x = cx + sn * (out + 0.9); b.y = a.y + h; b.z = cz + cs * (out + 0.9);
      takes.strip(CELL.plume, a, b, wide, wide * 1.2, TINT.sand, fade, fade * Math.sin(g * Math.PI) ** 0.5, true);
      // The crest smokes, and leaves its smoke behind.
      takes.ball(j % 2 ? CELL.cloud : CELL.cloud2, cx + sn * (r - 0.5 - 3.2 * g), site.floor + 1.1 + 0.9 * g, cz + cs * (r - 0.5 - 3.2 * g), 1.2 + 2.0 * g, wave01(j) - 0.5, TINT.sand, 0.85 * fade * Math.sin(Math.min(1, g * 1.6 + 0.2) * Math.PI) ** 0.7);
    }
  }
  if (f.act !== 'beam' && f.act !== 'storm') return;
  const near = run.target(), top = run.bodyWorld({ x: near.x, y: near.y + 3.4, z: near.z }), warn = f.act === 'beam' ? BEAT.beam.warn : BEAT.storm.first, end = f.act === 'beam' ? BEAT.beam.warn + BEAT.beam.run : f.len - 0.8;
  const gather = Math.min(1, s / warn) * Math.max(0, 1 - Math.max(0, s - end) * 3), flick = 0.9 + 0.1 * Math.sin(t * 0.012);
  gives.ball(CELL.glow, top.x, top.y, top.z, (1.5 + 3.4 * gather) * flick, 0, TINT.crystal, 0.95 * gather);
  gives.ball(CELL.star, top.x, top.y, top.z, (1.5 + 5.5 * gather ** 2) * flick, 0.2 + t * 0.0003, TINT.white, gather);
  /** A shaft of light from `p` to `q`: a blue-green body that holds against bright sand, a glow about it, and a white heart. */
  const shaft = (p: Xyz, q: Xyz, wide: number, a0: number): void => {
    const long = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z), n = Math.min(8, Math.ceil(long / 11)), roll = frac(t / 420);
    for (let i = 0; i < n; i++) {
      const k0 = i / n, k1 = (i + 1) / n;
      a.x = p.x + (q.x - p.x) * k0; a.y = p.y + (q.y - p.y) * k0; a.z = p.z + (q.z - p.z) * k0; b.x = p.x + (q.x - p.x) * k1; b.y = p.y + (q.y - p.y) * k1; b.z = p.z + (q.z - p.z) * k1;
      const w = wide * (1 + 0.10 * Math.sin(t * 0.012 + i * 1.9)), v0 = roll * 0.5, v1 = v0 + 0.5;
      takes.strip(CELL.ray, a, b, w * 1.15, w * 1.15, C.body, 0.9 * a0, 0.9 * a0, false, v1, v0);
      gives.strip(CELL.glow, a, b, w * 3.2, w * 3.2, C.halo, 0.6 * a0, 0.6 * a0, false, 0.5, 0.52);
      gives.strip(CELL.ray, a, b, w * 0.62, w * 0.62, TINT.white, a0, a0, false, v1, v0);
    }
  };
  const on = beamAt(f, s);
  if (on) {
    P.c.x = site.x + on.x; P.c.y = site.floor + 0.05; P.c.z = site.z + on.z;
    shaft(top, P.c, 1.3 * flick, Math.min(1, (s - BEAT.beam.warn) * 9));
    gives.flat(CELL.glow, P.c.x, P.c.y + 0.08, P.c.z, 6 * flick, 0, C.halo, 1);
    gives.ball(CELL.glow, P.c.x, P.c.y + 0.7, P.c.z, 4.6 * flick, 0, C.halo, 1);
    gives.ball(CELL.glow, P.c.x, P.c.y + 0.5, P.c.z, 2.3 * flick, 0, TINT.ember, 1);
    gives.ball(CELL.star, P.c.x, P.c.y + 0.6, P.c.z, 4.2 * flick, t * 0.002, TINT.white, 0.9);
  }
  if (f.act === 'storm') {
    if (s < end && s > warn * 0.55) { P.c.x = top.x; P.c.y = top.y + 70; P.c.z = top.z; shaft(top, P.c, 0.6 * flick, Math.min(1, (s - warn * 0.55) * 3) * 0.9); }
    // A bolt comes down on each mark, crooked, there and gone.
    f.spots.forEach((p, i) => {
      const d = s - boltAt(i);
      if (d < -0.07 || d > 0.4) return;
      const alive = d < 0 ? 1 : 1 - d / 0.4, x = site.x + p.x, z = site.z + p.z;
      let px = x, py = site.floor, pz = z;
      for (let j = 0; j < 6; j++) {
        const h = site.floor + (j + 1) * 10, e = Math.floor(p.x * 7), x2 = x + (wave01(j + i * 9 + e) - 0.5) * 6, z2 = z + (wave01(j + i * 5 + e + 40) - 0.5) * 6;
        a.x = px; a.y = py; a.z = pz; b.x = x2; b.y = h; b.z = z2;
        takes.strip(CELL.ray, a, b, 0.8, 0.8, C.body, alive * 0.9, alive * 0.9);
        gives.strip(CELL.glow, a, b, 2.8, 2.8, C.halo, alive * 0.8, alive * 0.8, false, 0.5, 0.52);
        gives.strip(CELL.ray, a, b, 0.42, 0.42, TINT.white, alive, alive);
        px = x2; py = h; pz = z2;
      }
    });
  }
}
const FEET = BARNACLES.map(footOf);
const P = { a: xyz(), b: xyz(), c: xyz() };
const C = { hot: rgb(), dark: rgb(), pale: rgb(), fire: rgb(), body: rgb(0.02, 0.62, 0.78), halo: rgb(0.10, 0.95, 1.05), gold: rgb(2.0, 1.25, 0.35) };
const SUN = { dir: [0, 1, 0] as readonly number[], key: rgb(), shade: rgb() };

function Heaps({ run }: RunProps) {
  const ground = useRef<THREE.Mesh>(null), air = useRef<THREE.Mesh>(null), light = useRef<THREE.Mesh>(null);
  const { heaps, sheet } = useMemo(() => ({ heaps: [new Quads(480), new Quads(820), new Quads(260)] as const, sheet: fightSheet() }), []);
  useFrame(({ camera }) => {
    if (!ground.current || !air.current || !light.current || !run.site()) return;
    const t = worldNow(), f = run.fight(), s = run.into(), sky = skyFrameRef.current, [lies, takes, gives] = heaps;
    dust.tick(run, t, camera.position, useGameStore.getState().qualityTier);
    // The light a cloud of sand takes: the sun or the moon on its bright side, the sky all round it.
    const k = sky.keyIntensity * 0.42, h = sky.hemiIntensity * 0.34, m = sky.ambientIntensity * 0.30;
    SUN.dir = sky.keyDir;
    SUN.key.r = sky.keyColor.r * k; SUN.key.g = sky.keyColor.g * k; SUN.key.b = sky.keyColor.b * k;
    SUN.shade.r = sky.hemiSky.r * h + sky.ambient.r * m; SUN.shade.g = sky.hemiSky.g * h + sky.ambient.g * m; SUN.shade.b = sky.hemiSky.b * h + sky.ambient.b * m;
    lies.begin(camera); takes.begin(camera, SUN); gives.begin(camera);
    drawGround(lies, run, f, s, t, sky.daylight);
    drawAir(takes, gives, run, f, s, t);
    lies.end(ground.current); takes.end(air.current); gives.end(light.current);
  });
  // One pass each: three draws a clear two-sided thing twice, its backs and then its fronts, and flat pieces have no inside.
  return (
    <>
      <mesh ref={ground} geometry={heaps[0].geometry} frustumCulled={false} renderOrder={5}><meshBasicMaterial map={sheet} vertexColors transparent depthWrite={false} side={THREE.DoubleSide} forceSinglePass toneMapped={false} polygonOffset polygonOffsetFactor={-3} polygonOffsetUnits={-3} /></mesh>
      <mesh ref={air} geometry={heaps[1].geometry} frustumCulled={false} renderOrder={12}><meshBasicMaterial map={sheet} vertexColors transparent depthWrite={false} side={THREE.DoubleSide} forceSinglePass /></mesh>
      <mesh ref={light} geometry={heaps[2].geometry} frustumCulled={false} renderOrder={13}><meshBasicMaterial map={sheet} vertexColors transparent depthWrite={false} side={THREE.DoubleSide} forceSinglePass blending={THREE.AdditiveBlending} toneMapped={false} fog={false} /></mesh>
    </>
  );
}

const ROCKS = 12;
const SANDSTONE = { color: '#D6B98C', tile: 1.5 }, RUBBLE = { color: '#CDB894', tile: 0.7 }, SURF = { color: '#FFF3DF', tile: 2.2, rough: 1 };
/** A splinter: a six-sided needle, thickest a third of the way up. */
function needle(): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(0.02, 1, 2.6, 6, 1, true).translate(0, 1.3, 0), foot = new THREE.CylinderGeometry(1, 0.05, 1.3, 6, 1, true).translate(0, -0.65, 0), out = new THREE.BufferGeometry();
  const a = g.toNonIndexed().getAttribute('position').array, b = foot.toNonIndexed().getAttribute('position').array, p = new Float32Array(a.length + b.length);
  p.set(a); p.set(b, a.length);
  out.setAttribute('position', new THREE.BufferAttribute(p, 3)); out.computeVertexNormals();
  return out;
}

/** The boulders of a volley from its jaws to their marks, and the lumps and splinters that blows break off. */
function Stones({ run }: RunProps) {
  const rocks = useRef<THREE.InstancedMesh>(null), rubble = useRef<THREE.InstancedMesh>(null), glass = useRef<THREE.InstancedMesh>(null);
  const shard = useMemo(needle, []);
  const tmp = useMemo(() => ({ m: new THREE.Matrix4(), q: new THREE.Quaternion(), e: new THREE.Euler(), p: new THREE.Vector3(), s: new THREE.Vector3(), at: xyz() }), []);
  useFrame(() => {
    const m = rocks.current, small = rubble.current, bits = glass.current, f = run.fight(), t = worldNow();
    if (!m || !small || !bits || !run.site()) return;
    let n = 0, i1 = 0, i2 = 0;
    if (f?.act === 'volley') {
      const s = run.into();
      for (let i = 0; i < f.spots.length && n < ROCKS; i++) {
        const k = (s - BEAT.volley.first - i * BEAT.volley.every) / BEAT.volley.fly;
        if (k <= 0 || k >= 1) continue;
        const p = rockAt(run, f, i, k, tmp.at), r = (1.45 + 0.45 * ((i * 0.618) % 1)) * Math.min(1, 0.5 + k * 4);
        tmp.q.setFromEuler(tmp.e.set(s * 3 + i, s * 2.2 + i * 2, i));
        m.setMatrixAt(n++, tmp.m.compose(tmp.p.set(p.x, p.y, p.z), tmp.q, tmp.s.set(r, r * 0.9, r * 1.08)));
      }
    }
    for (const l of dust.lumps) {
      const age = (t - l.at) / 1000;
      if (!(age >= 0 && age < l.life)) continue;
      const x = l.x + l.vx * age, z = l.z + l.vz * age, y = Math.max(l.floor + l.size * 0.4, l.y + l.vy * age - 8 * age * age), k = age / l.life, r = l.size * Math.min(1, (1 - k) * 4), turn = age * (6 + l.seed % 5);
      tmp.q.setFromEuler(tmp.e.set(l.seed + turn, l.seed * 2 + turn * 0.7, l.seed * 3));
      tmp.p.set(x, y, z);
      if (l.kind === 'stone') small.setMatrixAt(i1++, tmp.m.compose(tmp.p, tmp.q, tmp.s.set(r, r * 0.8, r * 1.1)));
      else bits.setMatrixAt(i2++, tmp.m.compose(tmp.p, tmp.q, tmp.s.set(r * 0.42, r * 0.8, r * 0.42)));
    }
    for (const [x, k] of [[m, n], [small, i1], [bits, i2]] as const) { x.count = k; x.visible = k > 0; if (k) x.instanceMatrix.needsUpdate = true; }
  });
  return (
    <>
      <instancedMesh ref={rocks} args={[rockShape(3), surface('rock', SANDSTONE), ROCKS]} frustumCulled={false} castShadow />
      <instancedMesh ref={rubble} args={[rockShape(5), surface('rock', RUBBLE), 48]} frustumCulled={false} />
      <instancedMesh ref={glass} args={[shard, undefined, 48]} frustumCulled={false}><meshStandardMaterial color="#4FE3DC" emissive="#12B8B4" emissiveIntensity={0.9} roughness={0.12} metalness={0} envMap={mirroredSky.texture} envMapIntensity={1.4} flatShading side={THREE.DoubleSide} /></instancedMesh>
    </>
  );
}

const ROUND = 168;
/** Across the wave, from behind it to before it: metres from its crest, and how high. */
const CREST = [[-4.4, 0], [-3.1, 0.16], [-1.9, 0.42], [-0.9, 0.8], [-0.25, 1], [0.25, 0.92], [0.62, 0.5], [0.95, 0]] as const;
/** The stamp's wave: a ridge of sand that runs out from under it, steep before and long behind, to be jumped. */
function Wave({ run }: RunProps) {
  const mesh = useRef<THREE.Mesh>(null);
  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry(), idx: number[] = [], w = CREST.length;
    for (let i = 0; i < ROUND; i++) for (let k = 0; k < w - 1; k++) { const a = i * w + k, b = a + w; idx.push(a, a + 1, b, b, a + 1, b + 1); }
    g.setIndex(idx);
    for (const n of ['position', 'normal']) g.setAttribute(n, new THREE.BufferAttribute(new Float32Array((ROUND + 1) * w * 3), 3));
    return g;
  }, []);
  useFrame(() => {
    const m = mesh.current, f = run.fight(), site = run.site();
    if (!m || !site) return;
    const r = f ? waveAt(f, run.into()) : null;
    m.visible = r !== null;
    if (r === null) return;
    const pos = geometry.getAttribute('position') as THREE.BufferAttribute, nor = geometry.getAttribute('normal') as THREE.BufferAttribute, k = (r - REACH.waveFrom) / (REACH.waveOut - REACH.waveFrom);
    const high = 1.3 * Math.min(1, 0.35 + k * 8) * (1 - k * 0.4) * Math.min(1, (1 - k) * 6);
    let n = 0;
    for (let i = 0; i <= ROUND; i++) {
      const a = ((i % ROUND) / ROUND) * TAU, sn = Math.sin(a), cs = Math.cos(a), lump = 1 + 0.16 * Math.sin(a * 23 + r * 0.5) + 0.12 * Math.sin(a * 41 - r * 0.8) + 0.08 * Math.sin(a * 67 + r), push = 0.35 * Math.sin(a * 19 - r * 0.4) + 0.2 * Math.sin(a * 37 + r * 0.6);
      for (let j = 0; j < CREST.length; j++) {
        const [d, h] = CREST[j]!, at = r + d + push, before = CREST[Math.max(0, j - 1)]!, after = CREST[Math.min(CREST.length - 1, j + 1)]!, dh = (after[1] - before[1]) * high * lump, dd = after[0] - before[0], l = Math.hypot(dh, dd);
        pos.setXYZ(n, sn * at, h * high * lump - (h === 0 ? 0.12 : 0), cs * at); nor.setXYZ(n, (-dh / l) * sn, dd / l, (-dh / l) * cs);
        n++;
      }
    }
    pos.needsUpdate = nor.needsUpdate = true;
    m.position.set(site.x + run.pose.x, site.floor, site.z + run.pose.z);
  });
  return <mesh ref={mesh} geometry={geometry} material={surface('rock', SURF)} frustumCulled={false} receiveShadow visible={false} />;
}

const BLOBS = 12;
/** The barnacles' shots: quivering balls of sea water. */
function Shots({ run }: RunProps) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const tmp = useMemo(() => ({ m: new THREE.Matrix4(), q: new THREE.Quaternion(), p: new THREE.Vector3(), s: new THREE.Vector3() }), []);
  useFrame(() => {
    const m = mesh.current, t = worldNow();
    if (!m) return;
    mirroredSky.paint(skyFrameRef.current);
    let n = 0;
    for (const s of run.spits) {
      if (n >= BLOBS) break;
      const k = Math.min(1, (t - s.at) / s.ms), arc = 4 * k * (1 - k) * 1.3, w = run.bodyWorld({ x: s.from.x + (s.to.x - s.from.x) * k, y: s.from.y + (s.to.y - s.from.y) * k + arc, z: s.from.z + (s.to.z - s.from.z) * k }), q = 0.07 * Math.sin(t * 0.03 + n);
      m.setMatrixAt(n++, tmp.m.compose(tmp.p.set(w.x, w.y, w.z), tmp.q, tmp.s.set(0.46 + q, 0.46 - q, 0.46 + q)));
    }
    m.count = n; m.visible = n > 0; if (n) m.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, BLOBS]} frustumCulled={false} renderOrder={11}>
      <icosahedronGeometry args={[1, 4]} /><meshStandardMaterial color="#8FE6E8" roughness={0.04} metalness={0.15} transparent opacity={0.8} envMap={mirroredSky.texture} envMapIntensity={1.6} emissive="#1C8F96" emissiveIntensity={0.3} />
    </instancedMesh>
  );
}

/** The light it throws: the crystal that is next on the crown and whoever stands there, the beam where it burns, and the gold of its
 *  treasure once that lies open. */
function FightLight({ run }: RunProps) {
  const own = useRef<Lit>(null), crown = useRef<THREE.Group>(null), burn = useRef<Lit>(null), foot = useRef<THREE.Group>(null);
  useFrame(() => {
    const f = run.fight(), site = run.site();
    if (!own.current || !crown.current || !burn.current || !foot.current || !site) return;
    const s = run.into(), won = run.record().open || (f?.crystal ?? 0) > 3, on = f && beamAt(f, s), t = won ? CHEST_LIGHT : run.target(), w = run.bodyWorld({ x: t.x, y: t.y + 2.6, z: t.z });
    own.current.intensity = f && !won ? (f.crust > 0 ? 4 : 12) * (1 + 0.25 * Math.sin(worldNow() / 160)) + (f.act === 'beam' || f.act === 'storm' ? 22 * Math.min(1, s) : 0) : won ? 14 * run.pose.crown : 0;
    (own.current.color as THREE.Color | undefined)?.set?.(won ? '#FFC24A' : '#4FF0E6');
    crown.current.position.set(w.x, w.y, w.z);
    burn.current.intensity = on ? 34 : 0;
    if (on) foot.current.position.set(site.x + on.x, site.floor + 2.2, site.z + on.z);
  });
  return (
    <>
      <group ref={crown}><PooledLight ref={own} intensity={0} distance={15} color="#4FF0E6" /></group>
      <group ref={foot}><PooledLight ref={burn} intensity={0} distance={26} color="#8FF2E0" /></group>
    </>
  );
}
const CHEST_LIGHT = Object.freeze({ x: 0, y: 13.4, z: 0 });

export function GiantFx({ run }: RunProps) {
  return <><Wave run={run} /><Stones run={run} /><Shots run={run} /><Heaps run={run} /><FightLight run={run} /></>;
}
