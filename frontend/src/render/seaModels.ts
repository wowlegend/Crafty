// What grows on the bed of the sea (world/coverKinds.ts, placed by world/seaBed.ts), built as the land's plants are (coverShapes.ts). Under water
// red and yellow go first (underwaterMaterial.ts), so the corals are painted brighter than any flower.
import { TAU, add, blob, both, cross, dice, leaf, lin, mix3, mul, tube, unit, UP, PETAL_WHITE, type Dice, type Mesh, type V3 } from './coverShapes.ts';
import { mix, smoothstep } from '../utils/maths.ts';
import { KELP_TALL } from '../world/coverKinds.ts';

const KELP = lin('#56600E'), KELP_TIP = lin('#DE901C'), HOLDFAST = lin('#6B5A2C');
/** A giant kelp: ropes that rise from one root, and to every hand's breadth of them a long crinkled blade on a float (cutLeaf.ts), all of them streaming. */
export const kelp = () => both((m, near) => {
  const r = dice(211);
  for (let k = 0; k < (near ? 3 : 2); k++) {
    const a = k * 2.3, x = Math.cos(a) * 0.16, z = Math.sin(a) * 0.16, high = KELP_TALL * 0.8 * [1, 0.82, 0.66][k]!, turn = r() * TAU;
    const at = (t: number): V3 => [x + Math.sin(t * 4.2 + turn) * 0.13 * t, high * t, z + Math.cos(t * 3.4 + turn) * 0.13 * t], bend = (t: number) => high * t ** 1.4 * 0.55;
    const n = near ? 9 : 4;
    tube(m, Array.from({ length: n + 1 }, (_, i) => at(i / n)), (t) => 0.0065 * (1.25 - t * 0.7), (t) => mix3(HOLDFAST, KELP_TIP, t), { sides: 3, tint: 0.4, fx: (t) => [bend(t), 0.4, 0, 0] });
    const blades = near ? 46 : 36;
    for (let i = 0; i < blades; i++) {
      // The lower ones have rotted away, and toward the light they stand closer.
      const t = 0.08 + 0.92 * (i / (blades - 1)) ** 0.85, q = turn + i * 2.4 + r.in(-0.3, 0.3), tip = i > blades - 4, long = (tip ? 0.34 : mix(0.26, 0.44, Math.sin(Math.PI * Math.min(1, t * 1.05)))) * r.in(0.75, 1.25) * (near ? 1 : 1.15);
      leaf(m, { at: at(t), way: unit([Math.cos(q), tip ? 1.5 : r.in(0.1, 0.75), Math.sin(q)]), side: [-Math.sin(q), r.in(-0.5, 0.5), Math.cos(q)], long, wide: near ? 0.07 : 0.085, segs: near ? 4 : 3, droop: tip ? 0.25 : r.in(0.45, 0.95), fold: near && i % 3 ? 0.35 : 0,
        from: KELP, to: KELP_TIP, tint: 0.4, sap: 0.68, bend: bend(t), bendTo: bend(t) + long * 0.9, cut: 'kelp', own: r(), shape: (at) => Math.min(1, 0.45 + Math.sin(Math.PI * Math.min(1, at * 0.94)) ** 0.7 * 0.7) });
    }
  }
  tube(m, [[0, -0.12, 0], [0, 0.05, 0], [0, 0.16, 0]], (t) => mix(0.2, 0.06, t), () => HOLDFAST, { sides: near ? 7 : 4 });
});

/** Eelgrass: a tuft of long flat blades. */
export const eelgrass = () => both((m, near) => {
  const r = dice(223), deep = lin('#2F7A3A'), light = lin('#A6E05A');
  for (let k = 0; k < (near ? 22 : 9); k++) {
    const a = r() * TAU, d = 0.34 * Math.sqrt(r()), t = r() * TAU, long = r.in(0.45, 1);
    leaf(m, { at: [Math.cos(a) * d, -0.04, Math.sin(a) * d], way: unit([Math.cos(t) * 0.22, 1, Math.sin(t) * 0.22]), side: [-Math.sin(t), 0, Math.cos(t)], long, wide: near ? 0.036 : 0.08, segs: near ? 4 : 2, belly: 0.3, droop: 0.12, blunt: 0.3,
      from: mul(deep, 0.6), to: light, tint: 0.6, sap: 0.9, bend: 0, bendTo: long * 0.6 });
  }
});

/** How a coral shines by night: its tips, where it grows. */
const alight = (t: number) => 0.75 * smoothstep(0.55, 1, t);
function branch(m: Mesh, r: Dice, near: boolean, from: V3, way: V3, long: number, thick: number, depth: number, flat: V3 | null) {
  const bow = add(mul(way, long * 0.55), r.way(), long * 0.08), end = add(add(from, bow), unit(add(way, UP, flat ? 0.12 : 0.35)), long * 0.5), last = depth === 0;
  tube(m, near ? [from, add(from, bow), end] : [from, end], (t) => thick * mix(1, last ? 0.55 : 0.78, t), (t) => mul(mix3(mul(PETAL_WHITE, 0.62), PETAL_WHITE, last ? t : 0.25 + t * 0.2), 1), {
    sides: near ? (flat ? 4 : 6) : 3, tint: last ? 0.85 : 1, fx: (t) => [0, 0.25, last ? alight(t) : 0, 0],
  });
  if (last && near) { // a round pale tip
    blob(m, 0, (d) => add(end, d, thick * 0.62), () => PETAL_WHITE, { tint: 0.35, fx: () => [0, 0.3, 0.8, 0] });
  }
  if (last) return;
  const kids = depth === 2 ? 3 : 2, u = unit(flat ? cross(way, flat) : cross(way, r.way())), w = cross(u, way);
  for (let k = 0; k < kids; k++) {
    const q = flat ? 0 : (k / kids) * TAU + r.in(-0.4, 0.4), s = flat ? k - (kids - 1) / 2 : 1;
    const out = flat ? mul(u, s * (kids === 2 ? 1.25 : 0.75)) : add(mul(u, Math.cos(q)), w, Math.sin(q));
    branch(m, r, near, end, unit(add(way, out, r.in(0.55, 0.85))), long * r.in(0.68, 0.85), thick * 0.74, depth - 1, flat);
  }
}
/** Staghorn: a thicket of antlers. */
export const staghorn = () => both((m, near) => {
  const r = dice(227), n = near ? 6 : 5;
  for (let k = 0; k < n; k++) { const a = (k / n) * TAU + r.in(-0.3, 0.3); branch(m, r, near, [Math.cos(a) * 0.1, -0.06, Math.sin(a) * 0.1], unit([Math.cos(a) * 0.75, 1, Math.sin(a) * 0.75]), r.in(0.24, 0.34), 0.075, 2, null); }
});
/** A sea fan: one flat tree across the current. */
export const seafan = () => both((m, near) => {
  const r = dice(229);
  for (const [a, tall] of [[0, 0.42], [0.55, 0.36], [-0.6, 0.36]] as const) branch(m, r, near, [0, -0.05, 0], unit([Math.sin(a), Math.cos(a), 0.04]), tall, 0.036, near ? 3 : 2, [0, 0, 1]);
});

/** Brain coral: a boulder of folds, pale along their crests. */
export const braincoral = () => both((m, near) => {
  const fold = (d: V3) => Math.sin(d[0]! * 13 + Math.sin(d[2]! * 9) * 2.4) * Math.cos(d[2]! * 12 + Math.sin(d[1]! * 8) * 2.1);
  for (const [x, z, s] of [[0, 0, 0.52], [0.52, 0.2, 0.28], [-0.38, 0.4, 0.22]] as const) {
    const first: number[] = [];
    blob(m, near ? (s > 0.5 ? 3 : 2) : 1, (d) => { const f = fold(d); first.push(f); const k = s * (1 + 0.045 * f); return [x + d[0]! * k, Math.max(-0.08, d[1]! * k * 0.78 + s * 0.22), z + d[2]! * k]; },
      (_v, n, i) => mul(mix3(mul(PETAL_WHITE, 0.4), PETAL_WHITE, smoothstep(-0.4, 0.7, first[i]!)), 0.75 + 0.25 * n[1]!), { tint: 1, fx: () => [0, 0.2, 0.12, 0] });
  }
});

/** A table coral: one broad plate on a short foot, with a smaller one under its edge. */
export const tablecoral = () => both((m, near) => {
  const r = dice(233), sides = near ? 44 : 14;
  for (const [x, z, y, wide] of [[0, 0, 0.62, 0.95], [0.62, 0.42, 0.34, 0.5]] as const) {
    tube(m, [[x * 0.7, -0.08, z * 0.7], [x * 0.9, y * 0.6, z * 0.9], [x, y, z]], (t) => mix(0.12, 0.2, t) * wide, () => mul(PETAL_WHITE, 0.5), { sides: near ? 8 : 5, tint: 1 });
    const edge = Array.from({ length: sides }, (_, k) => { const a = (k / sides) * TAU; return wide * (1 + 0.08 * Math.sin(a * 3 + y * 9) + 0.05 * Math.sin(a * 5 + y * 4) + 0.025 * Math.sin(a * 11) + r.in(-0.012, 0.012)); });
    const rings = [[0.12, -0.02, -1], [0.92, 0.05, -1], [1, 0.09, 0], [0.9, 0.11, 1], [0.45, 0.05, 1]] as const;
    let last: number[] | null = null;
    for (const [share, up, face] of rings) {
      const ring = edge.map((e, k) => {
        const a = (k / sides) * TAU, d = [Math.cos(a), 0, Math.sin(a)], rib = 1 + 0.12 * (k % 2 ? 1 : -1) * share;
        return m.v([x + d[0]! * e * share, y + up * wide * rib, z + d[2]! * e * share], unit(add(mul(d, face === 0 ? 1 : 0.25), UP, face || 0.3)), mul(PETAL_WHITE, face < 0 ? 0.42 : mix(0.68, 1, share)), face < 0 ? 1 : 0.9, [0, 0.35, share > 0.85 ? 0.7 : 0, 0]);
      });
      if (last) for (let k = 0; k < sides; k++) { const q = (k + 1) % sides; m.t(last[k]!, ring[k]!, last[q]!); m.t(last[q]!, ring[k]!, ring[q]!); }
      last = ring;
    }
    const heart = m.v([x, y + 0.03 * wide, z], UP, mul(PETAL_WHITE, 0.6), 1, [0, 0.3, 0, 0]);
    for (let k = 0; k < sides; k++) m.t(last![k]!, heart, last![(k + 1) % sides]!);
  }
});

/** Tube sponges: a cluster of open chimneys, dark inside. */
export const spongetubes = () => both((m, near) => {
  const r = dice(239), sides = near ? 10 : 6;
  for (let k = 0; k < 7; k++) {
    const a = k * 2.4, d = 0.12 * Math.sqrt(k), high = r.in(0.35, 0.95) * (k === 0 ? 1.15 : 1), wide = r.in(0.06, 0.1), lean = mul([Math.cos(a), 0, Math.sin(a)], 0.18 * high);
    const path: V3[] = [[Math.cos(a) * d, -0.06, Math.sin(a) * d], add([Math.cos(a) * d, high * 0.5, Math.sin(a) * d], lean, 0.4), add([Math.cos(a) * d, high, Math.sin(a) * d], lean)];
    const { 2: mouth } = tube(m, path, (t) => wide * mix(0.75, 1.2, t), (t) => mul(PETAL_WHITE, mix(0.5, 1, t)), { sides, tint: 1, bumps: near ? (j, t) => 1 + 0.07 * Math.sin(j * 2.6 + t * 9) : null, fx: (t) => [0, 0.3, 0.5 * smoothstep(0.7, 1, t), 0] });
    const deep = m.v(add(mouth!.c, mouth!.w, -wide * 1.3), mouth!.w, mul(PETAL_WHITE, 0.12), 1, [0, 0.1, 0.5, 0]);
    for (let j = 0; j < sides; j++) { const [p, q] = [mouth!.ring[j]!, mouth!.ring[(j + 1) % sides]!].map((v) => m.v(m.p.slice(v * 3, v * 3 + 3), mouth!.w, mul(PETAL_WHITE, 0.7), 1, [0, 0.2, 0.5, 0])); m.t(p!, q!, deep); }
  }
});

/** An anemone: a skirt of soft arms, each with a bright bead, that never holds still. */
export const anemone = () => both((m, near) => {
  const r = dice(241), arms = near ? 34 : 14;
  tube(m, [[0, -0.06, 0], [0, 0.08, 0], [0, 0.17, 0]], (t) => mix(0.17, 0.2, t), (t) => mul(PETAL_WHITE, mix(0.4, 0.65, t)), { sides: near ? 9 : 5, tint: 1 });
  for (let k = 0; k < arms; k++) {
    const a = k * 2.39996, d = 0.19 * Math.sqrt((k + 0.5) / arms), out = [Math.cos(a), 0, Math.sin(a)], long = r.in(0.24, 0.36), from: V3 = [out[0]! * d, 0.15, out[2]! * d], way = unit(add(mul(out, 0.3 + d * 4), UP));
    const mid = add(from, way, long * 0.55), end = add(add(mid, way, long * 0.35), out, long * 0.16);
    tube(m, near ? [from, mid, end] : [from, end], (t) => 0.019 * (1.15 - t * 0.5), (t) => mul(PETAL_WHITE, mix(0.6, 1, t)), { sides: 3, tint: 1, fx: (t) => [t * t * 0.5, 0.7, 0.3 * t, 0] });
    if (near) blob(m, 0, (q) => add(end, q, 0.021), () => PETAL_WHITE, { tint: 0.25, fx: () => [0.5, 0.5, 1, 0] });
  }
});

/** A starfish that has crawled up on the sand. */
export const starfish = () => both((m, near) => {
  const arms = 5, steps = near ? 5 : 2;
  const top = m.v([0, 0.075, 0], UP, PETAL_WHITE, 1, [0, 0.2, 0, 0]);
  for (let k = 0; k < arms; k++) {
    const a = (k / arms) * TAU, d: V3 = [Math.cos(a), 0, Math.sin(a)], s: V3 = [-Math.sin(a), 0, Math.cos(a)];
    let last = [-1, 0, 1].map((e) => { const q = a + (e * TAU) / arms / 2, l = e ? 0.095 : 0.06; return e ? m.v([Math.cos(q) * l, 0.012, Math.sin(q) * l], unit([Math.cos(q), 0.8, Math.sin(q)]), mul(PETAL_WHITE, 0.6), 1) : m.v(add(mul(d, l), UP, 0.07), UP, PETAL_WHITE, 0.8); });
    m.t(top, last[1]!, last[0]!); m.t(top, last[2]!, last[1]!);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps, l = mix(0.09, 0.34, t), w = 0.07 * (1 - t * 0.82), bow = 0.07 * t * t * Math.sin(k * 2.1), at = add(mul(d, l), s, bow);
      const row = [m.v(add(at, s, -w), unit(add(mul(s, -1), UP, 0.8)), mul(PETAL_WHITE, 0.6), 1), m.v(add(at, UP, 0.062 * (1 - t * 0.75)), UP, mul(PETAL_WHITE, i % 2 ? 1 : 0.85), 0.8), m.v(add(at, s, w), unit(add(s, UP, 0.8)), mul(PETAL_WHITE, 0.6), 1)];
      for (let j = 0; j < 2; j++) { m.t(last[j]!, last[j + 1]!, row[j]!); m.t(last[j + 1]!, row[j + 1]!, row[j]!); }
      last = row;
    }
  }
});
