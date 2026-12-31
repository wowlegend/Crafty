// mouth.ts — what the sand has left of the bell tower over the Sunken Bell: four great columns, one arch that still stands between two of them and the stubs of three
// that fell, the chain its bell tore from, and the way down under a shell. It is seen from the Hearth. It is laid over the blocks of plan.ts, which stay what is
// stood on; what reaches past them, the arches and the round of the columns, stops a body by MOUTH_SOLIDS. Pure: a worker makes it.
import { BLOCK_ID } from '../../world/blockIds.js';
import { archOn, lookOf, mix } from '../halls/carving.ts';
import { Mason, courses, dice, dim, layPlan, solidIn, type Face, type Lamp, type Light, type P3, type Side, type Tone } from '../halls/mason.ts';
import { DAY, ivy, outdoors } from '../halls/outdoors.ts';
import { ALGAE, BRONZE, LAPIS, PALE as INDOORS, SAND, SEA, SHELL } from './hall.ts';
import { BOWL_H, LAND_H, bellPlan, outside } from './plan.ts';
import { BELL_SITE } from './site.ts';

/** The columns stand on the blocks' pillars: their middle, and where each one broke. */
const COLUMNS = [{ x: -8, z: 8, top: 31 }, { x: 9, z: 8, top: 28 }, { x: -8, z: -8, top: 29 }, { x: 9, z: -8, top: 32 }] as const;
/** How thick a column is, where its arches spring from it, and how deep and how wide an arch's stones are. */
const ROUND = 1.62, SPRING = 27.6, DEEP = 1.2, WIDE = 1.7;
/** Stones in half a round. */
const STONES = 25;
/** An arch between two columns: the way it runs, its middle, half its span, and which of its stones still hang there, from either foot. */
interface Arch { along: 'x' | 'z'; x: number; z: number; r: number; still: readonly (readonly [from: number, to: number])[] }
const ARCHES: readonly Arch[] = [
  { along: 'x', x: 0.5, z: -8, r: 8.5, still: [[0, STONES]] },
  { along: 'x', x: 0.5, z: 8, r: 8.5, still: [[0, 3], [STONES - 6, STONES]] },
  { along: 'z', x: -8, z: 0, r: 8, still: [[0, 9], [STONES - 3, STONES]] },
  { along: 'z', x: 9, z: 0, r: 8, still: [[0, 2], [STONES - 7, STONES]] },
];
/** What lies in the sand of the ones that fell: where, how large, and how it is turned. */
const FALLEN = [
  { at: [-5.4, 9.6], size: [1.3, 0.75, 0.85], turn: 0.5, tilt: 0.35 }, { at: [6.3, 6.6], size: [1.1, 0.7, 0.85], turn: -0.7, tilt: -0.3 }, { at: [10.4, 1.6], size: [1.2, 0.7, 0.85], turn: 1.2, tilt: 0.5 }, { at: [8.2, -2.7], size: [0.9, 0.7, 0.8], turn: 2.2, tilt: -0.25 },
  { at: [-9.3, 0.7], size: [1.3, 0.75, 0.85], turn: 1.9, tilt: 0.2 }, { at: [-7, -3.2], size: [0.9, 0.6, 0.85], turn: 0.2, tilt: -0.45 },
] as const;
const smooth = (k: number) => { const t = Math.max(0, Math.min(1, k)); return t * t * (3 - 2 * t); };
const BOWL = BELL_SITE.bowl!;
/** Where the sand lies in the bowl: sites.ts shapes the land by the same rule. */
export const sandAt = (x: number, z: number) => BOWL_H + (LAND_H - BOWL_H) * smooth((Math.hypot(x, z) - BOWL.flat) / (BOWL.rim - BOWL.flat));
const solid = solidIn({ plan: bellPlan(), ground: (x, z) => sandAt(x + 0.5, z + 0.5) - 0.5 });

/** The hall's stone, as the sun has made it. */
const PALE: Tone = dim(mix(INDOORS, SAND, 0.42), 0.88);
const GILT: Tone = [1.05, 0.74, 0.3], TEAL: Tone = [0.12, 0.62, 0.58];
/** The sea stood in the bowl once: green at the foot, in runs, and pale over it. */
const washed = ([x, h, z]: P3, base: Tone = PALE): Tone => mix(base, ALGAE, 0.6 * smooth((24.4 + 0.7 * Math.sin(x * 1.3 + z * 0.9) + 0.5 * Math.sin(z * 2.1) - h) / 2.2));

/** A place on an arch: `a` round from its first foot, `out` from its middle line and `side` across it. */
const onArch = ({ along, x, z, r }: Arch) => (a: number, out: number, side: number): P3 => { const s = Math.cos(a) * (r + out), t = SPRING + Math.sin(a) * (r + out); return along === 'x' ? [x + s, t, z + side] : [x + side, t, z + s]; };
/** Half the outline of an arch's stone, from the middle of its under side to the middle of its back: [out from the middle line, across]. */
const HALF: readonly (readonly [number, number])[] = [[-0.6, 0.5], [-0.52, 0.56], [-0.52, 0.7], [-0.6, 0.78], [-0.54, 0.85], [-0.16, 0.85], [-0.1, 0.94], [0.12, 0.96], [0.2, 0.86], [0.42, 0.85], [0.5, 0.98], [0.6, 0.94], [0.62, 0.7]];
const STONE = [...HALF, ...HALF.map(([o, s]) => [o, -s] as const).reverse()];

function arch(m: Mason, of: Arch, seed: number) {
  const at = onArch(of), step = Math.PI / STONES, gap = 0.02 / of.r;
  for (const [from, to] of of.still) for (let k = from; k < to; k++) {
    // Stones that have held alone for an age have slipped a little.
    const loose = of.still.length > 1 ? 1 : 0.35, slip = (dice(seed, k, 1) - 0.5) * 0.12 * loose, over = (dice(seed, k, 2) - 0.5) * 0.1 * loose, key = of.still.length === 1 && k === (STONES - 1) / 2;
    const a0 = k * step + gap, a1 = (k + 1) * step - gap, grow = key ? 1.16 : 1, ring = (a: number, q = 1) => STONE.map(([o, s]) => at(a, o * grow * q + slip + (key ? 0.02 : 0), s * grow * q + over));
    const mid = at((a0 + a1) / 2, 0, 0), tone = dim(k % 2 ? mix(PALE, [0.62, 0.86, 0.8], 0.55) : PALE, 0.9 + 0.2 * dice(seed, k, 3)), rings = [ring(a0, 0.965), ring(a0 + 0.03 / of.r), ring(a1 - 0.03 / of.r), ring(a1, 0.965)];
    m.loft('carved', rings, (r) => dim(tone, r === 1 || r === 3 ? 0.8 : 1), { round: true });
    const ends = [at(a0 - 0.1, 0, 0), at(a1 + 0.1, 0, 0)];
    rings.forEach((r, q) => { if (q === 0 || q === 3) { const e = ends[q ? 1 : 0], look: P3 = [e[0] - mid[0], e[1] - mid[1], e[2] - mid[2]], half = r.length / 2; for (let c = 1; c < half; c++) m.flat('carved', [r[c - 1], r[c], r[r.length - 1 - c], r[r.length - c]], look, dim(tone, 0.72)); } });
    // Sea glass in every third stone: by night a row of small lights over the way down.
    if (k % 3 === 0 || key) for (const e of [-1, 1]) gem(m, (s, t, o) => at((a0 + a1) / 2 + s / of.r, 0.31 * (key ? 0 : 1) + slip + t, e * (0.87 * grow + o) + over), key ? 0.34 : 0.13);
  }
}
/** A round of sea glass in a gilded ring. */
function gem(m: Mason, face: Face, r: number, tone: Tone = [0.3, 1.5, 1.3]) {
  const out = lookOf(face), n = r > 0.2 ? 18 : 10, p = (k: number, q: number, o: number) => face(Math.cos((k / n) * Math.PI * 2) * q, Math.sin((k / n) * Math.PI * 2) * q, o);
  m.flat('glass', Array.from({ length: n }, (_, k) => p(k, r, 0.05)), out, tone);
  for (let k = 0; k < n; k++) { m.flat('bronze', [p(k, r, 0.05), p(k + 1, r, 0.05), p(k + 1, r * 1.3, 0.1), p(k, r * 1.3, 0.1)], out, GILT); m.flat('bronze', [p(k, r * 1.3, 0.1), p(k + 1, r * 1.3, 0.1), p(k + 1, r * 1.42, 0), p(k, r * 1.42, 0)], out, dim(GILT, 0.7)); }
}
/** A shell, open upward, its hinge at 0, 0: ribs that rise out of the wall as they spread. */
function shell(m: Mason, face: Face, r: number, tone: Tone, { ribs = 9, from = 0.02, deep = 0.3, back = false } = {}) {
  const out = lookOf(face), n = ribs * 2, p = (k: number, q: number): P3 => { const a = Math.PI * (0.02 + (0.96 * k) / n), ridge = k % 2 ? 1 : 0.35, long = q * r * (k % 2 ? 1 : 0.94); return face(-Math.cos(a) * long, Math.sin(a) * long, from + deep * ridge * Math.sin(Math.min(1, q * 1.15) * Math.PI * 0.62) * (0.35 + 0.65 * q)); };
  const cuts = [0.1, 0.35, 0.6, 0.82, 1];
  for (let k = 0; k < n; k++) for (let c = 1; c < cuts.length; c++) m.flat('carved', [p(k, cuts[c - 1]), p(k + 1, cuts[c - 1]), p(k + 1, cuts[c]), p(k, cuts[c])], out, dim(mix(tone, [0.95, 0.62, 0.5], 0.34 * (1 - cuts[c])), k % 2 ? 0.86 : 1.04));
  if (back) for (let k = 0; k < n; k++) m.flat('carved', [face(0, 0, from - 0.12), ...[k, k + 1].map((q) => { const [a, l] = [Math.PI * (0.02 + (0.96 * q) / n), r * (q % 2 ? 1 : 0.94)]; return face(-Math.cos(a) * l, Math.sin(a) * l, from - 0.02); })], out.map((v) => -v) as unknown as P3, dim(tone, 0.8));
}

function column(m: Mason, { x, z, top }: (typeof COLUMNS)[number], seed: number) {
  const at: P3 = [x, 0, z], tone = (base: Tone) => (h: number) => washed([x, h, z], base);
  // A stepped foot on the pillar's own block.
  m.turned('carved', at, [[1.94, 22.9], [1.96, 23.2], [1.9, 23.3], [1.78, 23.34], [1.86, 23.46], [1.88, 23.6], [1.8, 23.72], [1.68, 23.76], [1.74, 23.86], [1.74, 23.96], [ROUND, 24.04]], tone(PALE), { sides: 28 });
  // Its drums, as high as each stood; none sits quite where the masons set it.
  const drum = (h0: number, h1: number, k: number) => {
    const t = tone(dim(PALE, 0.9 + 0.14 * dice(seed, k))), off = (dice(seed, k, 5) - 0.5) * 0.05, turn = dice(seed, k, 8) * 0.05, rows = [[ROUND - 0.06, h0], [ROUND, h0 + 0.045], [ROUND, h1 - 0.045], [ROUND - 0.06, h1]] as const;
    m.loft('carved', rows.map(([r, h]) => Array.from({ length: 60 }, (_, q): P3 => { const a = (q / 60) * Math.PI * 2 + turn, d = q % 3 ? r * 0.945 : r; return [x + off + Math.sin(a) * d, h, z - off + Math.cos(a) * d]; })), (r, q) => dim(t(rows[r][1]), (q % 3 === 1 ? 0.88 : 1) * (r === 2 ? 1 : 0.82)), { round: true });
  };
  for (let k = 0, h = 24.04; h < 26.9; k++, h += 1.45) drum(h, h + 1.45, k);
  // Where the arches spring: a collar of shells between two gilded lines.
  m.turned('bronze', at, [[ROUND, 26.94], [ROUND + 0.1, 26.98], [ROUND + 0.1, 27.06], [ROUND, 27.1]], GILT, { sides: 28 });
  m.turned('carved', at, [[ROUND, 27.1], [ROUND + 0.04, 27.3], [ROUND + 0.26, 27.62], [ROUND + 0.34, 27.66], [ROUND + 0.34, 27.82], [ROUND + 0.1, 27.86], [ROUND, 27.9]], tone(PALE), { sides: 28 });
  for (let k = 0; k < 14; k++) { const a = (k / 14) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a); shell(m, (u, t, o) => [x + s * (ROUND + 0.02 + o + t * 0.35) + c * u, 27.12 + t, z + c * (ROUND + 0.02 + o + t * 0.35) - s * u], 0.36, SHELL, { ribs: 4, deep: 0.12 }); }
  for (let k = 0, h = 27.9; h < top - 0.6; k++) { const to = Math.min(top - 0.35, h + 1.5); drum(h, to, k + 9); h = to; }
  // The break: high on one side, and rough.
  const n = 26, high = dice(seed, 77) * 6.28, edge = (k: number) => top + 0.34 + 0.3 * Math.cos((k / n) * Math.PI * 2 - high) + 0.34 * dice(seed, k % n, 3), rim = (k: number, h: number, r: number): P3 => { const a = (k / n) * Math.PI * 2; return [x + Math.sin(a) * r, h, z + Math.cos(a) * r]; };
  for (let k = 0; k < n; k++) {
    const mid: P3 = [x, top + 0.12, z], a = rim(k, edge(k), ROUND - 0.06), b = rim(k + 1, edge(k + 1), ROUND - 0.06), c = rim(k, top + 0.2 + 0.3 * dice(seed, k % n, 4), 0.85), d = rim(k + 1, top + 0.2 + 0.3 * dice(seed, (k + 1) % n, 4), 0.85), out: P3 = [a[0] - x, 0, a[2] - z];
    m.flat('carved', [rim(k, top - 0.35, ROUND - 0.05), rim(k + 1, top - 0.35, ROUND - 0.05), b, a], out, dim(washed(a), 0.95 + 0.1 * dice(seed, k)));
    m.flat('wall', [a, b, d, c], [0, 1, 0], dim(PALE, 0.86 + 0.24 * dice(seed, k, 6))); m.flat('wall', [c, d, mid], [0, 1, 0], dim(PALE, 0.86 + 0.24 * dice(seed, k, 7)));
  }
}

/** Rings of a square plan round the block of the way in, as [out from it, up]. */
function girdle(m: Mason, stuff: 'carved' | 'bronze' | 'glaze', [x0, x1, z0, z1]: readonly number[], rows: readonly (readonly [number, number])[], tone: Tone) {
  const ring = ([o, h]: readonly [number, number]): P3[] => { const c = 0.07; return [[x0 - o + c, z1 + o], [x1 + o - c, z1 + o], [x1 + o, z1 + o - c], [x1 + o, z0 - o + c], [x1 + o - c, z0 - o], [x0 - o + c, z0 - o], [x0 - o, z0 - o + c], [x0 - o, z1 + o - c]].map(([x, z]) => [x, h, z]); };
  m.loft(stuff, rows.map(ring), tone, { round: true });
}
/** A wave that curls over: a scroll of stone, its foot at 0, 0, its back to -s. */
function curl(m: Mason, face: Face, r: number, tone: Tone, turn: 1 | -1) {
  const n = 22, at = (k: number, w: number, o: number): P3 => { const u = k / n, a = -0.5 * Math.PI - u * 3.4 * Math.PI, q = r * (1 - 0.8 * u) + w; return face(turn * Math.cos(a) * q * 1.1, r + Math.sin(a) * q, o); };
  m.loft('carved', Array.from({ length: n + 1 }, (_, k) => { const w = 0.16 * r * (1.5 - k / n); return [at(k, -w, 0.12), at(k, w, 0.12), at(k, w, -0.6), at(k, -w, -0.6)]; }), (k) => dim(tone, k % 2 ? 0.95 : 1.05), { round: true });
}

/** The way down: a door under a shell, with half columns, a frieze of waves and three rounds of sea glass over it, one for each of the bell's tides. */
function door(m: Mason) {
  const front: Face = (s, t, o) => [0.5 + s, t, 1 + o], back: Face = (s, t, o) => [0.5 - s, t, -o], foot = BOWL_H - 0.4;
  for (const [a, b, lo, hi] of [[-3.5, -1.5, foot, 24.4], [1.5, 3.5, foot, 24.4], [-1.5, 1.5, 23, 24.4]] as const) courses(m, front, a, b, lo, hi, (p) => washed(p), { seed: 311, long: 1.2 });
  courses(m, back, -3.5, 3.5, foot, 24.4, (p) => washed(p, SAND), { seed: 312, long: 1.3 });
  for (const [x, e] of [[-3, -1], [4, 1]] as const) courses(m, (s, t, o) => [x + e * o, t, s], 0, 1, foot, 24.4, (p) => washed(p), { seed: 313 + e, long: 1 });
  shell(m, (s, t, o) => front(s, 23.02 + t, o), 1.5, SHELL, { ribs: 11, deep: 0.26 });
  archOn(m, front, 3, foot, 24.5, [[0, -0.05], [0, 0.2], [0.06, 0.28], [0.18, 0.3], [0.22, 0.22], [0.34, 0.22], [0.4, 0.32], [0.5, 0.3], [0.54, -0.05]], (p) => washed(p), 2);
  // Half columns, and what they carry.
  for (const f of [front, back]) for (const s of [-2.85, 2.85]) {
    const p = f(s, 0, 0.12);
    m.turned('carved', p, [[0.5, foot], [0.5, 21.35], [0.44, 21.42], [0.47, 21.52], [0.4, 21.62], [0.36, 21.66]], (h) => washed([p[0], h, p[2]]), { sides: 18 });
    m.turned('carved', p, [[0.34, 21.66], [0.36, 21.7], [0.34, 23.56], [0.32, 23.6]], (h) => washed([p[0], h, p[2]]), { flutes: 10, cut: 1 });
    m.turned('bronze', p, [[0.33, 23.58], [0.39, 23.61], [0.39, 23.67], [0.33, 23.7]], GILT, { sides: 18 });
    m.turned('carved', p, [[0.33, 23.7], [0.36, 23.85], [0.5, 24.12], [0.56, 24.16], [0.56, 24.3], [0.4, 24.32]], PALE, { sides: 18 });
    for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2, i = Math.sin(a), c = Math.cos(a); shell(m, (u, t, o) => [p[0] + i * (0.34 + o + t * 0.4) + c * u, 23.72 + t, p[2] + c * (0.34 + o + t * 0.4) - i * u], 0.2, SHELL, { ribs: 3, deep: 0.07 }); }
  }
  const body = [-3, 4, 0, 1], attic = [-2, 3, 0, 1];
  girdle(m, 'carved', body, [[0.02, 24.32], [0.5, 24.32], [0.54, 24.42], [0.46, 24.48]], PALE);
  girdle(m, 'glaze', body, [[0.4, 24.48], [0.4, 24.94]], LAPIS);
  girdle(m, 'carved', body, [[0.44, 24.94], [0.5, 25], [0.62, 25.12], [0.64, 25.26], [0.3, 25.32], [-0.4, 25.34]], PALE);
  girdle(m, 'carved', attic, [[0.14, 25.3], [0.14, 25.4], [0.05, 25.46], [0.05, 26.16], [0.16, 26.22], [0.26, 26.34], [0.26, 26.46], [-0.4, 26.56]], PALE);
  m.flat('carved', [[-1.7, 26.55, 0.4], [2.7, 26.55, 0.4], [2.7, 26.55, 0.6], [-1.7, 26.55, 0.6]], [0, 1, 0], PALE);
  for (const f of [front, back]) {
    // Waves in shell run along the blue of the frieze, each curling over the next.
    const run = [[-0.3, 0, 0.02], [-0.18, 0.05, 0.05], [-0.06, 0.13, 0.11], [0.03, 0.24, 0.13], [0.12, 0.33, 0.1], [0.21, 0.35, 0.075], [0.28, 0.3, 0.06], [0.29, 0.22, 0.045], [0.23, 0.18, 0.03], [0.18, 0.21, 0.01]] as const;
    for (let k = 0; k < 14; k++) for (let q = 1; q < run.length; q++) {
      const s = -3.6 + (k + 0.5) * (7.2 / 14), edge = (u: number) => { const [x, y, w] = run[u], [ax, ay] = run[Math.max(0, u - 1)], [bx, by] = run[Math.min(run.length - 1, u + 1)], l = Math.hypot(bx - ax, by - ay); return [f(s + x, 24.52 + y, 0.43), f(s + x + ((by - ay) / l) * w, 24.52 + Math.max(0, y - ((bx - ax) / l) * w), 0.43)] as const; }, [a, b] = edge(q - 1), [c, d] = edge(q);
      m.flat('carved', [a, c, d, b], lookOf(f), dim(SHELL, 0.92));
    }
    for (const [k, tone] of [[-1, [0.16, 0.9, 1.1]], [0, [0.3, 1.5, 1.3]], [1, [0.7, 1.6, 1.1]]] as const) gem(m, (s, t, o) => f(k * 1.5 + s, 25.82 + t, 0.05 + o), 0.24, tone);
  }
  for (const e of [-1, 1] as const) curl(m, (s, t, o) => [0.5 + e * 3.35 + s, 25.3 + t, 0.74 + o], 0.42, PALE, e);
  shell(m, (s, t, o) => [0.5 + s, 26.5 + t, 0.5 + o], 0.95, SHELL, { ribs: 7, deep: 0.22, from: 0.06, back: true });
  m.turned('bronze', [0.5, 26.5, 0.5], [[0.3, 0], [0.32, 0.08], [0.2, 0.16], [0.14, 0.24]], GILT, { sides: 14 });
}

/** The court the sand has all but taken: rings of wedge stones round its middle, with a band of waves, fewer the further up the sand lies. */
function court(m: Mason) {
  const ring = (r0: number, r1: number, n: number, gone: number, tone: (q: number) => Tone, stuff: 'floor' | 'bronze' | 'glaze' = 'floor', up = 0.03) => {
    for (let q = 0; q < n; q++) {
      const a0 = (q / n) * Math.PI * 2, a1 = ((q + 1) / n) * Math.PI * 2, am = (a0 + a1) / 2, r = (r0 + r1) / 2, x = Math.sin(am) * r, z = Math.cos(am) * r, patch = 0.5 + 0.5 * Math.sin(am * 3 + 1.3) * Math.cos(am * 2 - r * 0.4);
      if (patch * 0.7 + 0.3 * dice(q, r) < gone || (Math.abs(x - 0.5) < 4 && z < 3.2 && z > -4.6) || COLUMNS.some((c) => Math.abs(x - c.x) < 2.3 && Math.abs(z - c.z) < 2.3)) continue;
      const lean = (dice(q, r, 2) - 0.5) * 0.05, g = 0.02 / r, pt = (a: number, d: number, o: number): P3 => { const px = Math.sin(a) * d, pz = Math.cos(a) * d; return [px, sandAt(px, pz) + o + lean * (d === r0 ? -1 : 1), pz]; }, tn = dim(tone(q), 0.85 + 0.3 * dice(q, r, 1));
      const inner = [pt(a0 + g, r0 + 0.02, up), pt(a1 - g, r0 + 0.02, up), pt(a1 - g, r1 - 0.02, up), pt(a0 + g, r1 - 0.02, up)], outer = [pt(a0, r0, up - 0.09), pt(a1, r0, up - 0.09), pt(a1, r1, up - 0.09), pt(a0, r1, up - 0.09)];
      m.flat(stuff, inner, [0, 1, 0], tn);
      for (let k = 0; k < 4; k++) { const j = (k + 1) % 4, mid = inner[k]; m.flat(stuff, [outer[k], outer[j], inner[j], inner[k]], [mid[0] - x, 0.4, mid[2] - z], dim(tn, 0.7)); }
    }
  };
  const slab = (r: number) => (q: number) => mix(dim(SAND, 0.92), TEAL, 0.12 + 0.2 * dice(q, r));
  ring(3.5, 4.55, 18, 0.32, slab(1)); ring(4.6, 4.72, 48, 0.25, () => BRONZE, 'bronze', 0.04);
  for (let r = 0; r < 4; r++) ring(4.74 + r * 0.24, 4.97 + r * 0.24, 132, 0.25, (q) => { const crest = 2 + 2 * Math.sin(((q % 6) / 6) * Math.PI * 2); return crest > r + 0.4 ? LAPIS : crest > r - 0.6 ? SHELL : [0.18, 0.62, 0.62]; }, 'glaze');
  ring(5.72, 5.84, 60, 0.25, () => BRONZE, 'bronze', 0.04);
  ring(5.88, 7, 26, 0.36, slab(2)); ring(7.04, 8.2, 30, 0.5, slab(3)); ring(8.24, 9.4, 34, 0.62, slab(4)); ring(9.44, 10.6, 38, 0.72, slab(5));
}

/** A stone of a fallen arch, half in the sand. */
function fallen(m: Mason, { at: [x, z], size, turn, tilt }: (typeof FALLEN)[number], seed: number) {
  const [c, s, k, e] = [Math.cos(turn), Math.sin(turn), Math.cos(tilt), Math.sin(tilt)], h = sandAt(x, z) + size[1] * 0.35;
  const put = ([a, b, d]: P3): P3 => { const u = a * k - b * e, v = a * e + b * k; return [x + u * c + d * s, h + v, z - u * s + d * c]; };
  const [w, t, d] = size, tone = dim(seed % 2 ? mix(PALE, [0.62, 0.86, 0.8], 0.55) : PALE, 0.95), wedge = (v: number) => 1 + v * 0.12;
  const ring = (a: number, q: number) => STONE.map(([o, y]) => put([a * w * wedge(o), (o / 0.6) * t * q, (y / 0.96) * d * q]));
  m.loft('carved', [ring(-1, 0.95), ring(-0.96, 1), ring(0.96, 1), ring(1, 0.95)], (r) => dim(washed([x, h + 1, z], tone), r === 2 ? 1 : 0.85), { round: true });
  for (const q of [-1, 1]) { const r = ring(q, 0.95), half = r.length / 2, look = [put([q, 0, 0])[0] - x, put([q, 0, 0])[1] - h, put([q, 0, 0])[2] - z] as const; for (let v = 1; v < half; v++) m.flat('wall', [r[v - 1], r[v], r[r.length - 1 - v], r[r.length - v]], look, dim(PALE, 0.85)); }
}

/** The tower's mouth, whole. */
export function bellMouth(): Mason {
  const m = new Mason(), dressed = (x: number, h: number, z: number, [, j, k]: Side) => {
    // The columns, and the walls of the door, wear their own.
    if (COLUMNS.some((c) => Math.abs(x - c.x) < 1.01 && Math.abs(z - c.z) < 1.01 && h > 22.99)) return true;
    return x > -3.01 && x < 4.01 && z > -0.01 && z < 1.01 && h > 20 && (j !== 0 || k !== 0 || x < -2.9 || x > 3.9 || h > 24.9);
  };
  layPlan(m, { plan: bellPlan(), block: BLOCK_ID.tidestone, ground: (x, z) => sandAt(x + 0.5, z + 0.5) - 0.5, stuff: 'carved', skip: (x, h, z, side) => !outside(x, h, z, side) || dressed(x, h, z, side), tone: (at) => dim(washed(at), DAY) });
  outdoors(m, (of) => {
    COLUMNS.forEach((c, k) => column(of, c, 900 + k * 17));
    ARCHES.forEach((a, k) => arch(of, a, 700 + k * 13));
    FALLEN.forEach((f, k) => fallen(of, f, k));
    door(of); court(of);
  });
  // Ivy: up the columns' shaded sides, and in curtains from the arch.
  COLUMNS.forEach(({ x, z, top }, k) => { for (let q = 0; q < 5; q++) { const a = 2.4 + k * 0.7 + (dice(k, q, 1) - 0.5) * 2.6, r = ROUND, up = q < 3; ivy(m, (s, t, o) => { const b = a + s / r; return [x + Math.sin(b) * (r + o), t, z + Math.cos(b) * (r + o)]; }, 0, up ? 23.4 : top + 0.2, up ? 1.6 + dice(k, q, 2) * (top - 25) : 1.2 + dice(k, q, 3) * 2.2, up, k * 41 + q); } });
  ARCHES.forEach((of, n) => {
    const at = onArch(of);
    for (const [from, to] of of.still) for (let k = from + 1; k < to; k++) for (const e of [-1, 1]) {
      if (dice(n, k, e, 1) < 0.3) continue;
      const a = ((k + dice(n, k, e, 2)) / STONES) * Math.PI, foot = at(a, -0.5, 0), dir = of.along === 'x' ? 1 : 0;
      ivy(m, (s, t, o) => (dir ? [foot[0] + s, t, of.z + e * (WIDE / 2 + o)] : [of.x + e * (WIDE / 2 + o), t, foot[2] + s]), 0, foot[1] + DEEP * 0.75, 0.7 + 3.3 * dice(n, k, e, 3) ** 2.4, false, n * 97 + k * 7 + e);
    }
  });
  return m;
}

/** What stops a body past the plan's blocks: the round of each column and its foot, the arches, every two stones of them, and what has fallen. [half sizes], [middle], [turn about x, y, z]. */
export const MOUTH_SOLIDS: readonly (readonly [half: P3, at: P3, turn: P3])[] = [
  ...COLUMNS.flatMap(({ x, z, top }) => [[[1.14, (top - 23) / 2, 1.14], [x, (top + 23) / 2, z], [0, Math.PI / 4, 0]], [[1.6, 0.42, 1.6], [x, 23.42, z], [0, 0, 0]]] as const),
  ...ARCHES.flatMap((of) => of.still.flatMap(([from, to]) => {
    const parts = Math.ceil((to - from) / 2), half = ((to - from) / parts / 2) * (Math.PI / STONES);
    return Array.from({ length: parts }, (_, k) => { const a = (from / STONES) * Math.PI + half * (2 * k + 1), long = (of.r + 0.6) * Math.tan(half); return [of.along === 'x' ? [long, 0.6, WIDE / 2] : [WIDE / 2, 0.6, long], onArch(of)(a, 0, 0), of.along === 'x' ? [0, 0, a - Math.PI / 2] : [Math.PI / 2 - a, 0, 0]] as readonly [P3, P3, P3]; });
  })),
  // The scrolls and the shell on the door.
  ...[-1, 1].map((e) => [[0.5, 0.42, 0.42], [0.5 + e * 3.3, 25.75, 0.5], [0, 0, 0]] as const), [[0.85, 0.45, 0.25], [0.5, 26.95, 0.5], [0, 0, 0]],
  ...FALLEN.map(({ at: [x, z], size: [w, t, d], turn, tilt }) => [[w * 0.95, t, d], [x, sandAt(x, z) + t * 0.35, z], [0, turn, tilt]] as const),
];
/** Where the chain hangs that the bell tore from: under the arch's keystone. */
export const CHAIN_AT: P3 = [0.5, SPRING + ARCHES[0].r - 0.62, -8];

const lamp = (x: number, z: number): Lamp => ({ at: [x, BOWL_H + 0.7, z], color: SEA, reach: 9 });
export const MOUTH_LIGHT: Light = { lamps: [lamp(-2.9, 3.4), lamp(3.9, 3.4)], solid, sky: BOWL_H };
