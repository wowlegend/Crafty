// hall.ts — the Sunken Bell's stone as it is seen: a drowned temple of pale sandstone under a ribbed vault, eight fluted columns
// round the great bell, its lower half green where the sea has stood. It is laid over the rooms' blocks (plan.ts), which stay
// what is stood on, by the masons every mission shares (halls/mason.ts). Pure: a worker makes it.
import { BLOCK_ID } from '../../world/blockIds.js';
import { Mason, courses, dice, dim, layPlan, lerp3, solidIn, type Face, type Lamp, type Light, type P3, type Side, type Tone } from '../halls/mason.ts';
import { HALL_Z, HIGH, LAND_H, MID, bellPlan } from './plan.ts';

/** The hall's middle, half its width between two straight walls, and how far off the slanted ones stand (u + v on them). */
const C = { x: 0.5, z: HALL_Z + 0.5 }, A = 9.5, SLANT = 13, FLAT = SLANT - A;
/** Where the vault springs from the walls, and how far it rises to its boss. */
const SPRING = 13.6, RISE = 3.1;
/** The eight corners, round from the north-east by the east. */
const CORNERS: readonly (readonly [number, number])[] = [[A, -FLAT], [A, FLAT], [FLAT, A], [-FLAT, A], [-A, FLAT], [-A, -FLAT], [-FLAT, -A], [FLAT, -A]];
const corner = (k: number, h: number, r = 1): P3 => { const [u, v] = CORNERS[(k + 8) % 8]; return [C.x + u * r, h, C.z + v * r]; };

const SAND: Tone = [1.12, 0.88, 0.58], PALE: Tone = [1.16, 1, 0.76], ALGAE: Tone = [0.42, 0.66, 0.46], DEEP: Tone = [0.24, 0.5, 0.46], BRONZE: Tone = [0.85, 0.62, 0.32], LAPIS: Tone = [0.1, 0.42, 0.6], SHELL: Tone = [0.95, 0.93, 0.86];
const mix = (a: Tone, b: Tone, k: number): Tone => { const q = Math.max(0, Math.min(1, k)); return [a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q, a[2] + (b[2] - a[2]) * q]; };
const wave = (x: number, z: number) => 0.8 * Math.sin(x * 0.7 + z * 0.31) + 0.5 * Math.sin(z * 0.9 - x * 0.23);
/** Pale above the high water, and under it as green as whatever stands in the sea, in runs that hang down from the mark. */
const stained = ([x, h, z]: P3, base: Tone = SAND): Tone => {
  if (h > LAND_H - 2) return base;
  const under = HIGH + 0.5 + 0.5 * wave(x, z) - h;
  return mix(mix(base, ALGAE, 0.62 * Math.max(0, Math.min(1, under / 1.6)) * (0.7 + 0.3 * dice(x, z, h))), DEEP, 0.3 * Math.max(0, Math.min(1, under / 9)));
};

const inHall = (x: number, h: number, z: number) => Math.abs(x - C.x) <= A + 0.01 && Math.abs(z - C.z) <= A + 0.01 && h >= 0 && h <= 17.01;
/** What the hall's own walls, vault and paving stand in front of. */
const skip = (x: number, h: number, z: number, [, j]: Side) => {
  if (!inHall(x, h, z)) return false;
  const u = Math.abs(x - C.x), v = Math.abs(z - C.z);
  if (j < 0) return h > 16;
  if (j > 0) return h === 0;
  return u + v > SLANT - 0.01 || h > SPRING + 1.4;
};

/** The vault over a point `r` of the way out to the walls, between corner k and the next. */
const vault = (k: number, s: number, r: number): P3 => { const a = lerp3(corner(k, 0), corner(k + 1, 0), s); return [C.x + (a[0] - C.x) * r, SPRING + RISE * Math.max(0, 1 - r ** 2.1) ** 0.62, C.z + (a[2] - C.z) * r]; };
const RINGS = [1, 0.94, 0.86, 0.77, 0.67, 0.56, 0.44, 0.32, 0.2, 0.1];

function theVault(m: Mason) {
  for (let k = 0; k < 8; k++) {
    const wide = Math.hypot(CORNERS[(k + 1) % 8][0] - CORNERS[k][0], CORNERS[(k + 1) % 8][1] - CORNERS[k][1]);
    for (let r = 1; r < RINGS.length; r++) {
      const n = Math.max(1, Math.round((wide * RINGS[r - 1]) / 1.05)), a = RINGS[r - 1], b = RINGS[r];
      const face: Face = (s, t, o) => { const p = vault(k, s, t), q = Math.hypot(p[0] - C.x, p[2] - C.z, p[1] - 8); return [p[0] - ((p[0] - C.x) / q) * o, p[1] - ((p[1] - 8) / q) * o, p[2] - ((p[2] - C.z) / q) * o]; };
      for (let c = 0; c < n; c++) {
        const s0 = c / n, s1 = (c + 1) / n, corners = [[s0, a], [s1, a], [s1, b], [s0, b]] as const, tone = dim(mix(PALE, [0.8, 0.86, 0.9], 0.35), 0.88 + 0.2 * dice(k, r, c));
        const inner = corners.map(([s, t]) => face(s + ((s0 + s1) / 2 - s) * (0.07 / (1 / n)) * 0.6, t + ((a + b) / 2 - t) * 0.12, 0.05)), outer = corners.map(([s, t]) => face(s, t, 0));
        const out: P3 = [C.x - inner[0][0], 6 - inner[0][1], C.z - inner[0][2]];
        m.flat('wall', inner, out, tone);
        for (let e = 0; e < 4; e++) { const f = (e + 1) % 4; m.flat('wall', [outer[e], outer[f], inner[f], inner[e]], out, dim(tone, 0.86)); }
      }
    }
    // Its rib, from the column's head to the boss.
    const rings = Array.from({ length: 13 }, (_, q) => {
      const r = 0.965 - (q / 12) * 0.86, p = vault(k, 0, r), x = p[0] - C.x, z = p[2] - C.z, l = Math.hypot(x, z), side: P3 = [-z / l, 0, x / l];
      const e = vault(k, 0, r - 0.02), t: P3 = [e[0] - p[0], e[1] - p[1], e[2] - p[2]], tl = Math.hypot(...t), down: P3 = [side[1] * t[2] - side[2] * t[1], side[2] * t[0] - side[0] * t[2], side[0] * t[1] - side[1] * t[0]], sign = down[1] > 0 ? -1 : 1;
      return ([[-0.24, -0.1], [-0.24, 0.14], [-0.15, 0.2], [-0.12, 0.34], [0.12, 0.34], [0.15, 0.2], [0.24, 0.14], [0.24, -0.1]] as const).map(([a, o]): P3 => [p[0] + side[0] * a + (down[0] / tl) * sign * o, p[1] + (down[1] / tl) * sign * o, p[2] + side[2] * a + (down[2] / tl) * sign * o]);
    });
    m.loft('carved', rings, (r) => dim(PALE, r % 2 ? 1.04 : 0.94));
  }
  m.turned('carved', [C.x, 16.05, C.z], [[0.3, 0], [0.75, 0.04], [0.9, 0.16], [0.86, 0.3], [1.15, 0.42], [1.2, 0.56], [1.05, 0.66], [1.05, 0.95]], PALE, { sides: 24 });
}

/** The slanted walls, whose blocks are steps, and the bands that mark where the water is called to. */
function theWalls(m: Mason) {
  for (const k of [1, 3, 5, 7]) {
    const a = corner(k, 0), b = corner(k + 1, 0), long = Math.hypot(b[0] - a[0], b[2] - a[2]), d: P3 = [(b[0] - a[0]) / long, 0, (b[2] - a[2]) / long], n: P3 = [-d[2], 0, d[0]], into = n[0] * (C.x - a[0]) + n[2] * (C.z - a[2]) > 0 ? 1 : -1;
    const face: Face = (s, t, o) => [a[0] + d[0] * s + n[0] * into * (o + 0.04), t, a[2] + d[2] * s + n[2] * into * (o + 0.04)];
    courses(m, face, 0, long, 0, SPRING + 0.6, (p) => stained(p), { seed: k * 101, long: 1.7 });
  }
  const band = [[0, -0.16], [0.07, -0.16], [0.07, -0.06], [0.13, -0.02], [0.13, 0.1], [0.05, 0.18], [0, 0.2]] as const;
  const solid = solidIn({ plan: bellPlan(), ground: LAND_H });
  for (const [h, r] of [[MID, 1], [HIGH, 1], [SPRING - 0.1, 1.7]] as const) for (let k = 0; k < 8; k++) {
    const a = corner(k, h), b = corner(k + 1, h), long = Math.hypot(b[0] - a[0], b[2] - a[2]), d: P3 = [(b[0] - a[0]) / long, 0, (b[2] - a[2]) / long], cells = Math.round(long * 2);
    const mid: P3 = [(a[0] + b[0]) / 2 - C.x, 0, (a[2] + b[2]) / 2 - C.z], ml = Math.hypot(mid[0], mid[2]), n: P3 = [-mid[0] / ml, 0, -mid[2] / ml];
    for (let q = 0; q < cells; q++) {
      const at = (s: number): P3 => [a[0] + d[0] * s, h, a[2] + d[2] * s], s0 = (q / cells) * long, s1 = ((q + 1) / cells) * long, p = at((s0 + s1) / 2);
      // Not across a doorway, and not where a floor meets the wall.
      if (!solid(Math.floor(p[0] - n[0] * 0.6), Math.floor(h + 0.05), Math.floor(p[2] - n[2] * 0.6)) || solid(Math.floor(p[0] + n[0] * 0.4), Math.floor(h - 0.5), Math.floor(p[2] + n[2] * 0.4))) continue;
      m.loft('carved', [s0, s1].map((s) => band.map(([o, up]): P3 => { const e = at(s); return [e[0] + n[0] * o * r, h + up * r, e[2] + n[2] * o * r]; })), dim(stained([p[0], h, p[2]], PALE), 0.95 + 0.1 * dice(k, q, h)), { inside: () => [p[0] - n[0], h, p[2] - n[2]] });
    }
  }
}

/** What stands on a wall between two corners: a face with its foot in the wall's middle, metres along, up and out. */
function wallFace(k: number, off = 0.05): Face {
  const a = corner(k, 0), b = corner(k + 1, 0), long = Math.hypot(b[0] - a[0], b[2] - a[2]), d: P3 = [(b[0] - a[0]) / long, 0, (b[2] - a[2]) / long], mid = lerp3(a, b, 0.5), l = Math.hypot(C.x - mid[0], C.z - mid[2]), n: P3 = [(C.x - mid[0]) / l, 0, (C.z - mid[2]) / l];
  return (s, t, o) => [mid[0] + d[0] * s + n[0] * (o + off), t, mid[2] + d[2] * s + n[2] * (o + off)];
}
/** A round-headed frame on a wall: `w` wide inside and `top` high from `foot`, its section [out from the opening, out of the wall]. */
function archOn(m: Mason, face: Face, w: number, foot: number, top: number, section: readonly (readonly [number, number])[], tone: (at: P3) => Tone, stones = 0) {
  const r = w / 2, spring = top - r, path: [number, number, number, number][] = [[-r, foot, -1, 0], ...Array.from({ length: 4 }, (_, k): [number, number, number, number] => [-r, foot + ((spring - foot) * (k + 1)) / 4, -1, 0]), ...Array.from({ length: 17 }, (_, k): [number, number, number, number] => { const a = Math.PI * (1 - k / 16); return [r * Math.cos(a), spring + r * Math.sin(a), Math.cos(a), Math.sin(a)]; }), ...Array.from({ length: 4 }, (_, k): [number, number, number, number] => [r, spring - ((spring - foot) * (k + 1)) / 4, 1, 0])];
  const ring = ([x, y, a, b]: readonly number[]) => section.map(([o, z]) => face(x + a * o, y + b * o, z));
  for (let k = 1; k < path.length; k++) { const p = path[k], at = face(p[0], p[1], 0); m.loft('carved', [ring(path[k - 1]), ring(p)], dim(tone(at), stones && k % stones === 0 ? 0.88 : 1), { inside: () => face(p[0] * 0.98 + p[2] * section[1][0] * 0.5, p[1] + p[3] * section[1][0] * 0.5, -0.5) }); }
}
const FRAME = [[0, -0.05], [0, 0.16], [0.07, 0.22], [0.16, 0.22], [0.2, 0.14], [0.3, 0.14], [0.36, 0.2], [0.44, 0.2], [0.5, 0.1], [0.5, -0.05]] as const;

/** Sea-glass windows high in the slanted walls, a wave and a sun in each, and great blind arches on the straight ones. */
function theWindows(m: Mason) {
  for (const k of [1, 3, 5, 7]) {
    const face = wallFace(k, 0.12), w = 3.2, foot = 10.75, top = 13.35, r = w / 2, spring = top - r;
    archOn(m, face, w, foot, top, FRAME, (p) => stained(p, PALE));
    m.loft('carved', [-r - 0.6, r + 0.6].map((s) => [[-0.05, foot - 0.22], [0.26, foot - 0.22], [0.3, foot - 0.1], [0.3, foot], [-0.05, foot + 0.02]].map(([o, h]) => face(s, h, o))), PALE, { inside: () => face(0, foot - 0.1, -0.5) });
    // The glass, in leaded pieces: rows that follow a wave, and rays round a low sun.
    const nx = 14, ny = 11, sun = [0.35 * (k % 4 === 1 ? 1 : -1), foot + 1.35];
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const at = (a: number, b: number): [number, number] => { const s = -r + (w * a) / nx, t = foot + ((top - foot) * b) / ny + (b > 0 && b < ny ? 0.1 * Math.sin(s * 3.1 + b * 0.8 + k) : 0); return [s, t]; };
      const cap = ([s, t]: [number, number]): [number, number] => { const lim = Math.abs(s) >= r ? spring : spring + Math.sqrt(Math.max(0, r * r - s * s)); return [s, Math.min(t, lim)]; };
      const q = ([[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]] as const).map(([a, b]) => cap(at(a, b))), mid = [(q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2];
      if (q[3][1] - q[0][1] < 0.03 && q[2][1] - q[1][1] < 0.03) continue;
      const d = Math.hypot(mid[0] - sun[0], mid[1] - sun[1]), high = (mid[1] - foot) / (top - foot), ray = Math.floor((Math.atan2(mid[1] - sun[1], mid[0] - sun[0]) / Math.PI) * 9 + 20) % 2;
      const tone: Tone = d < 0.42 ? [1.6, 1.15, 0.45] : high < 0.42 + 0.06 * Math.sin(mid[0] * 4) ? mix([0.01, 0.16, 0.34], [0.03, 0.42, 0.42], dice(i, j, k)) : ray ? mix([0.55, 0.8, 0.7], [0.95, 0.85, 0.5], dice(i, j, 3)) : mix([0.05, 0.4, 0.62], [0.16, 0.6, 0.72], dice(i, j, 4));
      const inner = q.map(([s, t]) => face(s + (mid[0] - s) * 0.09, t + (mid[1] - t) * 0.09, 0.03));
      m.flat('glass', inner, [face(0, 0, 1)[0] - face(0, 0, 0)[0], 0, face(0, 0, 1)[2] - face(0, 0, 0)[2]], dim(tone, 0.8 + 0.4 * dice(i, j, k, 7)));
      m.flat('bronze', q.map(([s, t]) => face(s, t, 0.015)), [face(0, 0, 1)[0] - face(0, 0, 0)[0], 0, face(0, 0, 1)[2] - face(0, 0, 0)[2]], [0.12, 0.12, 0.12]);
    }
  }
  for (const k of [2, 4, 6]) archOn(m, wallFace(k, 0.03), 5, k === 2 || k === 0 ? HIGH : k === 4 ? MID : 0, 13.1, [[0, -0.05], [0, 0.1], [0.08, 0.17], [0.3, 0.17], [0.36, 0.24], [0.48, 0.24], [0.54, 0.1], [0.54, -0.05]], (p) => stained(p, PALE), 2);
  archOn(m, wallFace(0, 0.03), 5, HIGH, 13.1, [[0, -0.05], [0, 0.1], [0.08, 0.17], [0.3, 0.17], [0.36, 0.24], [0.48, 0.24], [0.54, 0.1], [0.54, -0.05]], (p) => stained(p, PALE), 2);
}

/** A column at each corner, half in the wall: a stepped foot, a fluted shaft in drums, and a head of shells under the rib. */
function theColumns(m: Mason) {
  for (let k = 0; k < 8; k++) {
    const p = corner(k, 0, 0.985), drums: [number, number][] = [];
    for (let h = 1.05; h < 12.3; h += 1.88) { const top = Math.min(12.3, h + 1.88), r = (q: number) => 0.5 - 0.0065 * q; drums.push([r(h) - 0.03, h], [r(h), h + 0.03], ...[0.25, 0.5, 0.75].map((q): [number, number] => [r(h + (top - h) * q), h + (top - h) * q]), [r(top), top - 0.03], [r(top) - 0.03, top]); }
    const tone = (h: number) => stained([p[0], h, p[2]], PALE);
    m.turned('carved', p, [[0.86, 0], [0.86, 0.34], [0.8, 0.4], [0.74, 0.42], [0.76, 0.5], [0.76, 0.6], [0.7, 0.68], [0.6, 0.7], [0.64, 0.78], [0.62, 0.9], [0.52, 0.98], [0.5, 1.05]], tone(0.5), { sides: 20 });
    for (let d = 0; d < drums.length; d += 7) m.turned('carved', p, drums.slice(d, d + 7), (h) => dim(tone(h), 0.95 + 0.1 * dice(k, d)), { flutes: 13, cut: 0.6 });
    m.turned('carved', p, [[0.44, 12.3], [0.52, 12.34], [0.52, 12.46], [0.45, 12.52], [0.47, 12.7], [0.6, 13.02], [0.8, 13.28], [0.84, 13.3], [0.84, 13.52], [0.7, 13.6]], PALE, { sides: 20 });
    for (let q = 0; q < 10; q++) {
      // Shells, open upward, round its head.
      const a = (q / 10) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a);
      const fan = (w: number, h: number, o: number): P3 => [p[0] + s * (0.47 + o) + c * w, 12.56 + h, p[2] + c * (0.47 + o) - s * w];
      for (let e = -2; e < 2; e++) m.flat('carved', [fan(0, 0, 0.01), fan(e * 0.07, 0.42 - Math.abs(e) * 0.05, 0.26 + (e % 2 ? 0.03 : 0)), fan((e + 1) * 0.07, 0.42 - Math.abs(e + 1) * 0.05, 0.26 + (e % 2 ? 0 : 0.03))], [s, 0.2, c], dim(SHELL, e % 2 ? 1 : 0.86));
    }
  }
}

/** The light that falls in through the windows: down into the hall, wider as it goes. */
function theShafts(m: Mason) {
  for (const k of [1, 3, 5, 7]) {
    const face = wallFace(k, 0.14), mid = 12, at = (u: number) => Array.from({ length: 20 }, (_, q): P3 => { const a = (q / 20) * Math.PI * 2; return face(Math.cos(a) * 1.5 * (1 + 0.35 * u), mid + Math.sin(a) * 1.2 * (1 + 0.5 * u) - 12.4 * u, 0.1 + 9.4 * u); });
    const cuts = [0, 0.12, 0.28, 0.5, 0.75, 1];
    m.loft('shaft', cuts.map(at), (q) => { const u = cuts[q], w = Math.min(1, u / 0.1) * (1 - u) ** 1.2; return [w, w, w]; }, { round: true, soft: true });
  }
}

/** The floor round the bell: rings of wedge stones, a bronze line, and a band of glazed waves. */
function theFloor(m: Mason) {
  const inside = (u: number, v: number) => Math.abs(u) <= A && Math.abs(v) <= A && Math.abs(u) + Math.abs(v) <= SLANT + 0.6;
  const solid = solidIn({ plan: bellPlan(), ground: LAND_H });
  const wedge = (r0: number, r1: number, n: number, off: number, tone: (q: number) => Tone, stuff: 'floor' | 'bronze' | 'glaze' = 'floor', proud = 0.012) => {
    for (let q = 0; q < n; q++) {
      const a0 = ((q + off) / n) * Math.PI * 2, a1 = ((q + 1 + off) / n) * Math.PI * 2, mid = (r0 + r1) / 2, am = (a0 + a1) / 2, u = Math.sin(am) * mid, v = Math.cos(am) * mid;
      if (!inside(u, v) || solid(Math.floor(C.x + u), 0, Math.floor(C.z + v))) { if (!inside(Math.sin(am) * r0, Math.cos(am) * r0)) continue; }
      const steps = r0 < 3 || stuff !== 'floor' ? 3 : 1;
      for (let e = 0; e < steps; e++) {
        const f = (t: number) => a0 + ((a1 - a0) * t) / steps, face: Face = (s, t, o) => [C.x + Math.sin(s) * t, o, C.z + Math.cos(s) * t], b = 0.018 / mid;
        const pt = (s: number, t: number, o: number) => face(s, t, o), s0 = f(e) + (e === 0 ? b : 0), s1 = f(e + 1) - (e === steps - 1 ? b : 0), tn = tone(q);
        m.flat(stuff, [pt(s0, r0 + 0.018, proud), pt(s1, r0 + 0.018, proud), pt(s1, r1 - 0.018, proud), pt(s0, r1 - 0.018, proud)], [0, 1, 0], tn);
        for (const [x0, y0, x1, y1] of [[f(e), r0, s0, r0 + 0.018], [f(e), r1, s0, r1 - 0.018]] as const) m.flat(stuff, [pt(x0, y0, 0), pt(e === steps - 1 ? a1 : f(e + 1), y0, 0), pt(s1, y1, proud), pt(x1, y1, proud)], [0, 1, 0], dim(tn, 0.7));
        if (e === 0) m.flat(stuff, [pt(a0, r0, 0), pt(a0, r1, 0), pt(s0, r1 - 0.018, proud), pt(s0, r0 + 0.018, proud)], [0, 1, 0], dim(tn, 0.7));
        if (e === steps - 1) m.flat(stuff, [pt(a1, r0, 0), pt(a1, r1, 0), pt(s1, r1 - 0.018, proud), pt(s1, r0 + 0.018, proud)], [0, 1, 0], dim(tn, 0.7));
      }
    }
  };
  // Under it all a bed of dark mortar, seen where two rings' stones do not quite meet.
  m.flat('floor', CORNERS.map((_, k): P3 => corner(k, 0.002, 0.999)), [0, 1, 0], [0.3, 0.28, 0.22]);
  const stone = (r: number) => (q: number) => dim(mix(SAND, [0.7, 0.78, 0.74], 0.35), 0.84 + 0.28 * dice(q, r));
  wedge(0.02, 1.1, 8, 0, (q) => (q % 2 ? BRONZE : dim(BRONZE, 0.8)), 'bronze');
  wedge(1.1, 2.5, 12, 0.5, stone(1));
  wedge(2.5, 2.62, 24, 0, () => BRONZE, 'bronze', 0.02);
  // Waves in glazed tiles: a crest over a trough, eighteen times round.
  for (let r = 0; r < 4; r++) wedge(2.62 + r * 0.2, 2.82 + r * 0.2, 108, 0, (q) => { const w = (q % 6) / 6, crest = 0.5 + 0.5 * Math.sin(w * Math.PI * 2); return dim(crest * 4 > r + 0.4 ? LAPIS : crest * 4 > r - 0.6 ? SHELL : [0.18, 0.62, 0.62], 0.85 + 0.3 * dice(q, r)); }, 'glaze', 0.008);
  wedge(3.42, 3.54, 30, 0, () => BRONZE, 'bronze', 0.02);
  const out = [3.54, 4.7, 6.1, 7.5, 9, 10.4, 11.8];
  for (let r = 1; r < out.length; r++) wedge(out[r - 1], out[r], [0, 18, 24, 30, 34, 40, 44][r], r * 0.37, stone(r + 3));
}

/** Curved braces under the galleries, from the wall to their edge. */
function theBraces(m: Mason) {
  const brace = (x: number, z: number, dx: number, dz: number, reach: number, top: number) => {
    const rings = Array.from({ length: 9 }, (_, k) => {
      const a = (k / 8) * (Math.PI / 2), o = reach * (1 - Math.cos(a)), h = top - 2.3 * (1 - Math.sin(a)), t = 0.2 + 0.12 * Math.sin(a * 2), nx = Math.cos(a), ny = -Math.sin(a) * (2.3 / reach);
      const l = Math.hypot(nx, ny), at = (w: number, d: number): P3 => [x + dx * (o + (nx / l) * d) + dz * w, h + (ny / l) * d, z + dz * (o + (nx / l) * d) + dx * w];
      return [at(-0.19, -0.2), at(-0.19, t), at(-0.1, t + 0.08), at(0.1, t + 0.08), at(0.19, t), at(0.19, -0.2)];
    });
    m.loft('carved', rings, dim(stained([x, top - 1, z], PALE), 0.95));
  };
  for (const x of [-2.2, 0.5, 3.2]) brace(x, C.z + A, 0, -1, 2.6, HIGH - 1);
  for (const z of [C.z - 2.2, C.z + 0.5, C.z + 3]) brace(C.x + A, z, -1, 0, 2.4, HIGH - 1);
}

/** Weed and moss that hang from every edge the sea has left, and grow up from the floor. */
function theWeed(m: Mason) {
  const plan = bellPlan(), solid = solidIn({ plan, ground: LAND_H });
  const strand = (at: P3, long: number, seed: number, up = false) => {
    const n = Math.max(4, Math.round(long / 0.16)), a = dice(seed, 1) * 6.28, wide = 0.012 + 0.022 * dice(seed, 2), tip: Tone = dice(seed, 3) < 0.25 ? [0.62, 0.5, 0.2] : [0.36, 0.66, 0.22];
    const p = (k: number): P3 => { const u = k / n, sway = (0.05 + 0.1 * u) * (up ? 1.6 : 1); return [at[0] + Math.sin(a + u * 4 + seed) * sway, at[1] + (up ? 1 : -1) * long * u, at[2] + Math.cos(a * 1.7 + u * 3.3) * sway]; };
    for (let k = 0; k < n; k++) {
      const u = k / n, q = p(k), r = p(k + 1), w = wide * (up ? 1 - u * 0.6 : 0.6 + 0.6 * Math.sin(u * 3)), b = a + u * 2.2, s: P3 = [Math.cos(b) * w, 0, -Math.sin(b) * w], tone = dim(mix([0.12, 0.34, 0.16], tip, u), 0.85 + 0.3 * dice(seed, k)), out: P3 = [Math.sin(b), 0.35, Math.cos(b)];
      m.flat('green', [[q[0] - s[0], q[1], q[2] - s[2]], [q[0] + s[0], q[1], q[2] + s[2]], [r[0] + s[0] * 0.8, r[1], r[2] + s[2] * 0.8], [r[0] - s[0] * 0.8, r[1], r[2] - s[2] * 0.8]], out, tone);
      // Small leaves off it, by turns to each side.
      const g = b + (k % 2 ? 1.3 : -1.3), l = 0.06 + 0.07 * dice(seed, k, 5);
      m.flat('green', [q, [q[0] + Math.sin(g) * l + s[0], q[1] - (up ? -0.6 : 0.6) * l, q[2] + Math.cos(g) * l + s[2]], [q[0] + Math.sin(g) * l * 1.6, q[1] - (up ? -1.2 : 1.3) * l, q[2] + Math.cos(g) * l * 1.6]], out, dim(tone, 1.15));
    }
  };
  for (let h = 3; h < 13; h++) for (let z = plan.z0; z < 2; z++) for (let x = plan.x0; x < plan.x0 + plan.nx; x++) {
    if (!solid(x, h, z) || solid(x, h - 1, z) || planOver(solid, x, h, z)) continue;
    for (const [i, k] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      if (solid(x + i, h, z + k)) continue;
      for (let q = 0; q < 5; q++) if (dice(x, h, z, i, k, q) < 0.55) strand([x + 0.5 + i * 0.6 + k * (dice(x, z, q, 9) - 0.5), h + 0.06, z + 0.5 + k * 0.6 + i * (dice(x, z, q, 9) - 0.5)], 0.35 + 1.7 * dice(x, h, z, q, 11) ** 2.2, x * 71 + z * 13 + h * 5 + q);
    }
  }
  // Tall weed in the corners the bell's keeper never walks.
  for (const k of [1, 3, 5, 7]) for (let q = 0; q < 26; q++) {
    const s = dice(k, q, 1), p = lerp3(corner(k, 0), corner(k + 1, 0), 0.12 + 0.76 * s), l = 0.3 + 0.75 * dice(k, q, 2), at: P3 = [p[0] + ((C.x - p[0]) / 9.2) * l, 0, p[2] + ((C.z - p[2]) / 9.2) * l];
    if (!solid(Math.floor(at[0]), 0, Math.floor(at[2]))) strand(at, 0.5 + 1.8 * dice(k, q, 3), k * 97 + q, true);
  }
}
const planOver = (solid: (x: number, h: number, z: number) => boolean, x: number, h: number, z: number) => solid(x, h + 1, z) && solid(x, h + 2, z);

/** What of all this stops a body: the slanted walls, which hide steps of blocks, and the columns. [half sizes], [middle], turn. */
export const BELL_SOLIDS: readonly (readonly [half: P3, at: P3, turn: number])[] = [
  ...[1, 3, 5, 7].map((k) => { const a = corner(k, 0), b = corner(k + 1, 0), mid = lerp3(a, b, 0.5), l = Math.hypot(mid[0] - C.x, mid[2] - C.z), out = 0.3; return [[Math.hypot(b[0] - a[0], b[2] - a[2]) / 2, 8.5, out], [mid[0] + ((mid[0] - C.x) / l) * out, 8.5, mid[2] + ((mid[2] - C.z) / l) * out], Math.atan2(mid[0] - C.x, mid[2] - C.z)] as const; }),
  ...CORNERS.map((_, k) => [[0.36, 6.8, 0.36], corner(k, 6.8, 0.985), Math.PI / 8] as const),
];

/** Every light the scene hangs in these rooms (scene.tsx), and how far each is felt. */
const SEA: Tone = [0.12, 0.8, 0.7], AMBER: Tone = [1, 0.72, 0.36], BLUE: Tone = [0.25, 0.6, 1];
const lamp = (x: number, h: number, z: number, color: Tone, k: number, reach = 11): Lamp => ({ at: [x, h + 0.6, z], color: dim(color, k), reach });
export const LAMPS: readonly Lamp[] = [
  lamp(2.6, HIGH, HALL_Z + 8.2, SEA, 1.1), lamp(-6.4, 0, HALL_Z + 2, SEA, 1.1), lamp(6.4, 0, HALL_Z - 5.4, SEA, 1.1), lamp(-8.4, MID, HALL_Z + 2.4, SEA, 0.8), lamp(-12.8, MID, HALL_Z + 3.6, SEA, 0.9), lamp(-16.4, MID, HALL_Z - 11.4, BLUE, 1),
  lamp(14.4, 0, HALL_Z + 1.4, SEA, 0.9), lamp(-4.3, 0, HALL_Z - 13.8, SEA, 0.9), lamp(5.3, 0, HALL_Z - 13.8, SEA, 0.9), lamp(1.5, 15, -3.6, SEA, 0.8), lamp(-0.6, 11, -7.6, SEA, 0.8), ...[1, 3, 5, 7].map((k): Lamp => { const p = wallFace(k)(0, 12, 0.9); return { at: p, color: [0.78, 0.76, 0.56], reach: 15 }; }), lamp(17.5, HIGH, HALL_Z + 0.5, AMBER, 0.8), lamp(0.5, 0.4, HALL_Z - 15.5, AMBER, 0.9),
];
export const BELL_LIGHT: Light = { lamps: LAMPS, solid: solidIn({ plan: bellPlan(), ground: LAND_H }), sky: LAND_H - 1 };

/** The great bell in its own frame, its mouth at 0: old bronze, green where the sea lay on it and worn bright on every edge. */
export function greatBell(radius: number, height: number): Mason {
  const m = new Mason(), GREEN: Tone = [0.32, 0.74, 0.6], BRIGHT: Tone = [1.3, 0.86, 0.42], n = 64;
  const outline = [[0.86, 0.012], [0.985, 0], [1.02, 0.018], [1.02, 0.045], [0.965, 0.07], [0.945, 0.078], [0.955, 0.088], [0.94, 0.1], [0.9, 0.118], [0.845, 0.17], [0.8, 0.225], [0.815, 0.232], [0.815, 0.25], [0.8, 0.257], [0.775, 0.3], [0.735, 0.4], [0.705, 0.5], [0.69, 0.575], [0.71, 0.582], [0.71, 0.6], [0.695, 0.607], [0.695, 0.655], [0.71, 0.662], [0.71, 0.68], [0.69, 0.688], [0.68, 0.75], [0.645, 0.815], [0.575, 0.872], [0.46, 0.915], [0.32, 0.945], [0.2, 0.96], [0.2, 0.99], [0.24, 1], [0.16, 1.02], [0.02, 1.022]] as const;
  const patina = (r: number, k: number, edge: number): Tone => { const t = (k / n) * Math.PI * 2, old = 0.5 + 0.28 * Math.sin(t * 5 + r * 0.9) + 0.22 * Math.sin(t * 9 - r * 1.7); return mix(mix([0.62, 0.4, 0.2], GREEN, 0.35 + 0.75 * old), BRIGHT, edge); };
  const ring = ([r, h]: readonly [number, number]) => Array.from({ length: n }, (_, k): P3 => { const a = (k / n) * Math.PI * 2; return [Math.sin(a) * r * radius, h * height, Math.cos(a) * r * radius]; });
  const sharp = new Set([1, 2, 3, 11, 12, 18, 19, 22, 23, 31, 32]);
  m.loft('bronze', outline.map(ring), (r, k) => patina(r, k, sharp.has(r) ? 0.75 : 0), { round: true });
  m.loft('bronze', ([[0.86, 0.012], [0.8, 0.12], [0.7, 0.3], [0.64, 0.6], [0.55, 0.82], [0.02, 0.9]] as const).map(ring), [0.2, 0.26, 0.22], { round: true, inside: () => [0, 40, 0] });
  // Between its two lower bands, waves; between the upper, small shells; and four great fish leaping round its waist.
  const on = (a: number, h: number, o: number): P3 => { let r = 0.7; for (let q = 1; q < outline.length; q++) if (outline[q][1] >= h) { const p = outline[q - 1], e = outline[q]; r = p[0] + ((e[0] - p[0]) * (h - p[1])) / Math.max(1e-4, e[1] - p[1]); break; } return [Math.sin(a) * (r * radius + o), h * height, Math.cos(a) * (r * radius + o)]; };
  const relief = (a: number, h: number, w: number, tall: number, pts: readonly (readonly [number, number])[], tone: Tone, deep = 0.05) => {
    const put = (o: number, k = 1) => pts.map(([x, y]) => on(a + (x * w * k) / radius, h + (y * tall * k) / height, o)), out = on(a, h, 1), mid = on(a, h, 0), way: P3 = [out[0] - mid[0], 0, out[2] - mid[2]], top = put(deep, 0.86), foot = put(-0.02);
    for (let k = 1; k + 1 < top.length; k++) m.flat('bronze', [top[0], top[k], top[k + 1]], way, tone);
    for (let k = 0; k < top.length; k++) { const j = (k + 1) % top.length; m.flat('bronze', [foot[k], foot[j], top[j], top[k]], way, dim(tone, 0.7)); }
  };
  for (let k = 0; k < 20; k++) relief((k / 20) * Math.PI * 2, 0.15, 0.36, 0.2, [[-1, -0.6], [0.2, -0.7], [1, -0.5], [0.75, 0.1], [0.95, 0.7], [0.45, 0.95], [-0.1, 0.55], [-0.5, 0]], mix(BRIGHT, GREEN, 0.25 + 0.4 * dice(k, 1)));
  for (let k = 0; k < 24; k++) relief((k / 24) * Math.PI * 2, 0.632, 0.13, 0.12, [[0, -1], [0.7, -0.2], [1, 0.6], [0.5, 1], [0, 1.1], [-0.5, 1], [-1, 0.6], [-0.7, -0.2]], mix(BRIGHT, GREEN, 0.2 + 0.4 * dice(k, 2)), 0.04);
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + 0.4, tone = mix(BRIGHT, GREEN, 0.3);
    relief(a, 0.42, 0.72, 0.52, [[1, 0.35], [0.82, 0.62], [0.35, 0.8], [-0.2, 0.55], [-0.62, 0.05], [-0.7, -0.2], [-0.35, -0.12], [0.1, 0.1], [0.6, 0.12]], tone, 0.08);
    relief(a - 0.68 / radius, 0.37, 0.3, 0.34, [[0.35, 0.4], [-0.1, 0.55], [-1, 0.5], [-0.45, -0.1], [-0.5, -1], [0.25, -0.35]], tone, 0.07);
    relief(a + 0.12 / radius, 0.492, 0.22, 0.2, [[0.9, -0.6], [0.1, 1], [-0.9, 0.2], [-0.8, -0.8]], tone, 0.07);
    for (const q of [-1, 0, 1]) relief(a + (0.55 * q) / radius, 0.3 + 0.006 * Math.abs(q), 0.3, 0.12, [[-1, 0], [-0.4, 0.8], [0.3, 0.9], [1, 0.1], [0.3, 0.2], [-0.4, 0.15]], tone, 0.05);
  }
  return m;
}
/** The chain it hangs by, `long` metres up from 0. */
export function chain(long: number): Mason {
  const m = new Mason(), step = 0.46;
  for (let q = 0; q * step < long; q++) {
    const link = Array.from({ length: 12 }, (_, k): readonly P3[] => {
      const a = (k / 12) * Math.PI * 2, x = Math.cos(a) * 0.17, y = Math.sin(a) * 0.32, ox = Math.cos(a), oy = Math.sin(a);
      return Array.from({ length: 6 }, (_v, e): P3 => { const b = (e / 6) * Math.PI * 2, r = 0.065, o = Math.cos(b) * r, z = Math.sin(b) * r, w = x + ox * o; return q % 2 ? [z, q * step + y + oy * o, w] : [w, q * step + y + oy * o, z]; });
    });
    m.loft('bronze', [...link, link[0]], (r) => dim([0.62, 0.5, 0.38], 0.7 + 0.5 * dice(q, r)), { round: true });
  }
  return m;
}

const EDGE = [[0, 0.02], [0.05, 0.04], [0.05, 0.26], [0.1, 0.32], [0.13, 0.5], [0.22, 0.62], [0.24, 0.66], [0.24, 0.9], [0.18, 0.985], [0.1, 1]] as const;
export function bellHall(): Mason {
  const m = new Mason();
  layPlan(m, { plan: bellPlan(), block: BLOCK_ID.tidestone, ground: LAND_H, skip, edge: EDGE, tone: (at, [, j]) => (j > 0 ? dim(mix(stained(at), [0.72, 0.8, 0.76], 0.25), 0.86) : stained(at)) });
  theWalls(m); theVault(m); theColumns(m); theWindows(m); theShafts(m); theFloor(m); theBraces(m); theWeed(m);
  return m;
}
