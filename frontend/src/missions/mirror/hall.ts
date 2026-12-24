// hall.ts — the Mirror Shrine's stone as it is seen: a temple of the sun in white marble, its walls framed by pilasters under a
// frieze of lapis with gold suns, coffered ceilings, floors laid in two marbles with a star under every mirror, and out of doors
// a porch of four columns. It is laid over the rooms' blocks (plan.ts), which stay what is stood on, by the masons every
// mission shares (halls/mason.ts). Pure: a worker makes it.
import { BLOCK_ID } from '../../world/blockIds.js';
import { archOn, frameOn, leaded, lookOf, mix, moulding, type Section } from '../halls/carving.ts';
import { Mason, dice, dim, layPlan, lerp3, solidIn, type Face, type Lamp, type Light, type P3, type Side, type Tone } from '../halls/mason.ts';
import { LENS, MIRRORS, SHAFT, mirrorPlan } from './plan.ts';

const GROUND = -1;
const solid = solidIn({ plan: mirrorPlan(), ground: GROUND });

const IVORY: Tone = [1.16, 1.08, 0.94], CREAM: Tone = [1.2, 1.02, 0.78], ROSE: Tone = [0.86, 0.56, 0.44], LAPIS: Tone = [0.06, 0.2, 0.52], NIGHT: Tone = [0.05, 0.12, 0.34], SKY: Tone = [0.3, 0.62, 0.8], SLATE: Tone = [0.42, 0.5, 0.62], GOLD: Tone = [1.5, 1.02, 0.4];

interface Room { x: readonly [number, number]; z: readonly [number, number]; h: number; /** How far apart its ceiling's beams stand. */ coffer: number }
const ROOMS = {
  first: { x: [-6, 7], z: [3, 13], h: 7, coffer: 1.7 },
  long: { x: [-11, 12], z: [-9, 1], h: 7, coffer: 1.7 },
  hand: { x: [14, 19], z: [-9, -4], h: 5, coffer: 1.3 },
  court: { x: [-11, 12], z: [-27, -11], h: 11, coffer: 2.1 },
  last: { x: [-5, 6], z: [-36, -29], h: 6, coffer: 1.7 },
} as const satisfies Record<string, Room>;
export type RoomName = keyof typeof ROOMS;
/** Where the west walls' windows stand, by z. */
const WEST = { first: [4.7, 11.3], long: [-7.3, -4, -0.7] } as const;
/** What stands free in a room, faced on four sides: the long room's pillar and the court's four. */
const PIERS: readonly { room: RoomName; x: readonly [number, number]; z: readonly [number, number] }[] = [
  { room: 'long', x: [5, 7], z: [-6, -1] },
  ...([[-7, -16], [6, -16], [-7, -24], [6, -24]] as const).map(([x, z]) => ({ room: 'court' as const, x: [x, x + 2] as const, z: [z, z + 2] as const })),
];

/** Where the porch's two piers begin, along x. */
const PORCH = [-5, 4] as const;

/** The blueprint's faces that a room's own walls, floor and ceiling stand in front of. */
const skip = (x: number, h: number, z: number, [, j]: Side) => Object.values(ROOMS).some((r) => x >= r.x[0] && x <= r.x[1] && z >= r.z[0] && z <= r.z[1] && h >= 0 && h <= r.h && (j === 0 || h === 0 || h === r.h))
  || (j === 0 && z >= 15 && z <= 17 && h < 6 && PORCH.some((a) => x >= a && x <= a + 2));

const run = (n: number, at: (k: number) => void) => { for (let k = 0; k < n; k++) at(k); };
const PLINTH: Section = [[0, 0], [0.2, 0], [0.2, 0.42], [0.15, 0.48], [0.17, 0.56], [0.1, 0.66], [0, 0.68]];
const FOOT: Section = [[0, 0], [0.34, 0], [0.34, 0.44], [0.3, 0.5], [0.33, 0.6], [0.31, 0.7], [0.24, 0.78], [0, 0.8]];
const FRAME: Section = [[0, -0.02], [0, 0.14], [0.06, 0.2], [0.16, 0.2], [0.19, 0.13], [0.3, 0.13], [0.34, 0.24], [0.44, 0.24], [0.5, 0.1], [0.5, -0.02]];

/** A sun in gold on a face: a disc, and `n` rays from `r0` to `r1`, over the half turn over it or all round. */
function sun(m: Mason, face: Face, s: number, t: number, r0: number, r1: number, n: number, { half = false, proud = 0.07, tone = GOLD }: { half?: boolean; proud?: number; tone?: Tone } = {}) {
  const out = lookOf(face), whole = half ? Math.PI : Math.PI * 2, p = (a: number, r: number, o: number) => face(s + Math.cos(a) * r, t + Math.sin(a) * r, o), sides = half ? 8 : 16;
  m.flat('bronze', Array.from({ length: half ? sides + 1 : sides }, (_, k) => p((k / sides) * whole, r0 * 0.78, proud)), out, tone);
  run(n, (k) => {
    const a = ((k + 0.5) / n) * whole, w = (whole / n) * 0.36, long = k % 2 ? r1 * 0.8 : r1;
    // Each ray has a ridge, so one of its sides is always the brighter.
    m.flat('bronze', [p(a - w, r0, proud - 0.02), p(a, r0 * 0.95, proud + 0.03), p(a, long, proud)], out, dim(tone, 0.8));
    m.flat('bronze', [p(a + w, r0, proud - 0.02), p(a, r0 * 0.95, proud + 0.03), p(a, long, proud)], out, dim(tone, 1.1));
  });
}
/** A pilaster in the middle of `s`: a foot, a shaft with four grooves and a gilded head of leaves. */
function pilaster(m: Mason, face: Face, s: number, top: number, w = 0.74, tone: Tone = IVORY) {
  const h = w / 2, out = lookOf(face), across = ([[-h, -0.02], [-h, 0.2]] as [number, number][]);
  for (let k = 0; k < 3; k++) { const a = -h + 0.12 + (k * (w - 0.24)) / 3 + 0.02, b = a + (w - 0.24) / 3 - 0.04; across.push([a, 0.2], [a + 0.04, 0.14], [b - 0.04, 0.14], [b, 0.2]); }
  across.push([h, 0.2], [h, -0.02]);
  moulding(m, 'carved', face, s - h - 0.09, s + h + 0.09, 0, FOOT, dim(tone, 0.96));
  const n = Math.max(1, Math.round((top - 1.6) / 2)), rows = Array.from({ length: n + 1 }, (_, k) => 0.8 + ((top - 0.62 - 0.8) * k) / n);
  for (let k = 1; k <= n; k++) m.loft('carved', [rows[k - 1], rows[k]].map((t) => across.map(([a, o]) => face(s + a, t, o))), dim(tone, 0.94 + 0.12 * dice(s, k, top)), { inside: () => face(s, (rows[k - 1] + rows[k]) / 2, -0.6) });
  moulding(m, 'bronze', face, s - h - 0.03, s + h + 0.03, top - 0.64, [[0, 0], [0.24, 0], [0.27, 0.05], [0.24, 0.1], [0, 0.1]], GOLD);
  moulding(m, 'carved', face, s - h, s + h, top - 0.54, [[0, 0], [0.2, 0], [0.22, 0.2], [0.3, 0.4], [0, 0.4]], tone);
  moulding(m, 'carved', face, s - h - 0.12, s + h + 0.12, top - 0.14, [[0, 0], [0.36, 0], [0.36, 0.14], [0, 0.14]], dim(tone, 1.04));
  for (const [row, count, tall] of [[0, 4, 0.3], [1, 3, 0.4]] as const) run(count, (k) => {
    const c = s - h + ((k + 0.5) * w) / count, lw = (w / count) * 0.46, t = top - 0.54, lean = 0.12 + row * 0.02, up = (a: number, q: number, o: number) => face(c + a * lw, t + q * tall, 0.215 + o + (row ? 0 : 0.025));
    for (const e of [-1, 1]) {
      m.flat('bronze', [up(0, 0, 0.03), up(e * 0.9, 0.05, 0), up(e, 0.6, 0.03), up(0, 0.72, 0.07)], out, dim(GOLD, e < 0 ? 0.8 : 1.05));
      m.flat('bronze', [up(0, 0.72, 0.07), up(e, 0.6, 0.03), up(e * 0.55, 0.95, lean), up(0, 1.02, lean + 0.05)], out, dim(GOLD, e < 0 ? 0.95 : 1.2));
    }
  });
}

/** What fills a stretch of wall between two pilasters. */
type Fill = 'panel' | 'window';
interface Wall { face: Face; long: number; h: number; /** Whether a stretch of the wall is open, by its metre along. */ open: (s: number) => number; fill?: (s: number) => Fill; night?: boolean; seed: number }
/** A whole wall: plinth, pilasters, panels or windows, frieze and cornice, cut round its doorways. */
function dress(m: Mason, { face, long, h: H, open, fill = () => 'panel', seed }: Wall) {
  const big = H > 5.5, cornice = big ? 0.72 : 0.46, frieze = big ? 0.62 : 0.4, top = H - cornice - frieze, out = lookOf(face);
  // Its doorways, and the stretches between them.
  const doors: { s0: number; s1: number; h: number }[] = [];
  for (let s = 0; s < long; s++) { const h = open(s); if (!h) continue; const s0 = s; while (s < long && open(s)) s++; doors.push({ s0, s1: s, h }); }
  const spans: [number, number][] = [];
  let from = 0;
  for (const d of [...doors, { s0: long, s1: long }]) { if (d.s0 - from > 0.05) spans.push([from, d.s0]); from = d.s1; }
  for (const d of doors) {
    const lo = Math.max(0, d.s0), hi = Math.min(long, d.s1);
    frameOn(m, 'carved', face, lo, hi, d.h, FRAME, CREAM);
    if (top - d.h > 0.9) { const c = (lo + hi) / 2, t = d.h + 0.52; moulding(m, 'carved', face, lo - 0.62, hi + 0.62, d.h + 0.42, [[0, 0], [0.2, 0], [0.3, 0.1], [0.34, 0.2], [0, 0.22]], IVORY); if (big && H < 8) continue; sun(m, (s, q, o) => face(s, q, o + 0.02), c, t + 0.1, 0.34, 1.1, 11, { half: true }); }
  }
  // The wall over a doorway, and behind everything, thin slabs.
  const slab = (s0: number, s1: number, t0: number, t1: number, tone: Tone, proud = 0.035) => {
    const n = Math.max(1, Math.round((s1 - s0) / 1.25)), rows = Math.max(1, Math.round((t1 - t0) / 1.9));
    run(n, (i) => run(rows, (j) => m.stone(face, s0 + ((s1 - s0) * i) / n, s0 + ((s1 - s0) * (i + 1)) / n, t0 + ((t1 - t0) * j) / rows, t0 + ((t1 - t0) * (j + 1)) / rows, { stuff: 'carved', proud, bevel: 0.014, tone: dim(tone, 0.92 + 0.14 * dice(seed, s0, i, j)) })));
  };
  for (const d of doors) if (top > d.h + 0.02) slab(d.s0, d.s1, d.h, top, IVORY);
  for (const [s0, s1] of spans) {
    slab(s0, s1, 0, top, IVORY);
    moulding(m, 'carved', face, s0 + (s0 ? 0.5 : 0), s1 - (s1 < long ? 0.5 : 0), 0, PLINTH, ROSE);
    const a = s0 + (s0 > 0 ? 0.95 : 0.4), b = s1 - (s1 < long ? 0.95 : 0.4);
    if (b - a < 0.2) continue;
    const bays = Math.max(1, Math.round((b - a) / 3)), wide = (b - a) / bays;
    if (b - a > 1) run(bays + 1, (k) => pilaster(m, face, a + k * wide, top)); else pilaster(m, face, (a + b) / 2, top);
    if (b - a > 1) run(bays, (k) => {
      const l = a + k * wide + 0.62, r = a + (k + 1) * wide - 0.62, c = (l + r) / 2;
      if (r - l < 0.5) return;
      if (fill(c) === 'window') { window(m, face, c, Math.min(1.7, r - l - 0.5), 2.2, Math.min(top - 0.55, 5.2), seed + k); return; }
      // A panel of coloured marble in a gold line, and a stone in its middle.
      const lo = 1.05, hi = top - 0.4, veined = mix(SKY, IVORY, 0.42);
      m.stone(face, l + 0.12, r - 0.12, lo + 0.12, hi - 0.12, { stuff: 'carved', proud: 0.055, bevel: 0.01, tone: dim(veined, 0.95 + 0.1 * dice(seed, k)) });
      for (const [p, q, u, v] of [[l, lo, r, lo + 0.09], [l, hi - 0.09, r, hi], [l, lo + 0.09, l + 0.09, hi - 0.09], [r - 0.09, lo + 0.09, r, hi - 0.09]] as const) m.stone(face, p, u, q, v, { stuff: 'bronze', proud: 0.095, bevel: 0.03, tone: GOLD });
      const mid = (lo + hi) / 2, d = Math.min(0.62, (r - l) * 0.3), lozenge = (q: number, o: number) => [face(c - d * q, mid, o), face(c, mid - d * 1.5 * q, o), face(c + d * q, mid, o), face(c, mid + d * 1.5 * q, o)];
      m.flat('bronze', lozenge(1.12, 0.075), out, GOLD);
      m.flat('glaze', lozenge(1, 0.085), out, LAPIS);
      sun(m, face, c, mid, d * 0.3, d * 0.78, 8, { proud: 0.11 });
    });
  }
  // The frieze: lapis tiles, half suns that rise all along it, and a gold line over and under.
  const whole = doors.filter((d) => d.h > top), bands: [number, number][] = [];
  let at = 0;
  for (const d of [...whole, { s0: long, s1: long }]) { if (d.s0 - at > 0.05) bands.push([at, d.s0]); at = d.s1; }
  for (const [s0, s1] of bands) {
    const n = Math.round((s1 - s0) / 0.92), w = (s1 - s0) / n;
    run(n, (k) => {
      const l = s0 + k * w;
      m.stone(face, l, l + w, top, top + frieze, { stuff: 'glaze', proud: 0.08, bevel: 0.012, tone: mix(LAPIS, [0.08, 0.34, 0.62], dice(seed, k, 5) * 0.6) });
      sun(m, face, l + w / 2, top + 0.09, frieze * 0.24, frieze * 0.72, 7, { half: true, proud: 0.115 });
    });
    for (const t of [top - 0.05, top + frieze - 0.03]) moulding(m, 'bronze', face, s0, s1, t, [[0, 0], [0.13, 0], [0.16, 0.04], [0.13, 0.08], [0, 0.08]], GOLD);
    const c = top + frieze + 0.04, q = cornice - 0.04;
    moulding(m, 'carved', face, s0, s1, c, [[0, 0], [0.14, 0], [0.16, q * 0.2], [0.2, q * 0.24], [0.2, q * 0.52], [0.4, q * 0.56], [0.42, q * 0.72], [0.5, q * 0.86], [0.52, q], [0, q]], IVORY);
    run(Math.floor((s1 - s0) / 0.3), (k) => { const l = s0 + 0.08 + k * 0.3; m.loft('carved', [l, l + 0.16].map((s) => [face(s, c + q * 0.27, 0.19), face(s, c + q * 0.27, 0.34), face(s, c + q * 0.55, 0.34)]), IVORY, { inside: () => face(l + 0.08, c + q * 0.5, 0.1) }); });
  }
}

/** Round-headed, with the sun coming up in its glass. */
function window(m: Mason, face: Face, c: number, w: number, foot: number, top: number, seed: number, light = 1) {
  const f: Face = (s, t, o) => face(c + s, t, o + 0.06);
  archOn(m, f, w, foot, top, FRAME.map(([a, o]) => [a * 0.8, o] as const), () => CREAM);
  moulding(m, 'carved', f, -w / 2 - 0.5, w / 2 + 0.5, foot - 0.2, [[0, 0], [0.24, 0], [0.3, 0.1], [0.3, 0.18], [0, 0.2]], IVORY);
  leaded(m, f, w, foot, top, seed, (x, y, i, j) => {
    const d = Math.hypot(x, y - foot - 0.1), ray = Math.floor((Math.atan2(y - foot - 0.1, x) / Math.PI) * 13) % 2, far = d / (top - foot);
    if (light < 1) return dim(mix([0.5, 0.8, 1.2], [0.2, 0.35, 0.7], far + 0.3 * dice(i, j)), light * (0.7 + 0.6 * dice(i, j, 4)));
    return d < 0.55 ? [2, 1.45, 0.6] : far < 0.62 ? (ray ? [1.7, 1.2, 0.5] : [1.5, 1.35, 1.05]) : ray ? mix([0.5, 0.85, 1.05], [1.1, 1.1, 0.9], dice(i, j) * 0.6) : mix([0.12, 0.42, 0.9], [0.25, 0.7, 1], dice(i, j, 2));
  }, 10, 14);
}

/** A rectangle's corners, cut to another's. */
function clip(pts: readonly (readonly [number, number])[], x0: number, x1: number, z0: number, z1: number) {
  let p = pts;
  for (const [axis, at, keep] of [[0, x0, 1], [0, x1, -1], [1, z0, 1], [1, z1, -1]] as const) {
    const next: (readonly [number, number])[] = [];
    p.forEach((a, k) => {
      const b = p[(k + 1) % p.length], ia = (a[axis] - at) * keep >= 0, ib = (b[axis] - at) * keep >= 0;
      if (ia) next.push(a);
      if (ia !== ib) { const t = (at - a[axis]) / (b[axis] - a[axis]); next.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
    });
    p = next;
    if (p.length < 3) return null;
  }
  return p;
}
const UP: P3 = [0, 1, 0], DOWN: P3 = [0, -1, 0];
/** Two marbles laid cornerwise in a dark border with a gold line, over a bed of mortar. */
function theFloor(m: Mason, { x: [x0, x1], z: [z0, z1] }: Room, square = 1.15) {
  const at = (h: number) => ([x, z]: readonly [number, number]): P3 => [x, h, z], ring = (d: number, h: number) => ([[x0 + d, z0 + d], [x1 - d, z0 + d], [x1 - d, z1 - d], [x0 + d, z1 - d]] as const).map(at(h));
  m.flat('floor', ring(0, 0.002), UP, dim(SLATE, 0.5));
  const border = 0.86;
  for (const [a, b, h, stuff, tone] of [[0, 0.7, 0.014, 'floor', SLATE], [0.72, 0.82, 0.018, 'bronze', GOLD]] as const) { const o = ring(a, h), i = ring(b, h); run(4, (k) => { const j = (k + 1) % 4, n = Math.max(1, Math.round(Math.hypot(o[j][0] - o[k][0], o[j][2] - o[k][2]) / 2.2)); run(n, (q) => m.flat(stuff, [lerp3(o[k], o[j], q / n), lerp3(o[k], o[j], (q + 1) / n), lerp3(i[k], i[j], (q + 1) / n), lerp3(i[k], i[j], q / n)], UP, dim(tone, 0.92 + 0.16 * dice(k, q, a)))); }); }
  const d = square * Math.SQRT1_2, n = Math.ceil((x1 - x0 + z1 - z0) / d);
  for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
    if ((i + j) % 2) continue;
    const cx = (x0 + x1) / 2 + i * d, cz = (z0 + z1) / 2 + j * d, q = d - 0.012;
    const cut = clip([[cx - q, cz], [cx, cz - q], [cx + q, cz], [cx, cz + q]], x0 + border, x1 - border, z0 + border, z1 - border);
    if (cut) m.flat('floor', cut.map(at(0.012)), UP, dim(((i - j) / 2) % 2 ? mix(SLATE, IVORY, 0.38) : IVORY, 0.82 + 0.16 * dice(i, j, x0)));
  }
}
/** A star of eight points let into the floor, each point the way of one of a mirror's eight turns. */
function star(m: Mason, x: number, z: number, r: number, rays = 8) {
  const p = (a: number, q: number, h: number): P3 => [x + Math.sin(a) * q, h, z + Math.cos(a) * q], n = 48, circle = (q: number, h: number) => Array.from({ length: n }, (_, k) => p((k / n) * Math.PI * 2, q, h));
  m.flat('bronze', circle(r * 1.2, 0.02), UP, GOLD);
  m.flat('glaze', circle(r * 1.15, 0.024), UP, LAPIS);
  run(rays, (k) => {
    const a = (k / rays) * Math.PI * 2, w = Math.PI / rays, inner = r * 0.42;
    m.flat('floor', [p(a - w, inner, 0.028), p(a, r * 1.06, 0.028), [x, 0.028, z]], UP, dim(IVORY, 0.8));
    m.flat('floor', [p(a + w, inner, 0.028), p(a, r * 1.06, 0.028), [x, 0.028, z]], UP, dim(IVORY, 1.02));
  });
}

/** A ceiling of sunk squares, a gold star on dark blue in each; `eye` leaves a round for the sun to come in by. */
function theCeiling(m: Mason, { x: [x0, x1], z: [z0, z1], h: H, coffer }: Room, eye?: { x: number; z: number; r: number }) {
  const d = 0.5, nx = Math.max(1, Math.round((x1 - x0 - 2 * d) / coffer)), nz = Math.max(1, Math.round((z1 - z0 - 2 * d) / coffer)), w = (x1 - x0 - 2 * d) / nx, l = (z1 - z0 - 2 * d) / nz, low = H - 0.4;
  run(nx, (i) => run(nz, (j) => {
    const cx = x0 + d + (i + 0.5) * w, cz = z0 + d + (j + 0.5) * l;
    if (eye && Math.max(Math.abs(cx - eye.x), Math.abs(cz - eye.z)) < eye.r + 0.2) return;
    const ring = (q: number, h: number) => ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([a, b]): P3 => [cx + a * (w / 2 - q), h, cz + b * (l / 2 - q)]);
    const steps = [[0, low], [0.17, low], [0.2, low + 0.14], [0.3, low + 0.16], [0.34, H - 0.08]] as const, inside: P3 = [cx, low - 0.4, cz];
    for (let s = 1; s < steps.length; s++) { const a = ring(steps[s - 1][0], steps[s - 1][1]), b = ring(steps[s][0], steps[s][1]); run(4, (k) => { const e = (k + 1) % 4, mid = lerp3(a[k], b[e], 0.5); m.flat(s === 3 ? 'bronze' : 'carved', [a[k], a[e], b[e], b[k]], [inside[0] - mid[0], inside[1] - mid[1], inside[2] - mid[2]], s === 3 ? GOLD : IVORY); }); }
    m.flat('glaze', ring(0.33, H - 0.08), DOWN, dim(NIGHT, 0.85 + 0.4 * dice(i, j, H)));
    const face: Face = (s, t, o) => [cx + s, H - 0.08 - o, cz + t];
    sun(m, face, 0, 0, 0.1, Math.min(w, l) * 0.27, 8, { proud: 0.04 });
  }));
  if (!eye) return;
  const p = (a: number, r: number, h: number): P3 => [eye.x + Math.sin(a) * r, h, eye.z + Math.cos(a) * r], n = 40, side = Math.max(w, l);
  // A square of flat ceiling with a round cut in it, three gold rings that step up, and the day.
  const box = (a: number, h: number): P3 => { const s = Math.sin(a), c = Math.cos(a), q = Math.max(Math.abs(s), Math.abs(c)), r = eye.r + side * 0.45; return [eye.x + (s / q) * r, h, eye.z + (c / q) * r]; };
  run(n, (k) => {
    const a = (k / n) * Math.PI * 2, b = ((k + 1) / n) * Math.PI * 2, inward: P3 = [-Math.sin(a), -0.6, -Math.cos(a)];
    m.flat('carved', [box(a, low), box(b, low), p(b, eye.r + 0.1, low), p(a, eye.r + 0.1, low)], DOWN, IVORY);
    ([[eye.r + 0.1, low, eye.r, low - 0.08, 'bronze'], [eye.r, low - 0.08, eye.r - 0.1, low + 0.06, 'bronze'], [eye.r - 0.1, low + 0.06, eye.r - 0.34, H - 0.06, 'carved']] as const).forEach(([r0, h0, r1, h1, stuff], s) => m.flat(stuff, [p(a, r0, h0), p(b, r0, h0), p(b, r1, h1), p(a, r1, h1)], s ? inward : DOWN, stuff === 'bronze' ? GOLD : k % 2 ? IVORY : CREAM));
  });
  m.flat('glass', Array.from({ length: n }, (_, k) => p((k / n) * Math.PI * 2, eye.r - 0.34, H - 0.06)), DOWN, [2, 1.8, 1.3]);
}

/** One of the court's square piers: a plinth, a shaft with a sunk panel on each side, and a head that opens like a flower. */
function pier(m: Mason, [x0, x1]: readonly [number, number], [z0, z1]: readonly [number, number], H: number) {
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, half = (x1 - x0) / 2, ring = (r: number, h: number, cut = 0.16) => ([[-1, -1, 0, 1], [-1, -1, 1, 0], [1, -1, -1, 0], [1, -1, 0, 1], [1, 1, 0, -1], [1, 1, -1, 0], [-1, 1, 1, 0], [-1, 1, 0, -1]] as const).map(([a, b, i, j]): P3 => [cx + a * r + i * cut, h, cz + b * r + j * cut]);
  const lathe = (stuff: 'carved' | 'bronze' | 'glaze', rows: readonly (readonly [number, number])[], tone: Tone) => m.loft(stuff, rows.map(([r, h]) => ring(half + r, h)), tone, { round: true });
  lathe('carved', [[0.34, 0], [0.34, 0.5], [0.28, 0.58], [0.31, 0.7], [0.28, 0.82], [0.16, 0.92], [0.12, 1]], ROSE);
  lathe('bronze', [[0.12, 1], [0.17, 1.04], [0.17, 1.1], [0.12, 1.14]], GOLD);
  const top = H - 2.1;
  for (let k = 0, h = 1.14; h < top - 0.01; k++) { const to = Math.min(top, h + 2.15); lathe('carved', [[0.05, h], [0.09, h + 0.03], [0.09, to - 0.03], [0.05, to]], dim(IVORY, 0.92 + 0.14 * dice(k, x0, z0))); h = to; }
  lathe('bronze', [[0.09, top], [0.17, top + 0.05], [0.17, top + 0.13], [0.09, top + 0.18]], GOLD);
  lathe('glaze', [[0.1, top + 0.18], [0.1, top + 0.6]], LAPIS);
  lathe('bronze', [[0.1, top + 0.6], [0.15, top + 0.64], [0.15, top + 0.7], [0.1, top + 0.74]], GOLD);
  lathe('carved', [[0.08, top + 0.74], [0.14, top + 1.1], [0.3, top + 1.45], [0.52, top + 1.66], [0.56, top + 1.7], [0.56, top + 1.84], [0.36, top + 1.86], [0.36, H]], CREAM);
  for (const [i, k] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    const face: Face = (s, t, o) => [cx + i * (half + 0.09 + o) + k * s, t, cz + k * (half + 0.09 + o) + i * s], out = lookOf(face);
    // Leaves round its head, and a rod of lapis in gold down each side.
    run(5, (q) => { const c = (q - 2) * 0.42, up = (a: number, t: number, o: number) => face(c + a * 0.19, top + 0.76 + t, o); for (const e of [-1, 1]) { m.flat('bronze', [up(0, 0, 0.04), up(e, 0.1, 0.01), up(e, 0.5, 0.12), up(0, 0.56, 0.2)], out, dim(GOLD, e < 0 ? 0.8 : 1.05)); m.flat('bronze', [up(0, 0.56, 0.2), up(e, 0.5, 0.12), up(e * 0.4, 0.8, 0.38), up(0, 0.86, 0.46)], out, dim(GOLD, e < 0 ? 0.95 : 1.2)); } });
    const lo = 1.6, hi = top - 0.4;
    for (const [a, b, stuff, o, tone] of [[-0.62, 0.62, 'carved', 0.02, mix(SKY, IVORY, 0.4)], [-0.2, 0.2, 'glaze', 0.05, LAPIS]] as const) m.stone(face, a, b, lo + (stuff === 'glaze' ? 0.3 : 0), hi - (stuff === 'glaze' ? 0.3 : 0), { stuff, proud: o, bevel: 0.01, tone });
    for (const a of [-0.68, 0.62]) m.stone(face, a, a + 0.06, lo, hi, { stuff: 'bronze', proud: 0.05, bevel: 0.02, tone: GOLD });
    for (const t of [lo - 0.06, hi]) m.stone(face, -0.68, 0.68, t, t + 0.06, { stuff: 'bronze', proud: 0.05, bevel: 0.02, tone: GOLD });
    run(5, (q) => sun(m, face, 0, lo + 0.85 + (q * (hi - lo - 1.7)) / 4, 0.07, 0.17, 8, { proud: 0.085 }));
  }
}

/** What stands on a room: walls, floor and ceiling. */
function room(m: Mason, name: RoomName, seed: number) {
  const r: Room = ROOMS[name], { x: [x0, x1], z: [z0, z1], h } = r;
  const hole = (x: number, z: number) => { let q = 0; while (q < h && !solid(x, q, z)) q++; return q; };
  const west = name !== 'court', panes = (s: number, at: readonly number[]) => (at.some((a) => Math.abs(a - s) < 1.2) ? 'window' as const : 'panel' as const);
  dress(m, { face: (s, t, o) => [x0 + o, t, z0 + s], long: z1 - z0, h, seed, open: (s) => hole(x0 - 1, z0 + s), fill: (s) => panes(s, west && name !== 'hand' ? (name === 'first' ? [1.7, 8.3] : [1.7, 5, 8.3]) : []) });
  dress(m, { face: (s, t, o) => [x1 - o, t, z0 + s], long: z1 - z0, h, seed: seed + 100, open: (s) => hole(x1, z0 + s), fill: (s) => panes(s, name === 'first' || name === 'last' ? [1.7, 5, 8.3] : []) });
  dress(m, { face: (s, t, o) => [x0 + s, t, z0 + o], long: x1 - x0, h, seed: seed + 200, open: (s) => hole(x0 + s, z0 - 1) });
  dress(m, { face: (s, t, o) => [x0 + s, t, z1 - o], long: x1 - x0, h, seed: seed + 300, open: (s) => hole(x0 + s, z1) });
  theFloor(m, r);
  theCeiling(m, r, name === 'court' ? { x: SHAFT.at.x, z: SHAFT.at.z, r: 1.7 } : undefined);
  for (const p of PIERS) if (p.room === name) {
    if (name === 'court') { pier(m, p.x, p.z, h); continue; }
    const [a, b] = p.x, [c, d] = p.z, none = () => 0;
    dress(m, { face: (s, t, o) => [a - o, t, c + s], long: d - c, h, seed: seed + 400, open: none });
    dress(m, { face: (s, t, o) => [b + o, t, c + s], long: d - c, h, seed: seed + 500, open: none });
    dress(m, { face: (s, t, o) => [a + s, t, c - o], long: b - a, h, seed: seed + 600, open: none });
    dress(m, { face: (s, t, o) => [a + s, t, d + o], long: b - a, h, seed: seed + 700, open: none });
  }
}
/** Sunlight down from a window: how far in its foot falls. */
function shaft(m: Mason, face: Face, c: number, reach: number) {
  const round = (u: number) => Array.from({ length: 16 }, (_, q): P3 => { const a = (q / 16) * Math.PI * 2; return face(c + Math.cos(a) * 0.75 * (1 + 0.35 * u), 3.75 + Math.sin(a) * 1.35 * (1 + 0.15 * u) - 3.7 * u, 0.1 + reach * u); });
  const cuts = [0, 0.12, 0.45, 0.8, 1];
  m.loft('shaft', cuts.map(round), (r) => { const k = [0.5, 0.46, 0.3, 0.12, 0][r]; return [k, k, k]; }, { round: true, soft: true });
}

const EAVES: Section = [[0, 0], [0.1, 0.04], [0.1, 0.14], [0.12, 0.3], [0.3, 0.42], [0.34, 0.6], [0.46, 0.72], [0.48, 0.96], [0.44, 1.02]];
/** The ways through the walls, by x and z: whoever stands at either end sees their sides. */
const WAYS = [[-1, 2, 13, 14], [-1, 2, 1, 3], [12, 14, -9, -6], [-1, 2, -11, -9], [-1, 2, -29, -27], [-1, 2, -37, -36]] as const;
const inWay = (x: number, h: number, z: number) => h <= 4 && WAYS.some(([x0, x1, z0, z1]) => x >= x0 && x <= x1 && z >= z0 && z <= z1);
const dressPlan = (m: Mason, not: typeof skip, edge?: (x: number, h: number, z: number) => Section | null) => layPlan(m, { plan: mirrorPlan(), block: BLOCK_ID.tidestone, ground: GROUND, skip: not, stuff: 'carved', edge, tone: (at, [, j]) => dim(j > 0 ? mix(IVORY, SLATE, 0.35) : at[1] < 0 ? mix(IVORY, ROSE, 0.6) : IVORY, 0.72) }); // the sun burns white stone out
/** Out of doors: ashlar, eaves along every roof, the porch's columns and its gable, and frames round the two ways in. */
function outside(m: Mason) {
  const eaves = (x: number, h: number, z: number) => (h > 3 && !solid(x, h + 1, z) ? EAVES : null);
  dressPlan(m, (...f) => skip(...f) || inWay(f[0], f[1], f[2]), eaves);
  const front: Face = (s, t, o) => [s, t, 14 + o], back: Face = (s, t, o) => [s, t, -37 - o];
  frameOn(m, 'carved', front, -1, 2, 4, FRAME, CREAM);
  frameOn(m, 'carved', back, -1, 2, 4, FRAME, CREAM);
  sun(m, front, 0.5, 4.75, 0.34, 0.95, 11, { half: true, proud: 0.12 });
  for (const x of PORCH) pier(m, [x, x + 2], [15, 17], 6);
  // Its windows from without, dark but for the sky in them.
  for (const [x, i, at] of [[-7, -1, WEST.first], [8, 1, [4.7, 8, 11.3]], [-12, -1, WEST.long], [-6, -1, [-34.3, -31]], [7, 1, [-34.3, -31]]] as const) for (const z of at) window(m, (s, t, o) => [x + i * o, t, z + s], 0, 1.7, 2.2, 5.1, z, 0.22);
  // The gable: a low three-cornered front on the porch's roof, with the sun in it.
  const g: Face = (s, t, o) => [0.5 + s, 7 + t, 17.55 + o], w = 6.7, up = 2.5;
  m.flat('carved', [g(-w, 0, 0), g(w, 0, 0), g(0, up, 0)], [0, 0, 1], dim(mix(SKY, IVORY, 0.35), 0.7));
  m.flat('carved', [g(-w, 0, -0.5), g(w, 0, -0.5), g(0, up, -0.5)], [0, 0, -1], IVORY);
  const rake = [[-0.5, 0], [0.32, 0], [0.38, 0.12], [0.36, 0.26], [-0.5, 0.3]] as const;
  for (const e of [-1, 1]) m.loft('carved', [[w + 0.35, -0.05], [w / 2, up / 2 + 0.03], [0, up + 0.1]].map(([s, t]) => rake.map(([o, q]) => g(e * s, t + q, o))), dim(IVORY, 0.75), { inside: () => g(e * w * 0.5, up * 0.5 + 0.1, -0.1) });
  moulding(m, 'carved', g, -w - 0.2, w + 0.2, 0, [[-0.4, 0], [0.3, 0], [0.34, 0.12], [0.2, 0.2], [0, 0.2]], dim(IVORY, 0.75));
  sun(m, g, 0, 0.55, 0.5, 1.6, 15, { half: true, proud: 0.08 });
}

/** A door's one leaf, its foot at 0 and its middle at 0: dark blue in a gold frame, with a sun that fills it and studs along its edges. */
export function mirrorDoor(width: number, height: number): Mason {
  const m = new Mason(), w = width / 2 + 0.05;
  for (const e of [1, -1]) {
    const f: Face = (s, t, o) => [s * e, t, e * (0.2 + o)], out = lookOf(f), mid = height * 0.5;
    m.stone(f, -w, w, 0, height, { stuff: 'glaze', proud: 0.01, bevel: 0.01, tone: LAPIS });
    for (const [a, b, c, d] of [[-w, w, 0, 0.3], [-w, w, height - 0.3, height], [-w, -w + 0.26, 0.3, height - 0.3], [w - 0.26, w, 0.3, height - 0.3]] as const) m.stone(f, a, b, c, d, { stuff: 'bronze', proud: 0.07, bevel: 0.04, tone: GOLD });
    for (const s of [-w + 0.13, w - 0.13]) run(9, (k) => { const t = 0.15 + (k * (height - 0.3)) / 8; m.flat('bronze', Array.from({ length: 8 }, (_, q) => f(s + Math.cos((q / 8) * Math.PI * 2) * 0.06, t + Math.sin((q / 8) * Math.PI * 2) * 0.06, 0.09)), out, dim(GOLD, 1.2)); });
    sun(m, f, 0, mid, 0.46, 1.22, 16, { proud: 0.05 });
    m.flat('bronze', Array.from({ length: 24 }, (_, q) => f(Math.cos((q / 24) * Math.PI * 2) * 0.24, mid + Math.sin((q / 24) * Math.PI * 2) * 0.24, 0.075)), out, dim(GOLD, 1.25));
    for (const q of [-1, 1]) for (const c of [-1, 0, 1]) sun(m, f, c * w * 0.52, mid + q * (height / 2 - 0.62), 0.07, 0.2, 8, { proud: 0.03 });
    m.stone(f, -0.02, 0.02, 0.3, mid - 1.25, { stuff: 'bronze', proud: 0.03, bevel: 0.01, tone: dim(GOLD, 0.5) });
    m.stone(f, -0.02, 0.02, mid + 1.25, height - 0.3, { stuff: 'bronze', proud: 0.03, bevel: 0.01, tone: dim(GOLD, 0.5) });
  }
  return m;
}
/** A standing mirror's foot, up to where its ring turns. */
export function mirrorStand(): Mason {
  const m = new Mason(), o: P3 = [0, 0, 0];
  m.turned('carved', o, [[0.6, 0.02], [0.6, 0.14], [0.55, 0.18], [0.57, 0.25], [0.5, 0.3], [0.36, 0.33], [0.26, 0.42], [0.21, 0.56], [0.2, 0.62]], CREAM, { sides: 32 });
  m.turned('carved', o, [[0.2, 0.36], [0.19, 0.72]], IVORY, { flutes: 12, cut: 1 });
  m.turned('bronze', o, [[0.21, 0.68], [0.27, 0.72], [0.27, 0.77], [0.2, 0.8], [0.12, 0.84], [0.1, 0.9], [0.02, 0.92]], GOLD, { sides: 24 });
  run(8, (k) => { const a = (k / 8) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a), p = (w: number, h: number, r: number): P3 => [s * r + c * w, h, c * r - s * w]; for (const e of [-1, 1]) m.flat('bronze', [p(0, 0.31, 0.5), p(e * 0.12, 0.33, 0.4), p(e * 0.08, 0.52, 0.25), p(0, 0.6, 0.25)], [s, 0.6, c], dim(GOLD, e < 0 ? 0.8 : 1.1)); });
  return m;
}
/** Its ring, round the x axis: a rolled rim of beads, eight long rays and eight short. */
export function mirrorRing(): Mason {
  const m = new Mason(), n = 48, p = (a: number, r: number, x: number): P3 => [x, Math.cos(a) * r, Math.sin(a) * r];
  const rim = [[0.555, 0.03], [0.565, 0.07], [0.6, 0.085], [0.62, 0.07], [0.65, 0.09], [0.69, 0.08], [0.71, 0.04], [0.71, -0.04], [0.69, -0.08], [0.65, -0.09], [0.62, -0.07], [0.6, -0.085], [0.565, -0.07], [0.555, -0.03]] as const;
  m.loft('bronze', Array.from({ length: n + 1 }, (_, k) => rim.map(([r, x]) => p((k / n) * Math.PI * 2, r, x))), (_r, k) => dim(GOLD, k % 2 ? 0.86 : 1.05), { round: true });
  run(16, (k) => {
    const a = (k / 16) * Math.PI * 2, long = k % 2 ? 0.84 : 0.98, w = k % 2 ? 0.07 : 0.1;
    // None at its foot, where it stands on its pin.
    if (Math.cos(a) < -0.8) return;
    for (const x of [-1, 1]) for (const e of [-1, 1]) m.flat('bronze', [p(a + e * w, 0.7, 0), p(a, 0.69, x * 0.06), p(a, long, 0)], [x, 0, 0], dim(GOLD, e < 0 ? 0.85 : 1.2));
  });
  return m;
}

const DAY: Tone = [0.62, 0.52, 0.34], CYAN: Tone = [0.12, 0.4, 0.5], VIOLET: Tone = [0.5, 0.3, 0.95];
const LAMPS: readonly Lamp[] = [
  { at: [LENS.at.x + 0.6, LENS.at.h, LENS.at.z], color: [1, 0.76, 0.4], reach: 9 },
  ...([[-5, 4.7], [-5, 11.3], [6, 4.7], [6, 8], [6, 11.3], [-10, -7.3], [-10, -4], [-10, -0.7], [-4, -34.3], [-4, -31], [5, -34.3], [5, -31]] as const).map(([x, z]) => ({ at: [x, 3.7, z] as P3, color: DAY, reach: 10 })),
  // What the walls throw back into the long room's far end.
  { at: [9.4, 4.6, -3.5], color: [0.5, 0.46, 0.4], reach: 9 },
  { at: [16.5, 3, -6.5], color: [0.45, 0.42, 0.36], reach: 7 },
  { at: [0.5, 2.5, 14.5], color: [0.7, 0.75, 0.8], reach: 12 },
  ...([[-9.6, -0.6], [9.6, -8.2], [5.4, 4], [14.6, -5.4], [-4.2, -30.8]] as const).map(([x, z]) => ({ at: [x, 0.7, z] as P3, color: CYAN, reach: 6 })),
];
export const MIRROR_LIGHT: Light = { lamps: LAMPS, solid, sky: 8 };
/** The court's own: what comes down through its roof, and the two lamps in its corners. */
export const COURT_LIGHT: Light = { lamps: [{ at: [SHAFT.at.x, 9.5, SHAFT.at.z], color: [1.5, 1.2, 0.75], reach: 18 }, { at: [SHAFT.at.x, 1.2, SHAFT.at.z], color: [1.1, 0.86, 0.5], reach: 15 }, ...([[-10.2, -13], [10.8, -26]] as const).map(([x, z]) => ({ at: [x, 0.7, z] as P3, color: VIOLET, reach: 7 }))], solid, sky: 14 };

/** The sides of every way through a wall. */
export function mirrorWays(): Mason {
  const m = new Mason();
  dressPlan(m, (...f) => skip(...f) || !inWay(f[0], f[1], f[2]));
  return m;
}
/** The shrine from without. */
export function mirrorFront(): Mason {
  const m = new Mason();
  outside(m);
  return m;
}
/** One of its rooms, each made by itself, so that one behind a shut door need not be drawn (scene.tsx). */
export function mirrorRoom(name: RoomName): Mason {
  const m = new Mason(), { x: [x0, x1], z: [z0, z1] } = ROOMS[name];
  room(m, name, Object.keys(ROOMS).indexOf(name) * 1000);
  for (const { at } of Object.values(MIRRORS)) if (at.x > x0 && at.x < x1 && at.z > z0 && at.z < z1) star(m, at.x, at.z, 1.05);
  if (name === 'last') star(m, 0.5, -33.5, 1.5, 12);
  if (name === 'court') star(m, SHAFT.at.x, SHAFT.at.z, 3.4, 16);
  if (name === 'first' || name === 'long') for (const z of WEST[name]) shaft(m, (s, t, o) => [x0 + o, t, z + s], 0, 5);
  return m;
}
/** Which of its rooms a local point is in, or none. */
export const mirrorRoomAt = (x: number, z: number) => (Object.keys(ROOMS) as RoomName[]).find((n) => x > ROOMS[n].x[0] - 1.01 && x < ROOMS[n].x[1] + 1.01 && z > ROOMS[n].z[0] - 1 && z < ROOMS[n].z[1] + 1) ?? null;
