// front.ts — the Mirror Shrine from without: a temple of the sun on its hilltop. Its walls wear what the rooms' do, pilasters with gilded heads under a frieze of
// blue tiles and gold suns; its roofs are laid in blue glaze, the court's climbs in gilded steps to a gold sun; ivy has got in where the sun has not. It is laid
// over the blocks of plan.ts, which stay what is stood on: nothing here stands out further than a hand from them, but what no foot reaches.
import { BLOCK_ID } from '../../world/blockIds.js';
import { frameOn, lookOf, mix, moulding, type Section } from '../halls/carving.ts';
import { Mason, dice, dim, layPlan, type Face, type P3, type Side, type Tone } from '../halls/mason.ts';
import { CREAM, FRAME, GOLD, GROUND, IVORY, LAPIS, PORCH, ROOMS, ROSE, SLATE, dress, inWay, pier, run, skip, solid, sun } from './hall.ts';
import { mirrorPlan } from './plan.ts';

/** The sun burns white stone out: out of doors it is laid darker. */
const DAY = 0.72;
const EAVES: Section = [[0, 0], [0.1, 0.04], [0.1, 0.14], [0.12, 0.3], [0.3, 0.42], [0.34, 0.6], [0.46, 0.72], [0.48, 0.96], [0.44, 1.02]];
const TURQUOISE: Tone = [0.05, 0.34, 0.5];

const indoors = (x: number, h: number, z: number) => Object.values(ROOMS).some((r) => x > r.x[0] && x < r.x[1] && z > r.z[0] && z < r.z[1] && h < r.h);
/** A flat stretch of wall that looks out: the plane it lies in, from `s0` to `s1` along it and from `t0` to `t1` up. */
interface Stretch { side: Side; plane: number; s0: number; s1: number; t0: number; t1: number }
const cellOf = (side: Side, plane: number, s: number, out: 0 | 1): readonly [number, number] => { const [i, , k] = side, p = i + k > 0 ? plane - 1 + out : plane - out; return i ? [p, s] : [s, p]; };
/** Every outer wall of the shrine. A doorway is part of the wall it is in. */
function stretches(): Stretch[] {
  const plan = mirrorPlan(), all: Stretch[] = [];
  for (const side of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]] as const) {
    const [a0, a1, b0, b1] = side[0] ? [plan.x0, plan.x0 + plan.nx, plan.z0, plan.z0 + plan.nz] : [plan.z0, plan.z0 + plan.nz, plan.x0, plan.x0 + plan.nx];
    for (let plane = a0; plane <= a1; plane++) {
      let now: Stretch | null = null;
      for (let s = b0; s <= b1; s++) {
        const [x, z] = cellOf(side, plane, s, 0), [ox, oz] = cellOf(side, plane, s, 1), wall = (h: number) => (solid(x, h, z) || inWay(x + 0.5, h + 0.5, z + 0.5)) && !solid(ox, h, oz) && !inWay(ox + 0.5, h + 0.5, oz + 0.5) && !indoors(ox + 0.5, h + 0.5, oz + 0.5);
        const porch = side[2] !== 0 ? oz >= 15 && oz <= 17 && z >= 15 : z >= 15;
        let t0 = 0; while (t0 < 9 && !wall(t0)) t0++;
        let t1 = t0; while (wall(t1)) t1++;
        // The sun mirror's frame stands on a roof and is dressed by itself.
        const here = s < b1 && t0 < 9 && t1 - t0 > 1 && t1 <= 12 && !porch && !(t0 >= 8 && z >= 5 && z <= 9 && x >= -5 && x <= 5);
        if (now && here && now.t0 === t0 && now.t1 === t1) { now.s1 = s + 1; continue; }
        if (now) all.push(now);
        now = here ? { side, plane, s0: s, s1: s + 1, t0, t1 } : null;
      }
    }
  }
  return all;
}

/** What `make` lays, as dark as things are laid out of doors. */
function outdoors(m: Mason, make: (of: Mason) => void) {
  const of = new Mason();
  make(of);
  for (const [stuff, h] of of.heaps) {
    // Its glass is lit from within: by day hardly more than the stone about it, by night a row of small dawns.
    const to = m.heap(stuff), base = to.p.length / 3, k = stuff === 'glass' ? [0.5, 0.42, 0.34] : stuff === 'bronze' ? [0.9, 0.9, 0.9] : [DAY * 1.07, DAY, DAY * 0.9];
    for (const v of h.p) to.p.push(v); for (const v of h.n) to.n.push(v); h.c.forEach((v, q) => to.c.push(v * k[q % 3])); for (const v of h.i) to.i.push(v + base);
  }
}

/** A strip of blue tiles in gold with suns let into it, up a face. */
function rod(m: Mason, face: Face, c: number, w: number, lo: number, hi: number) {
  const out = lookOf(face), n = Math.max(1, Math.round((hi - lo) / 1.3));
  m.stone(face, c - w / 2, c + w / 2, lo, hi, { stuff: 'glaze', proud: 0.13, bevel: 0.02, tone: LAPIS });
  for (const e of [-1, 1]) m.stone(face, c + (e * w) / 2 - 0.045, c + (e * w) / 2 + 0.045, lo, hi, { stuff: 'bronze', proud: 0.17, bevel: 0.03, tone: GOLD });
  for (const t of [lo, hi]) m.stone(face, c - w / 2 - 0.045, c + w / 2 + 0.045, t - 0.045, t + 0.045, { stuff: 'bronze', proud: 0.17, bevel: 0.03, tone: GOLD });
  run(n, (k) => { const t = lo + ((k + 0.5) * (hi - lo)) / n; sun(m, face, c, t, w * 0.17, w * 0.42, 10, { proud: 0.165 }); m.flat('bronze', [face(c, t + 0.52, 0.14), face(c + 0.07, t + 0.65, 0.14), face(c, t + 0.78, 0.14), face(c - 0.07, t + 0.65, 0.14)], out, GOLD); });
}

/** Ivy, from the ground up a wall or down it from the eaves. */
function ivy(m: Mason, face: Face, s: number, t: number, long: number, up: boolean, seed: number) {
  const out = lookOf(face), n = Math.round(long * 6);
  run(3, (b) => run(n, (k) => {
    const q = k / n, d = (a: number) => dice(seed, b, k, a), at = s + Math.sin(q * 3.1 + b * 2.1 + seed) * 0.5 * q * long * 0.4 + (d(1) - 0.5) * (0.35 + 0.5 * (1 - q)), h = t + (up ? 1 : -1) * q * long * (1 - b * 0.22) + (d(2) - 0.5) * 0.3, r = 0.16 + 0.14 * d(3), a = (d(4) - 0.5) * 2.4;
    const p = (u: number, v: number, o: number) => face(at + (u * Math.cos(a) - v * Math.sin(a)) * r, h - (u * Math.sin(a) + v * Math.cos(a)) * r, 0.06 + 0.12 * d(5) + o * r), tone = dim(mix([0.1, 0.3, 0.05], [0.34, 0.56, 0.09], d(6)), 0.75 + 0.4 * d(7));
    m.flat('green', [p(0, -0.9, 0), p(-0.8, -0.1, 0.1), p(0, 1.1, 0.35)], out, dim(tone, 0.85)); m.flat('green', [p(0, -0.9, 0), p(0, 1.1, 0.35), p(0.8, -0.1, 0.1)], out, tone);
  }));
}

/** The shrine from without. */
export function mirrorFront(): Mason {
  const m = new Mason(), walls = stretches(), worn = new Set<string>(), key = (side: Side, plane: number, s: number, t: number) => `${side.join()}:${plane}:${s}:${t}`;
  const eaves = (x: number, h: number, z: number) => (h > 3 && !solid(x, h + 1, z) ? EAVES : null);
  // The walls, in the clothes of the rooms. A low stretch over a roof gets only the frieze and what fits under it.
  outdoors(m, (of) => walls.forEach(({ side, plane, s0, s1, t0, t1 }, n) => {
    const [i, , k] = side, top = t1 - 1, H = top - t0, long = s1 - s0, face: Face = i ? (s, t, o) => [plane + i * o, t0 + t, s0 + s] : (s, t, o) => [s0 + s, t0 + t, plane + k * o];
    if (H < 2 || long < 2) return;
    const free = (s: number) => { const [x, z] = cellOf(side, plane, s, 0), [ox, oz] = cellOf(side, plane, s, 1); return !solid(x, t0 + 1, z) && !solid(ox, t0 + 1, oz); };
    const door = (s: number) => { const [x, z] = cellOf(side, plane, s0 + Math.min(long - 1, Math.floor(s)), 0); return t0 === 0 && inWay(x + 0.5, 1.5, z + 0.5) ? 4 : 0; }, bays = Math.max(1, Math.round((long - 0.8) / 3));
    const lit = H > 5 && t0 === 0 && !(Math.abs(plane) > 11 && s0 < -11 && s1 < -9);
    dress(of, { face, long, h: H, seed: 5000 + n * 37, open: door, fill: (s) => (lit && i && Math.floor((s / long) * bays) % 2 === 0 ? 'window' : 'panel'), round: i ? [free(s0 - 1) ? 1 : 0, free(s1) ? 1 : 0] : [0, 0] });
    for (let s = s0; s < s1; s++) for (let t = t0; t < top; t++) worn.add(key(side, plane, s, t));
  }));
  const covered = (x: number, h: number, z: number, side: Side) => { const [i, , k] = side; return side[1] === 0 && worn.has(key(side, Math.round(i ? x : z), Math.floor(i ? z : x), Math.floor(h))) && (i !== 0 || k !== 0); };
  // What is left of its blocks: ashlar, eaves, roofs of blue tiles, and a yard of two marbles in a dark border.
  layPlan(m, {
    plan: mirrorPlan(), block: BLOCK_ID.tidestone, ground: GROUND, stuff: 'carved', edge: eaves, skip: (x, h, z, side) => skip(x, h, z, side) || inWay(x, h, z) || covered(x, h, z, side),
    paving: ([x, h, z]) => {
      if (h > 4) return { stuff: 'glaze', tone: dim(mix(LAPIS, TURQUOISE, dice(Math.round(x), Math.round(z), h) * 0.75), 0.5) };
      if (h > 0.5) return null;
      const rim = Math.min(x + 14, 21 - x, z + 39, 17 - z), ring = rim < 1.2 || (rim > 2.2 && rim < 3.2);
      return { stuff: 'floor', tone: dim(ring ? SLATE : (Math.floor((x + z) / 3) + Math.floor((x - z) / 3)) % 2 ? mix(IVORY, ROSE, 0.42) : mix(IVORY, CREAM, 0.5), 0.6) };
    },
    tone: (at, [, j]) => dim(at[1] > 11.4 && j === 0 ? mix(IVORY, GOLD, 0.45) : at[1] < 0 ? mix(IVORY, ROSE, 0.6) : IVORY, DAY),
  });
  outdoors(m, (of) => {
    const front: Face = (s, t, o) => [s, t, 14 + o], back: Face = (s, t, o) => [s, t, -37 - o];
    for (const f of [front, back]) frameOn(of, f, -1, 2, 4, FRAME, CREAM);
    for (const x of PORCH) pier(of, [x, x + 2], [15, 17], 6);
    // The gable: a low three-cornered front on the porch's roof, with the sun in it.
    const g: Face = (s, t, o) => [0.5 + s, 7 + t, 17.55 + o], w = 6.7, up = 2.9;
    of.flat('glaze', [g(-w, 0, 0), g(w, 0, 0), g(0, up, 0)], [0, 0, 1], LAPIS);
    of.flat('carved', [g(-w, 0, -1.3), g(w, 0, -1.3), g(0, up, -1.3)], [0, 0, -1], IVORY);
    const rake = [[-1.55, 0], [0.32, 0], [0.38, 0.12], [0.36, 0.26], [0.2, 0.3], [-1.5, 0.3], [-1.55, 0]] as const, gilt = [[0.3, -0.12], [0.36, -0.12], [0.36, 0], [0.3, 0]] as const, tiles = [[0.1, 0.27], [0.1, 0.34], [-1.42, 0.34], [-1.42, 0.27]] as const;
    for (const [section, stuff, tone] of [[rake, 'carved', IVORY], [gilt, 'bronze', GOLD], [tiles, 'glaze', dim(LAPIS, 0.7)]] as const) for (const e of [-1, 1]) of.loft(stuff, [[w + 0.35, -0.05], [w / 2, up / 2 + 0.03], [0, up + 0.1]].map(([s, t]) => section.map(([o, q]) => g(e * s, t + q, o))), tone, { inside: () => g(e * w * 0.5, up * 0.5 + 0.1, -0.1) });
    moulding(of, 'carved', g, -w - 0.2, w + 0.2, 0, [[-0.4, 0], [0.3, 0], [0.34, 0.12], [0.2, 0.2], [0, 0.2]], IVORY);
    sun(of, g, 0, 0.3, 0.62, 2.1, 17, { half: true, proud: 0.09 });
    for (const [x, h] of [[-w - 0.1, 0.2], [w + 0.1, 0.2], [0, up + 0.3]] as const) of.turned('bronze', g(x, h, -0.6), [[0.16, 0], [0.2, 0.08], [0.1, 0.16], [0.24, 0.36], [0.27, 0.5], [0.2, 0.68], [0.06, 0.8], [0.03, 1.15], [0, 1.3]], GOLD, { sides: 12 });
    // The frame of the sun mirror: blue and gold up every side of its two piers and along its lintel.
    for (const [x0, x1] of [[-5, -3], [4, 6]] as const) {
      for (const z of [6, 9]) { const e = z === 9 ? 1 : -1; rod(of, (s, t, o) => [(x0 + x1) / 2 + s, t, z + e * o], 0, 0.86, 8.5, 14.5); }
      for (const [x, e] of [[x0, -1], [x1, 1]] as const) for (const c of [6.75, 8.25]) rod(of, (s, t, o) => [x + e * o, t, c + s], 0, 0.7, 8.5, 14.5);
    }
    for (const z of [6, 9]) { const e = z === 9 ? 1 : -1, f: Face = (s, t, o) => [0.5 + s, t, z + e * o]; run(8, (k) => { const s = -3.5 + k; of.stone(f, s - 0.47, s + 0.47, 15.1, 15.9, { stuff: 'glaze', proud: 0.13, bevel: 0.02, tone: LAPIS }); sun(of, f, s, 15.18, 0.17, 0.62, 9, { half: true, proud: 0.17 }); }); }
    // The court's roof comes to a gold sun that stands on the last step.
    const c: P3 = [0.5, 15, -19];
    of.turned('bronze', c, [[1.1, 0], [1.16, 0.1], [0.9, 0.22], [0.5, 0.34], [0.34, 0.7], [0.5, 0.9], [0.3, 1.05], [0.24, 1.3]], GOLD, { sides: 24 });
    const disc: Face = (s, t, o) => [c[0] + s, c[1] + 2.45 + t, c[2] + o], behind: Face = (s, t, o) => [c[0] - s, c[1] + 2.45 + t, c[2] - o];
    for (const f of [disc, behind]) { of.flat('bronze', Array.from({ length: 28 }, (_, k) => f(Math.cos((k / 28) * Math.PI * 2) * 0.8, Math.sin((k / 28) * Math.PI * 2) * 0.8, 0.09)), lookOf(f), dim(GOLD, 1.15)); sun(of, f, 0, 0, 0.85, 1.7, 20, { proud: 0.06 }); }
  });
  // Ivy where the walls look away from the sun, thickest in the corners.
  walls.forEach(({ side: [i, , k], plane, s0, s1, t0, t1 }, n) => {
    if (t0 > 0 || t1 < 5) return;
    const face: Face = i ? (s, t, o) => [plane + i * o, t, s] : (s, t, o) => [s, t, plane + k * o], long = s1 - s0, shaded = i > 0 || k < 0;
    run(Math.round(long / (shaded ? 2.6 : 6)), (q) => {
      const s = s0 + 0.4 + dice(n, q, 1) ** (q % 2 ? 1.8 : 0.55) * (long - 0.8);
      if (inWay(...((): [number, number, number] => { const p = face(s, 1.5, -0.5); return [p[0], 1.5, p[2]]; })()) || (k !== 0 && Math.abs(s - 0.5) < 2.6)) return;
      const up = dice(n, q, 2) < 0.65; ivy(m, face, s, up ? 0 : t1 - 1.2, (up ? 0.35 : 0.25) * t1 + dice(n, q, 3) * 0.45 * t1, up, n * 31 + q);
    });
  });
  return m;
}
