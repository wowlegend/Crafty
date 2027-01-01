// What grows on a cliff and hangs down it (world/coverKinds.ts, placed by world/cliffSide.ts), built as the land's plants are (coverShapes.ts).
// On all of them +z is the way down. A pine stands upright, whatever the slope; what hangs lies on the rock, so there y is the way out of it.
import { TAU, add, both, cross, dice, dot, lin, mix3, mul, tube, unit, UP, PETAL_WHITE, type Mesh, type V3 } from './coverShapes.ts';
import { LAYER } from './trees/leafLayers.ts';
import { CUTS } from './cutLeaf.ts';
import { mix, smoothstep } from '../utils/maths.ts';

/** A leafy twig's picture as a card of two or four triangles, its foot at `at`. */
function card(m: Mesh, at: V3, way: V3, right: V3, long: number, wide: number, rows: number, layer: number, from: V3, to: V3, { bow = 0, sway = 0.1, sap = 0.7, lift = UP }: { bow?: number; sway?: number; sap?: number; lift?: V3 } = {}) {
  const face = unit(cross(right, way)), first = m.count;
  for (let k = 0; k <= rows; k++) for (const u of [-1, 1]) {
    const t = k / rows, p = add(add(add(at, way, long * t), right, u * wide * 0.5), lift, bow * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.1)));
    m.v(p, unit(add(add(mul(dot(face, lift) < 0 ? mul(face, -1) : face, 0.5), lift), right, u * 0.45)), mix3(from, to, t), 1, [sway * (0.2 + t), sap, 0, 0], [u * 0.5 + 0.5, t, layer]);
  }
  for (let k = 0; k < rows; k++) { const o = first + k * 2; m.t(o, o + 1, o + 3); m.t(o, o + 3, o + 2); }
}

/** Ivy: a mat of leaves on the rock, thick where it is rooted, that runs down it in ropes on brown stems, side by side and over each other. */
export const ivy = () => both((m, near) => {
  const r = dice(313), deep = lin('#26592F'), light = lin('#64A142'), wood = lin('#4A3B26');
  const ropes = Array.from({ length: near ? 11 : 6 }, (_, k) => {
    const x = ((k * 0.618) % 1 - 0.5) * 2.1, long = r.in(1.1, 2.7) * (1 - Math.abs(x) * 0.32), z = r.in(-0.35, 0.2), aside = r.in(-0.16, 0.16), wave = r() * TAU;
    return { x, long, z, aside, at: (t: number): V3 => [x + aside * long * t + 0.07 * Math.sin(wave + t * 7), 0.05, z + long * t] };
  });
  for (const { x, z, long, aside } of ropes) {
    const roll = r.in(-0.35, 0.35);
    card(m, [x, 0.07 + r() * 0.07, z], unit([aside, -0.03, 1]), unit([1, roll, -aside]), long, (near ? 0.6 : 1.05) * r.in(0.85, 1.15), near ? 5 : 2, LAYER.vine, mix3(deep, light, r.in(0.05, 0.3)), mix3(deep, light, r.in(0.5, 0.9)), { bow: 0.12, sway: 0.07 });
  }
  // A stem is thin where it comes out from under the leaves: its end stood over them like a peg.
  if (near) for (const { at } of ropes) tube(m, [add(at(0.15), UP, -0.06), at(0.24), at(0.42), at(0.66), at(0.92)], (t: number) => 0.019 * Math.min(1, 0.15 + t * 4) * (1 - 0.7 * t), () => wood, { sides: 3 });
  // The leaves themselves, each flat to the rock with its tip down, smaller and fewer toward the end of a rope.
  for (let k = 0; k < (near ? 74 : 16); k++) {
    const rope = ropes[k % ropes.length]!, t = r() ** 1.5, [px, , pz] = rope.at(t), a = r.in(-1, 1), way = unit([Math.sin(a), r.in(0.04, 0.4), Math.cos(a)]), s = (near ? 1 : 1.9) * (1 - 0.4 * t), lit = r();
    card(m, [px! + r.in(-0.17, 0.17) * (1 - t * 0.5), 0.05 + r() * 0.07, pz!], way, unit(cross(way, add(UP, r.way(), 0.4))), r.in(0.26, 0.42) * s, 0.36 * s, 1, LAYER.broad2, mix3(deep, light, lit * 0.35), mix3(deep, light, 0.35 + lit * 0.65));
  }
});

/** A cushion of small flowers (rock cress): so many that hardly a leaf shows, thick where it is rooted and spilling down the rock below in tongues. */
export const cushion = () => both((m, near) => {
  const r = dice(317), leaves = lin('#6E9A4E'), n = near ? 320 : 80, LONG = 1.35, ONE = -CUTS.cress - 0.2, BANK = -CUTS.cress - 0.7;
  // Across from -1 to 1 and down from 0 to 1. Its lower edge is in three tongues, no two as long.
  const lie = (u: number, t: number): { p: V3; up: V3 } => {
    const tongue = 0.72 + 0.28 * Math.cos(u * 6.4 + 0.7) - 0.18 * u, wide = 0.5 * Math.sqrt(Math.max(0, 1 - (1 - Math.min(1, t * 3.4 + 0.06)) ** 2)) * (1 - 0.35 * t);
    const high = 0.2 * (1 - t * 0.7) * Math.sqrt(Math.max(0, 1 - u * u)) * Math.sqrt(Math.max(0, Math.min(1, t * 6) * Math.min(1, (1 - t) * 5)));
    return { p: [u * wide + 0.06 * Math.sin(t * 7), high, -0.25 + t * LONG * tongue], up: unit([u * 0.8, 1, mix(-0.6, 0.55, Math.min(1, t * 2.4))]) };
  };
  // Under the flowers that stand out of it lie more of them, with some green between.
  const rows = near ? 12 : 7, cols = near ? 12 : 8, first = m.count;
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
    const { p, up } = lie((i / cols) * 2 - 1, j / rows), edge = i === 0 || i === cols || j === 0 || j === rows, green = edge ? 0.9 : r() ** 2.4 * (near ? 0.75 : 0.65);
    m.v([p[0]!, p[1]! - 0.012, p[2]!], unit(add(up, r.way(), near ? 0.25 : 0.1)), mix3(mul(PETAL_WHITE, near ? r.in(0.6, 0.85) : r.in(0.34, 0.6)), mul(leaves, 0.7), green), 1 - green, [0.02, 0.35, 0, 0], [(i / cols) * 17, (j / rows) * 27, BANK]);
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const o = first + j * (cols + 1) + i, q = o + cols + 1; m.t(o, q, o + 1); m.t(o + 1, q, q + 1); }
  for (let k = 0; k < n; k++) {
    const t = mix(0.04, 0.99, ((k + 0.5) / n) ** 0.9), u = (((k * 0.618034) % 1) * 2 - 1) * 0.98, { p, up } = lie(u, t), size = (near ? 0.031 : 0.047) * r.in(0.75, 1.25), tone = r.in(0.72, 1.12), dyed = r.in(0.55, 1); // some have paled
    const way = unit(add(up, r.way(), 0.4)), s = unit(cross(way, Math.abs(way[1]!) > 0.95 ? [1, 0, 0] : UP)), q = cross(way, s), spin = r() * TAU, at = add(p, up, r.in(0.002, 0.02));
    const d = add(mul(s, Math.cos(spin)), q, Math.sin(spin)), e = cross(way, d), first = m.count;
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) m.v(add(add(at, d, u * size), e, v * size), way, mul(PETAL_WHITE, tone), dyed, [0.03, 0.55, 0, 0], [u * 0.5 + 0.5, v * 0.5 + 0.5, ONE]);
    m.t(first, first + 1, first + 2); m.t(first, first + 2, first + 3);
  }
});

/** A pine that took root in a crack: it leans out over the drop, turns up to the light, and carries its needles in a few flat pads. */
export const rockpine = () => both((m, near) => {
  const r = dice(331), bark = lin('#7A5A44'), dark = lin('#2B6138'), light = lin('#9CC65A');
  const line: V3[] = [[0, -0.5, -0.5], [0, 0, 0], [0.08, 0.34, 0.5], [0.0, 0.85, 0.82], [-0.2, 1.4, 0.8], [-0.12, 1.95, 1.0], [0.02, 2.3, 1.05]];
  const at = (t: number): V3 => { const f = t * (line.length - 1), k = Math.min(line.length - 2, Math.floor(f)); return mix3(line[k]!, line[k + 1]!, f - k); };
  tube(m, near ? line : [line[1]!, line[3]!, line[4]!, line[6]!], (t) => 0.115 * (1 - t * 0.86), (t, j) => mul(bark, 0.7 + 0.3 * t + 0.08 * (j % 3)), { sides: near ? 7 : 4, bark: { layer: LAYER.barkPine, round: 1, tile: 0.7 }, fx: (t) => [t * t * 0.12, 0, 0, 0] });
  const pads: [number, number, number, number][] = [[0.52, 0.72, 0.25, 0.42], [0.6, -0.66, 0.2, 0.46], [0.7, 0.42, 0.5, 0.4], [0.8, -0.44, -0.22, 0.38], [0.87, 0.34, -0.12, 0.34], [1, 0, 0.05, 0.42]];
  for (const [t, x, z, wide] of pads) {
    const root = at(t), hub = add(root, [x, 0.12, z]);
    if (near && t < 1) tube(m, [root, add(root, [x * 0.5, 0.0, z * 0.5]), hub], (u) => 0.03 * (1 - u * 0.6), () => mul(bark, 0.85), { sides: 4, fx: () => [0.08, 0, 0, 0] });
    const n = near ? 15 : 6;
    for (let k = 0; k < n; k++) {
      const a = k * 2.39996 + x * 5, out = Math.sqrt((k + 0.4) / n), d: V3 = [Math.cos(a), 0, Math.sin(a)], foot = add(add(hub, d, wide * 0.55 * out), UP, 0.16 * (1 - out * out) - 0.04), way = unit(add(add(d, UP, mix(1.5, 0.28, out)), r.way(), 0.25));
      const right = unit(cross(way, add(UP, r.way(), 0.6))), lit = smoothstep(0, 1, 0.35 + 0.4 * (1 - out) + r.in(-0.1, 0.25));
      card(m, foot, way, right, (near ? 0.52 : 0.74) * r.in(0.85, 1.2), near ? 0.52 : 0.78, 1, LAYER.clump, mix3(dark, light, lit * 0.55), mix3(dark, light, lit), { sway: 0.12, bow: 0.03, sap: 0.5 });
    }
  }
});
