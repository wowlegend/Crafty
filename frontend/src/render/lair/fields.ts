// fields.ts — the lair's pictures, worked out when somebody first comes near and never downloaded: how far each point of a blade is
// from its burning cracks, how the floor has split into plates, and how glass flakes. A distance and not a drawing, so an edge
// stays sharp however close the eye is. Pure.
import { rnd } from './shards.ts';

export interface Picture { data: Uint8Array; w: number; h: number }
const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Smooth noise about 0, to 1 either way. */
export function noise(x: number, y: number, seed: number) {
  const i = Math.floor(x), j = Math.floor(y), u = smooth(0, 1, x - i), v = smooth(0, 1, y - j), h = (a: number, b: number) => rnd(a, b, seed) * 2 - 1;
  return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v;
}

/** The cracks of a blade: four drawings, one a channel, each two half-widths across and `VEIN_H` up from the ground; in a channel, how far off the nearest crack's edge is, from `VEIN_FROM` within it, in half-widths. */
export const VEIN_H = 8, VEIN_FROM = 0.1, VEIN_SPAN = 0.7;
export function veins(w = 192, h = 768): Picture {
  const data = new Uint8Array(w * h * 4).fill(255), px = w / 2;
  for (let k = 0; k < 4; k++) {
    const field = new Float32Array(w * h).fill(9);
    const line = (x0: number, y0: number, w0: number, x1: number, y1: number, w1: number) => {
      const reach = VEIN_SPAN, i0 = Math.max(0, Math.floor((Math.min(x0, x1) - reach + 1) * px)), i1 = Math.min(w - 1, Math.ceil((Math.max(x0, x1) + reach + 1) * px)), j0 = Math.max(0, Math.floor((Math.min(y0, y1) - reach) * px)), j1 = Math.min(h - 1, Math.ceil((Math.max(y0, y1) + reach) * px));
      const dx = x1 - x0, dy = y1 - y0, l = dx * dx + dy * dy || 1;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = (i + 0.5) / px - 1, y = (j + 0.5) / px, t = Math.min(1, Math.max(0, ((x - x0) * dx + (y - y0) * dy) / l)), d = Math.hypot(x - x0 - dx * t, y - y0 - dy * t) - (w0 + (w1 - w0) * t);
        if (d < field[j * w + i]) field[j * w + i] = d;
      }
    };
    let n = 0;
    const d = () => rnd(k, n++, 77);
    // A crack climbs in short straight runs, forks as lightning does, and each fork is thinner and sooner spent.
    const climb = (x: number, y: number, way: number, wide: number, run: number, deep: number) => {
      const steps = Math.ceil(run / 0.17);
      for (let s = 0; s < steps; s++) {
        const t = s / steps, a = way + (d() - 0.5) * 1.7, l = 0.09 + 0.17 * d(), x1 = x + Math.sin(a) * l, y1 = y + Math.cos(a) * l, w0 = wide * (1 - t) ** 0.7 * (0.55 + 0.9 * d());
        line(x, y, w0, x1, y1, wide * (1 - (s + 1) / steps) ** 0.7 * 0.7);
        x = x1; y = y1; way += (-x * 0.5 - way) * 0.12;
        if (deep < 3 && d() < (deep ? 0.08 : 0.2)) climb(x, y, way + (d() < 0.5 ? -1 : 1) * (0.55 + 0.6 * d()), w0 * 0.62, run * (1 - t) * (0.25 + 0.35 * d()), deep + 1);
      }
    };
    climb((d() - 0.5) * 0.3, -0.3, 0, 0.06, 4.3 + 1.6 * d(), 0);
    climb(-0.45 - 0.2 * d(), -0.3, 0.1, 0.04, 1.6 + 1.4 * d(), 1);
    climb(0.45 + 0.2 * d(), -0.3, -0.1, 0.036, 1.2 + 1.2 * d(), 1);
    for (let i = 0; i < w * h; i++) data[i * 4 + k] = byte((field[i] + VEIN_FROM) / VEIN_SPAN);
  }
  return { data, w, h };
}

/** The floor's pictures lie over this many metres. */
export const FLOOR_M = 84;
/** What a channel of `split` spans, metres: r, how far the nearest hot crack is; g, any crack; b, how hot it is; a, how far within the floor's broken edge. */
export const HOT = [0.3, 2.1] as const, ANY = [0.1, 0.6] as const, RIM = [0.5, 1] as const;
/** The floor: cooled lava, split into great plates by cracks that still burn, and each of those into lesser ones. */
export function floor(size = 1024): { split: Picture; plates: Picture } {
  const split = new Uint8Array(size * size * 4), plates = new Uint8Array(size * size), HALF = FLOOR_M / 2;
  const lattice = (every: number, seed: number) => {
    const n = Math.ceil(FLOOR_M / every) + 5, at = new Float32Array(n * n * 2);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { at[(j * n + i) * 2] = (i - 2 + (j % 2) * 0.5 + (rnd(i, j, seed) - 0.5) * 0.8) * every - HALF; at[(j * n + i) * 2 + 1] = (j - 2 + (rnd(i, j, seed + 1) - 0.5) * 0.8) * every - HALF; }
    return { every, n, at };
  };
  type Lattice = ReturnType<typeof lattice>;
  /** The plate a point is on, and what `each` other near it is told: how far off the border with it is. */
  const near: { id: number; d: number }[] = Array.from({ length: 25 }, () => ({ id: 0, d: 0 }));
  const ask = ({ every, n, at }: Lattice, x: number, y: number) => {
    const ci = Math.round((x + HALF) / every) + 2, cj = Math.round((y + HALF) / every) + 2;
    let own = -1, best = Infinity, k = 0;
    for (let j = Math.max(0, cj - 2); j <= Math.min(n - 1, cj + 2); j++) for (let i = Math.max(0, ci - 2); i <= Math.min(n - 1, ci + 2); i++) {
      const id = j * n + i, d = (at[id * 2] - x) ** 2 + (at[id * 2 + 1] - y) ** 2;
      near[k++].id = id;
      if (d < best) { best = d; own = id; }
    }
    for (let q = 0; q < k; q++) {
      const { id } = near[q];
      if (id === own) { near[q].d = 99; continue; }
      const dx = at[id * 2] - at[own * 2], dy = at[id * 2 + 1] - at[own * 2 + 1], l = Math.hypot(dx, dy);
      near[q].d = ((at[own * 2] + at[id * 2]) / 2 - x) * (dx / l) + ((at[own * 2 + 1] + at[id * 2 + 1]) / 2 - y) * (dy / l);
    }
    for (let q = k; q < 25; q++) near[q].d = 99;
    return own;
  };
  const great = lattice(12.5, 11), small = lattice(3.5, 23);
  /** Toward its edge the floor is broken, and plate by plate is not there. */
  const gone = (id: number) => { const x = small.at[id * 2], y = small.at[id * 2 + 1], r = Math.hypot(x, y); return r > 29.5 + 8.5 * rnd(id, 5) + 1.5 * noise(x / 9, y / 9, 3); };
  const lost = new Uint8Array(small.n * small.n);
  for (let i = 0; i < lost.length; i++) lost[i] = gone(i) ? 1 : 0;
  // The ways a border wanders, on a coarse grid: it is asked for a million times.
  const G = 129, bend = new Float32Array(G * G * 3);
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const x = (i / (G - 1)) * FLOOR_M, y = (j / (G - 1)) * FLOOR_M, q = (j * G + i) * 3; bend[q] = noise(x / 1.9, y / 1.9, 41) * 0.42 + noise(x / 5, y / 5, 43) * 0.9; bend[q + 1] = noise(x / 1.9, y / 1.9, 42) * 0.42 + noise(x / 5, y / 5, 44) * 0.9; bend[q + 2] = noise(x / 7, y / 7, 47); }
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const x0 = ((i + 0.5) / size - 0.5) * FLOOR_M, y0 = ((j + 0.5) / size - 0.5) * FLOOR_M, gx = ((i + 0.5) / size) * (G - 1), gy = ((j + 0.5) / size) * (G - 1), a = Math.floor(gx), b = Math.floor(gy), u = gx - a, v = gy - b;
    const read = (k: number) => { const q = (b * G + a) * 3 + k; return (bend[q] * (1 - u) + bend[q + 3] * u) * (1 - v) + (bend[q + G * 3] * (1 - u) + bend[q + G * 3 + 3] * u) * v; };
    const x = x0 + read(0), y = y0 + read(1), wander = read(2), r = Math.hypot(x0, y0);
    ask(great, x, y);
    let hot = 99;
    for (const e of near) hot = Math.min(hot, e.d);
    const wide = 0.13 + 0.2 * smooth(9, 30, r) + 0.09 * wander;
    hot -= wide;
    const own = ask(small, x, y), here = !lost[own];
    let thin = 99, rim = 99;
    for (const e of near) if (e.d < 99) { thin = Math.min(thin, e.d); if (!!lost[e.id] === here) rim = Math.min(rim, e.d); }
    const q = (j * size + i) * 4;
    split[q] = byte((hot + HOT[0]) / (HOT[0] + HOT[1]));
    split[q + 1] = byte((Math.min(hot, thin - 0.035 - 0.03 * wander) + ANY[0]) / (ANY[0] + ANY[1]));
    // It burns most toward the great blades in the north, least where one fights.
    split[q + 2] = byte(smooth(7, 27, r) * (0.55 + 0.45 * smooth(6, -26, y0)) * (0.75 + 0.5 * wander) + 0.12);
    split[q + 3] = byte(((here ? rim - 0.1 : -rim - 0.1) + RIM[0]) / (RIM[0] + RIM[1]));
    plates[j * size + i] = here ? 1 + Math.floor(rnd(own, 9) * 254) : 0;
  }
  return { split: { data: split, w: size, h: size }, plates: { data: plates, w: size, h: size } };
}

/** How glass flakes: shallow dishes with rings in them, as a stone's blow leaves; which way each leans, and how far its edge is. It repeats. */
export function flakes(size = 256, across = 5): Picture {
  const data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const x = ((i + 0.5) / size) * across, y = ((j + 0.5) / size) * across, a = Math.floor(x), b = Math.floor(y);
    let d1 = 9, d2 = 9, ox = 0, oy = 0, id = 0;
    for (let q = b - 1; q <= b + 1; q++) for (let p = a - 1; p <= a + 1; p++) {
      const wp = (p + across) % across, wq = (q + across) % across, dx = x - p - rnd(wp, wq, 61), dy = y - q - rnd(wp, wq, 62), d = Math.hypot(dx, dy) / (0.55 + 0.9 * rnd(wp, wq, 67));
      if (d < d1) { d2 = d1; d1 = d; ox = dx; oy = dy; id = wq * across + wp; } else if (d < d2) d2 = d;
    }
    const l = Math.hypot(ox, oy) || 1, ring = Math.sin(d1 * (22 + 14 * rnd(id, 63)) + 5 * d1 * d1) * 0.32 * smooth(0.05, 0.25, d1), lean = 0.75 * d1 + ring, q = (j * size + i) * 4;
    data[q] = byte(0.5 + (ox / l) * lean * 0.5 + (rnd(id, 64) - 0.5) * 0.3); data[q + 1] = byte(0.5 + (oy / l) * lean * 0.5 + (rnd(id, 65) - 0.5) * 0.3); data[q + 2] = byte(smooth(0, 0.16, d2 - d1)); data[q + 3] = byte(rnd(id, 66));
  }
  return { data, w: size, h: size };
}
