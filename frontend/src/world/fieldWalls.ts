// fieldWalls.ts: the walls of dry stone that hold the terraced fields (terraces.ts), as strips to be drawn: along each step's outer edge a row of flat stones to
// walk on, and under it the wall, leaning back a little, down into the field below. The earth behind it is the land's own. Pure.
import { banksOf, hill, LAP, notch, OVER, REACH, STEP, STEPS, type Terrace } from './terraces.ts';
import type { Noise } from './worldNoise.ts';

/** `own`: metres along the wall, and down it or, under nought, in from its edge; how wet; its dice. */
export interface Walls { position: Float32Array; normal: Float32Array; own: Float32Array; index: Uint32Array; /** The same walls for whoever is far off: a third of the posts, and half the rows. */ far: Uint32Array }
/** From a crest: how far out, metres, and how far under the bank's top, with the way that row looks (out, up). The first lies under the bank's own turf, and is the bank where
 *  the land is drawn too coarse to have one (farLevels.ts). */
const ROWS = [[-1.5, 0.2, 0, 1], [-0.45, -0.01, 0.05, 1], [0.38, -0.06, 0.5, 0.86], [0.42, 0.06, 0.98, 0.18], [0.84, STEP + OVER + 0.45, 0.98, 0.18]] as const;
/** Between two posts along it, metres. */
const POSTS = 1.05;
/** From afar one post in so many, and these rows. */
const AFAR = 3, ROWS_AFAR = [0, 2, 4] as const;
interface Spot { x: number; z: number }

/** The lines where the hill of `t` is `high` metres, a point where they cross a side of the land's own grid, in the order one walks them with the hill on the left. */
function linesAt(heights: Float32Array, n: number, x0: number, z0: number, high: number): Spot[][] {
  const next = new Map<number, number>(), spots = new Map<number, Spot>(), at = (i: number, j: number) => heights[j * n + i]! - high;
  // A side is named by its first corner and the way it runs.
  const cut = (i: number, j: number, down: 0 | 1) => {
    const key = (j * n + i) * 2 + down;
    if (!spots.has(key)) { const a = at(i, j), b = at(i + 1 - down, j + down), k = a / (a - b); spots.set(key, { x: x0 + i + (1 - down) * k, z: z0 + j + down * k }); }
    return key;
  };
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    const a = at(i, j) >= 0, b = at(i + 1, j) >= 0, c = at(i + 1, j + 1) >= 0, d = at(i, j + 1) >= 0;
    if (a === b && b === c && c === d) continue;
    const top = a !== b ? cut(i, j, 0) : -1, right = b !== c ? cut(i + 1, j, 1) : -1, foot = c !== d ? cut(i, j + 1, 0) : -1, left = a !== d ? cut(i, j, 1) : -1;
    // Going round the cell a, b, c, d: a line comes in where the hill ends and goes out where it begins.
    const sides = [[top, a, b], [right, b, c], [foot, c, d], [left, d, a]] as const, ins = sides.filter(([k, p]) => k >= 0 && p).map(([k]) => k), outs = sides.filter(([k, p]) => k >= 0 && !p).map(([k]) => k);
    ins.forEach((k, q) => { next.set(k, outs[q]!); });
  }
  const starts = new Set(next.keys());
  for (const to of next.values()) starts.delete(to);
  const lines: Spot[][] = [], walk = (from: number) => {
    const line: Spot[] = [];
    for (let k: number | undefined = from; k !== undefined; ) { line.push(spots.get(k)!); const to: number | undefined = next.get(k); next.delete(k); k = to; }
    lines.push(line);
  };
  for (const from of starts) walk(from);
  while (next.size) walk(next.keys().next().value!);
  return lines;
}

/** `dug`: the cells players left as air. Where the earth of a bank is gone its wall is too: it would stand in the air, and nothing stops whoever walks through it. */
export function wallsOf(noise2D: Noise, t: Terrace, dug: ReadonlySet<string>): Walls {
  const open = (x: number, y: number, z: number, cells: number) => { for (let k = 0; k < cells; k++) if (dug.has(`${Math.floor(x + 0.5)}_${y - k}_${Math.floor(z + 0.5)}`)) return true; return false; };
  const n = REACH * 2 - 50, x0 = t.x - n / 2, z0 = t.z - n / 2, heights = new Float32Array(n * n), position: number[] = [], normal: number[] = [], own: number[] = [], index: number[] = [], far: number[] = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) heights[j * n + i] = hill(noise2D, t, x0 + i, z0 + j).y;
  for (let step = 1; step <= STEPS; step++) for (const line of linesAt(heights, n, x0, z0, step * STEP - 0.004)) {
    // Posts at even distances, and a wall between two that stand where one is wanted.
    let run = 0, due = 0, before = -1, px = 0, pz = 0, last = -1, since = 0;
    const reach = (v: number) => { if (last >= 0 && v > last) for (let k = 1; k < ROWS_AFAR.length; k++) { const [a, b] = [ROWS_AFAR[k - 1]!, ROWS_AFAR[k]!]; far.push(last + a, v + a, last + b, v + a, v + b, last + b); } last = v; since = 0; };
    for (let q = 1; q < line.length; q++) {
      const a = line[q - 1]!, b = line[q]!, long = Math.hypot(b.x - a.x, b.z - a.z);
      for (; due <= run + long; due += POSTS) {
        const k = long ? (due - run) / long : 0, x = a.x + (b.x - a.x) * k, z = a.z + (b.z - a.z) * k, { y, r, a: turn, rim, way } = hill(noise2D, t, x, z), gx = hill(noise2D, t, x + 1, z).y - y, gz = hill(noise2D, t, x, z + 1).y - y, l = Math.hypot(gx, gz);
        if (r > rim - 1.5 || way > 0.35 || l < 1e-4) { if (before >= 0) reach(before); before = last = -1; continue; }
        const ox = -gx / l, oz = -gz / l, low = notch(step, r, turn), top = step * STEP + OVER * (1 - LAP * low), v = position.length / 3, rough = noise2D(x / 2.1, z / 2.1), dice = (step * 0.6180339) % 1;
        ROWS.forEach(([out, down, face, up], row) => {
          const aside = out + (row > 1 && row < 4 ? 0.07 * rough : 0), y0 = top - down + (row > 0 && row < 4 ? 0.05 * noise2D(x / 1.3 + 9, z / 1.3) : 0);
          position.push(x + 0.5 + ox * aside - t.x, y0 + 0.5, z + 0.5 + oz * aside - t.z); // where the land is drawn (smoothChunk.ts)
          normal.push(ox * face, up, oz * face); own.push(due, row < 3 ? out - 0.39 : down - 0.05, low, dice);
        });
        const earth = before >= 0 && dug.size > 0 && [-1.2, -0.45, 0.4].some((out) => open(x - (x - px) / 2 + ox * out, t.y + step * STEP, z - (z - pz) / 2 + oz * out, STEP + 1));
        if (earth) { reach(before); last = -1; }
        if (before >= 0 && !earth) for (let row = 0; row < ROWS.length - 1; row++) { const p = before + row, s = v + row; index.push(p, s, p + 1, s, s + 1, p + 1); }
        before = v; px = x; pz = z;
        if (last < 0 || ++since === AFAR) reach(v);
      }
      run += long;
    }
    if (before >= 0) reach(before);
  }
  // The low banks that no wall holds lie a hand's breadth under the land's own, and are seen where it is drawn too coarse to have them.
  for (const { wide, high, line } of banksOf(noise2D, t)) line.forEach(({ x, z }, q) => {
    const a = line[Math.max(0, q - 1)]!, b = line[Math.min(line.length - 1, q + 1)]!, l = Math.hypot(b.x - a.x, b.z - a.z) || 1, sx = -(b.z - a.z) / l, sz = (b.x - a.x) / l, v = position.length / 3;
    for (const [aside, down] of [[-wide - 0.6, OVER + 0.14], [-wide, 0.1], [wide, 0.1], [wide + 0.6, OVER + 0.14]] as const) {
      position.push(x + 0.5 + sx * aside - t.x, high + OVER - down + 0.5, z + 0.5 + sz * aside - t.z);
      normal.push(0, 1, 0); own.push(q * 1.5, -1, 0, (high * 0.3) % 1);
    }
    if (q && !(dug.size && [-wide, 0, wide].some((aside) => open(x + sx * aside, t.y + high, z + sz * aside, 1)))) for (let row = 0; row < 3; row++) { const p = v - 4 + row, s = v + row; index.push(p, p + 1, s, s, p + 1, s + 1); far.push(p, p + 1, s, s, p + 1, s + 1); }
  });
  return { position: new Float32Array(position), normal: new Float32Array(normal), own: new Float32Array(own), index: new Uint32Array(index), far: new Uint32Array(far) };
}
