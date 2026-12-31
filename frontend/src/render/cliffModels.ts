// What stands out of a cliff and hangs down it (world/coverKinds.ts, placed by world/cliffSide.ts), built as the land's plants are (coverShapes.ts).
// On all of them +z is the way down. A crag and a pine stand upright, whatever the slope; what hangs lies on the rock, so there y is the way out of it.
import { TAU, add, both, cross, dice, dot, leaf, lin, mix3, mul, sub, tube, unit, STONE, UP, PETAL_WHITE, type Dice, type Mesh, type V3 } from './coverShapes.ts';
import { LAYER } from './trees/leafLayers.ts';
import { CRAG_BLOCKS, CRAG_CORNERS } from '../world/crag.ts';
import { mix, smoothstep } from '../utils/maths.ts';

/**
 * A block of a crag: beds show in its sides as ridges and grooves; it is undercut at its foot and worn at its rim. What lies on its top is the
 * land's own (turf, snow, sand), and by the eye blades of it hang over the edge.
 */
function block(m: Mesh, near: boolean, r: Dice, { middle: [mx, mz], heart: top, corner }: (typeof CRAG_BLOCKS)[number]) {
  const point = (k: number, wide: number, t: number) => corner(k, t, wide);
  /** Its beds from foot to rim: [how high, how far out, how light]. */
  const rows: (readonly [number, number, number])[] = [[0, 0.86, 0.46]];
  if (near) { const t = r.in(0.3, 0.62); rows.push([0.1, 0.96, 0.8], [t, 1, 0.94], [t + 0.035, 0.955, 0.62], [t + 0.12, 0.985, 0.92]); } else rows.push([0.45, 1, 0.84]);
  rows.push([0.93, 1, 1.04], [1, 0.95, 1.26]);
  const crown: number[] = [];
  for (let k = 0; k < CRAG_CORNERS; k++) {
    const [p0, p1] = [point(k, 1, 0.5), point(k + 1, 1, 0.5)], flat = unit(cross(sub(p1, p0), UP)), way = dot(flat, sub(mul(add(p0, p1), 0.5), [mx, p0[1]!, mz])) < 0 ? mul(flat, -1) : flat, tone = r.in(-0.14, 0.14);
    let last: number[] | null = null;
    rows.forEach(([t, wide, light], j) => {
      const rim = j === rows.length - 1, under = j > 0 && wide < rows[j - 1]![1] && !rim;
      const now = [k, k + 1].map((q) => { const lit = light + tone + 0.05 * Math.sin(q * 5.3 + j * 2.1); return m.v(point(q, wide, t), unit([way[0]!, rim ? 1 : j === 0 ? -0.4 : under ? 0.5 : -0.05, way[2]!]), [lit * mix(0.95, 1.02, t), lit, lit * mix(1.05, 0.97, t)], 1, [0, STONE, 0, rim ? 0.6 : 0]); });
      if (last) { m.t(last[0]!, now[0]!, last[1]!); m.t(last[1]!, now[0]!, now[1]!); }
      last = now;
    });
    crown.push(m.v(point(k, 0.95, 1), unit([way[0]! * 0.2, 1, way[2]! * 0.2]), [1.05, 1.05, 1], 1, [0, STONE, 0, r.in(0.3, 1)]));
  }
  const heart = m.v(top, UP, [1.05, 1.05, 1], 1, [0, STONE, 0, 1]);
  crown.forEach((v, k) => m.t(v, heart, crown[(k + 1) % crown.length]!));
  // Tufts all over its top, thickest along the two sides that look down the slope, where they hang over.
  if (near) for (let k = 0; k < 26; k++) {
    const over = k % 2 === 0, q = over ? r.in(0, 3.2) : r.in(0, 8), j = Math.floor(q), p = mix3(top, mix3(point(j, 0.95, 1), point(j + 1, 0.95, 1), q - j), over ? r.in(0.88, 1) : Math.sqrt(r()) * 0.9);
    const out = unit([p[0]! - mx, 0, p[2]! - mz]), rise = over ? r.in(0.5, 1.8) : r.in(1.5, 4);
    for (let b = 0; b < 4; b++) leaf(m, { at: add(p, [r.in(-0.06, 0.06), -0.015, r.in(-0.06, 0.06)]), way: unit(add(add(out, UP, rise), r.way(), 0.6)), long: r.in(0.16, 0.38), wide: 0.03, segs: 1, belly: 0.3, droop: over ? r.in(0.4, 0.9) : 0.25, from: lin('#5E8A3C'), to: lin('#A9CB5E'), sap: 0.8, bend: 0, bendTo: 0.09, moss: 1 });
  }
}
export const crag = () => both((m, near) => { const r = dice(311); for (const b of CRAG_BLOCKS) block(m, near, r, b); });

/** A leafy twig's picture as a card of two or four triangles, its foot at `at`. */
function card(m: Mesh, at: V3, way: V3, right: V3, long: number, wide: number, rows: number, layer: number, from: V3, to: V3, { bow = 0, sway = 0.1, sap = 0.7, lift = UP }: { bow?: number; sway?: number; sap?: number; lift?: V3 } = {}) {
  const face = unit(cross(right, way)), first = m.count;
  for (let k = 0; k <= rows; k++) for (const u of [-1, 1]) {
    const t = k / rows, p = add(add(add(at, way, long * t), right, u * wide * 0.5), lift, bow * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.1)));
    m.v(p, unit(add(add(mul(dot(face, lift) < 0 ? mul(face, -1) : face, 0.5), lift), right, u * 0.45)), mix3(from, to, t), 1, [sway * (0.2 + t), sap, 0, 0], [u * 0.5 + 0.5, t, layer]);
  }
  for (let k = 0; k < rows; k++) { const o = first + k * 2; m.t(o, o + 1, o + 3); m.t(o, o + 3, o + 2); }
}

/** Ivy: ropes of leaves that come out of a crack and hang down the rock, side by side and over each other. */
export const ivy = () => both((m, near) => {
  const r = dice(313), deep = lin('#2F6B2E'), light = lin('#86BE48');
  for (let k = 0; k < (near ? 14 : 6); k++) {
    const x = ((k * 0.618) % 1 - 0.5) * 2.1, long = r.in(1.1, 2.7) * (1 - Math.abs(x) * 0.32), z = r.in(-0.35, 0.3), aside = r.in(-0.16, 0.16);
    const way = unit([aside, -0.03, 1]), roll = r.in(-0.35, 0.35), right = unit([1, roll, -aside]);
    card(m, [x, 0.07 + r() * 0.09, z], way, right, long, (near ? 0.62 : 1) * r.in(0.85, 1.15), near ? 5 : 2, LAYER.vine, mix3(deep, light, r.in(0.1, 0.4)), mix3(deep, light, r.in(0.6, 1)), { bow: 0.12, sway: 0.07 });
  }
  if (near) for (let k = 0; k < 16; k++) {
    const a = r.in(-1.1, 1.1), at: V3 = [((k * 0.618) % 1 - 0.5) * 1.9, 0.04, r.in(-0.4, 0.35)], way = unit([Math.sin(a), r.in(0.25, 0.7), Math.cos(a) * 0.8]), t = r();
    card(m, at, way, unit(cross(way, add(UP, r.way(), 0.5))), r.in(0.3, 0.44), 0.36, 1, LAYER.broad2, mix3(deep, light, t * 0.4), mix3(deep, light, 0.5 + t * 0.5));
  }
});

/** A cushion of small flowers (rock cress): so many that hardly a leaf shows, thick where it is rooted and spilling down the rock below in tongues. */
export const cushion = () => both((m, near) => {
  const r = dice(317), leaves = lin('#6E9A4E'), n = near ? 170 : 70, LONG = 1.35;
  // Across from -1 to 1 and down from 0 to 1. Its lower edge is in three tongues, no two as long.
  const lie = (u: number, t: number): { p: V3; up: V3 } => {
    const tongue = 0.72 + 0.28 * Math.cos(u * 6.4 + 0.7) - 0.18 * u, wide = 0.5 * Math.sqrt(Math.max(0, 1 - (1 - Math.min(1, t * 3.4 + 0.06)) ** 2)) * (1 - 0.35 * t);
    const high = 0.2 * (1 - t * 0.7) * Math.sqrt(Math.max(0, 1 - u * u)) * Math.sqrt(Math.max(0, Math.min(1, t * 6) * Math.min(1, (1 - t) * 5)));
    return { p: [u * wide + 0.06 * Math.sin(t * 7), high, -0.25 + t * LONG * tongue], up: unit([u * 0.8, 1, mix(-0.6, 0.55, Math.min(1, t * 2.4))]) };
  };
  // Under the flowers that stand out of it lie more of them, with some green between.
  const rows = near ? 12 : 7, cols = near ? 12 : 8, first = m.count;
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
    const { p, up } = lie((i / cols) * 2 - 1, j / rows), edge = i === 0 || i === cols || j === 0 || j === rows, green = edge ? 0.9 : r() ** 1.6 * (near ? 0.8 : 0.65);
    m.v([p[0]!, p[1]! - 0.012, p[2]!], unit(add(up, r.way(), near ? 0.25 : 0.1)), mix3(mul(PETAL_WHITE, r.in(0.34, 0.6)), mul(leaves, 0.7), green), 1 - green, [0.02, 0.35, 0, 0]);
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const o = first + j * (cols + 1) + i, q = o + cols + 1; m.t(o, q, o + 1); m.t(o + 1, q, q + 1); }
  for (let k = 0; k < n; k++) {
    const t = mix(0.04, 0.99, ((k + 0.5) / n) ** 0.9), u = (((k * 0.618034) % 1) * 2 - 1) * 0.98, { p, up } = lie(u, t), size = (near ? 0.036 : 0.047) * r.in(0.75, 1.25), tone = r.in(0.72, 1.12), dyed = r.in(0.55, 1); // some have paled
    const way = unit(add(up, r.way(), 0.4)), s = unit(cross(way, Math.abs(way[1]!) > 0.95 ? [1, 0, 0] : UP)), q = cross(way, s), spin = r() * TAU, at = add(p, up, r.in(0.002, 0.02));
    // Four round petals, as one cross of two lozenges.
    for (let j = 0; j < (near ? 2 : 1); j++) {
      const a = spin + (j * TAU) / 4, d = add(mul(s, Math.cos(a)), q, Math.sin(a)), e = cross(way, d), fx = [0.03, 0.55, 0, 0], broad = near ? 0.55 : 0.85;
      const [c0, c1, c2, c3] = [m.v(add(at, d, -size), way, mul(PETAL_WHITE, tone), dyed, fx), m.v(add(at, e, size * broad), way, mul(PETAL_WHITE, tone * 0.74), dyed, fx), m.v(add(at, e, -size * broad), way, mul(PETAL_WHITE, tone * 0.74), dyed, fx), m.v(add(at, d, size), way, mul(PETAL_WHITE, tone), dyed, fx)];
      m.t(c0, c1, c2); m.t(c1, c3, c2);
    }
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
    const n = near ? 17 : 6;
    for (let k = 0; k < n; k++) {
      const a = k * 2.39996 + x * 5, out = Math.sqrt((k + 0.4) / n), d: V3 = [Math.cos(a), 0, Math.sin(a)], foot = add(add(hub, d, wide * 0.55 * out), UP, 0.16 * (1 - out * out) - 0.04), way = unit(add(add(d, UP, mix(1.5, 0.28, out)), r.way(), 0.25));
      const right = unit(cross(way, add(UP, r.way(), 0.6))), lit = smoothstep(0, 1, 0.35 + 0.4 * (1 - out) + r.in(-0.1, 0.25));
      card(m, foot, way, right, (near ? 0.36 : 0.62) * r.in(0.85, 1.2), near ? 0.3 : 0.6, 1, LAYER.spray, mix3(dark, light, lit * 0.55), mix3(dark, light, lit), { sway: 0.12, bow: 0.03, sap: 0.5 });
    }
  }
});
