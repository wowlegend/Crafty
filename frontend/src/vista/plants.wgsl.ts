import { FRAME, KEEP, MATHS, TABLES, WIND } from './common.wgsl.ts';
import { GROUP, NEAR, ROOM } from './grass.ts';
import { TILE } from './standins.ts';

/** Per kind of leaf: light through, gloss, roughness, hue, saturation, brightness, how much brighter the light that comes through is. */
const KINDS = /* wgsl */ `
struct Kind { trans: f32, spec: f32, rough: f32, gain: f32, hue: vec2f, sat: vec2f, val: vec2f, thue: f32, tsat: f32, pale: f32 };
fn kind(m: u32) -> Kind {
  switch m {
    case 0u: { return Kind(.493, .38, .38, 1.35, vec2f(-.0615, .012), vec2f(1.26, 0.), vec2f(.42, .22), -.006, 1.02, 0.); }   // grass
    case 1u: { return Kind(.609, .45, .36, 1.6, vec2f(-.019, .02), vec2f(1.04, -.1), vec2f(.92, .2), -.006, 1.02, 1.); }      // leaf
    case 2u: { return Kind(.62, .45, .38, 1.6, vec2f(-.019, .02), vec2f(1.04, -.1), vec2f(.92, .2), -.006, 1.02, 1.); }       // birch
    case 3u: { return Kind(.348, .3, .5, 1.2, vec2f(-.019, .02), vec2f(1.04, -.1), vec2f(.92, .2), -.006, 1.02, 0.); }        // needle
    case 4u: { return Kind(.609, .3, .5, 1.5, vec2f(-.019, .02), vec2f(1.04, -.1), vec2f(.92, .2), -.006, 1.02, 0.); }        // fern
    default: { return Kind(.4, .25, .55, 1., vec2f(0.), vec2f(1., 0.), vec2f(1., 0.), 0., 1., 0.); }                          // petal
  }
}
`;

const VARY = /* wgsl */ `
struct V { @builtin(position) pos: vec4f, @location(0) P: vec3f, @location(1) n: vec3f, @location(2) col: vec3f, @location(3) @interpolate(flat) m: u32, @location(4) @interpolate(flat) own: vec4f, @location(5) now: vec3f, @location(6) was: vec3f };
struct D { @builtin(position) pos: vec4f };
struct Depth { viewProj: mat4x4f };
@group(2) @binding(0) var<uniform> depthView: Depth;
`;

const CARD = /* wgsl */ `
struct Card { w: array<u32, 5> };
@group(1) @binding(4) var<storage, read> cards: array<Card>;
@group(1) @binding(5) var<storage, read> shapes: array<vec4f>;      // across, along, tone, _ : 20 to a shape
fn colour(c: u32) -> vec3f { let q = unpack4x8unorm(c).rgb; return q * q; }
struct Pt { P: vec3f, n: vec3f, col: vec3f, m: u32, own: vec4f, i: u32, up: f32 };
fn cardPoint(vi: u32, ii: u32, points: u32) -> Pt {
  let s = seen[offsets[BIN.x] + ii]; let inst = instances[s.x & 0xffffu]; let cl = clusters[(s.x >> 16u) & 0x3fffu]; let count = cl.a.z; let n = bitcast<f32>(s.y); let k = vi / points; let v = vi % points;
  let e = cards[u32(cl.a.y) + min(k, u32(count) - 1u)]; let as_ = assets[u32(inst.info.x)];
  let xy = unpack2x16unorm(e.w[0]); let zs = e.w[1]; let p = as_.lo + as_.ext * vec3f(xy, f32(zs & 0xffffu) / 65535.); let size = unpack2x16float(zs).y;
  let q = normalize(unpack4x8snorm(e.w[2])); let f = unpack4x8unorm(e.w[3]); let wide = f.x * 2.; let fold = f.y * 2.; let bend = f.z * 3.5 - .5; let sh = shapes[((e.w[4] >> 24u) + (s.x >> 30u) * 32u) * 20u + v];
  let left = clamp(n - f32(k), 0., 1.); let big = size * sqrt(count / max(n, 1.)) * select(0., sqrt(left), f32(k) < count);
  let c = vec3f(sh.x * wide, sh.y, abs(sh.x) * fold * .55 - bend * .16 * sh.y * sh.y);
  // the fold tilts each half its own way, the bend tips the leaf over
  let nl = normalize(vec3f(-sign(sh.x) * fold * .55 / max(wide, .05) * step(.001, abs(sh.x)), bend * .32 * sh.y, 1.));
  // a leaf turns a little on its stem
  let at = place(inst, p); let up = at.y - inst.r1.w; let tree = as_.ext > 4.; let own = f32(e.w[4] & 255u); let shake = length(gust(at, F.eye.w)) * .9 * sin(F.eye.w * (5. + own * .02) + own * .7 + at.x * 3.); let q2 = normalize(q + shake * vec4f(-q.w, q.z, -q.y, q.x) * .5);
  return Pt(at + turn(inst, rotate(q2, c)) * big, normalize(turn(inst, rotate(q2, nl))), colour(e.w[4]) * sh.z, u32(cl.c.x), inst.info, s.x & 0xffffu, select(up, -up, tree));
}
`;

/** Which plant a blade belongs to, how many of its blades are drawn, and which of them it is: from a whole tuft an instance, or from the list of those in sight. */
const WHOSE = /* wgsl */ `
struct Who { pair: u32, many: f32, k: u32, id: u32 };
fn whose(k: u32, ii: u32) -> Who { let s = seen[offsets[BIN.x] + ii]; return Who(s.x, bitcast<f32>(s.y), k, 0u); }
`;
const LISTED = /* wgsl */ `
struct Instance { r0: vec4f, r1: vec4f, r2: vec4f, info: vec4f }; struct Cluster { a: vec4f, b: vec4f, c: vec4f }; ${NEAR} struct Nears { n: u32, a: u32, b: u32, c: u32, at: array<Near> };
@group(1) @binding(0) var<storage, read> near: Nears;
@group(1) @binding(1) var<storage, read> instances: array<Instance>;
@group(1) @binding(2) var<storage, read> clusters: array<Cluster>;
@group(1) @binding(5) var<storage, read> list: array<u32>;
@group(1) @binding(6) var<storage, read> counts: array<u32>;
fn place(i: Instance, p: vec3f) -> vec3f { let q = vec4f(p, 1.); return vec3f(dot(i.r0, q), dot(i.r1, q), dot(i.r2, q)); }
fn turn(i: Instance, v: vec3f) -> vec3f { return vec3f(dot(i.r0.xyz, v), dot(i.r1.xyz, v), dot(i.r2.xyz, v)); }
struct Who { pair: u32, many: f32, k: u32, id: u32 };
fn whose(k: u32, ii: u32) -> Who { let at = ii * ${GROUP}u + k; if (at >= min(counts[LOD], ${ROOM}u)) { return Who(near.at[0].pair, 0., 0u, 0u); } let i = list[LOD * ${ROOM}u + at]; let q = near.at[i >> 10u]; return Who(q.pair, q.many, i & 1023u, i + 1u); }
`;

const BLADE = /* wgsl */ `
struct Blade { w: array<u32, 8> };
@group(1) @binding(4) var<storage, read> bladeSet: array<Blade>;
fn colour(c: u32) -> vec3f { let q = unpack4x8unorm(c).rgb; return q * q; }
struct Pt { P: vec3f, n: vec3f, col: vec3f, m: u32, own: vec4f, i: u32, up: f32 };
/** One bent blade: rows of points up to a tip. A near one has a fold down its middle; a far one is flat, and as wide as keeps its area. */
fn bladePoint(vi: u32, ii: u32, rows: u32, across: u32, wide: f32) -> Pt {
  let per = rows * across + 1u; let v = vi % per; let tip = v == per - 1u; let who = whose(vi / per, ii); let inst = instances[who.pair & 0xffffu]; let cl = clusters[(who.pair >> 16u) & 0x3fffu]; let count = cl.a.z; let n = who.many; let k = who.k;
  let e = bladeSet[u32(cl.a.y) + min(k, u32(count) - 1u)]; let rt = unpack2x16snorm(e.w[0]); let hw = unpack2x16float(e.w[1]); let f = unpack4x8unorm(e.w[2]); let g = unpack4x8unorm(e.w[3]);
  let h = hw.x; let az = f.x * 6.2831853 * 255. / 256.; let tw = f.y * 6.2831853 * 255. / 256.; let lean = f.z * 2.; let droop = f.w; let fold = select(0., g.x, across == 3u); let taper = g.y * 4.;
  let row = v / across; let t = select(f32(row) / f32(rows), 1., tip); let H = vec3f(cos(az), 0., -sin(az)); let S = vec3f(-sin(az + tw), 0., -cos(az + tw));
  let at = select(row, rows, tip); let q = ROW[at]; let x = lean * h * q.x; let y = h * (t - droop * q.y); let dx = lean * h * q.z; let dy = h * (1. - droop * q.w);
  let T = normalize(H * dx + vec3f(0., dy, 0.)); let N = normalize(cross(S, T)); let left = clamp(n - f32(k), 0., 1.) * step(f32(k), count - .5);
  let w = hw.y * wide * select(min(1., .55 + 2.2 * t) * (1. - pow(t, taper)), select(1., 0., tip), rows == 1u) * min(count / max(n, 1.), 8.) * left; let side = select(f32(v % across) / f32(across - 1u) * 2. - 1., 0., tip);
  let c = vec3f(rt.x, g.w * .1 - .05, rt.y) + H * x * step(.001, left) + vec3f(0., y * step(.001, left), 0.) + S * side * w * .5 + N * w * fold * select(-.35, .5, side != 0.);
  let nl = normalize(N - S * side * fold * .9); let a = clamp(t / .4, 0., 1.); let b = clamp((t - .4) / .6, 0., 1.);
  let to = place(inst, c); return Pt(to, normalize(turn(inst, nl)), mix(mix(colour(e.w[4]), colour(e.w[5]), a), colour(e.w[6]), b), u32(cl.c.x), inst.info, who.pair & 0xffffu, to.y - inst.r1.w);
}
`;

const FRAG = /* wgsl */ `
fn leaf(i: V, front: bool) -> Kept {
  let k = kind(i.m); let v = normalize(F.eye.xyz - i.P); var n = normalize(i.n); let back = dot(n, v) < 0.; n = select(n, -n, back); let own = i.own.y;
  var hue = k.hue.x + k.hue.y * own; var sat = k.sat.x + k.sat.y * own; var val = k.val.x + k.val.y * own;
  if (i.m == 0u) { hue += .10 * i.own.z; sat -= .55 * i.own.z; val += .9 * i.own.w; }
  let c = hsvShift(i.col, hue, sat, val); var s: Surf; s.base = select(c, hsvShift(c, 0., .78, 1.12), back && k.pale > 0.); s.rough = k.rough + select(0., .25, back); s.spec = k.spec; s.trans = k.trans; s.through = hsvShift(c, k.thue, k.tsat, k.gain); s.n = n; s.ao = 1.; s.off = 0.; s.glow = vec3f(0.);
  return keep(s, 0u, went(i.now, i.was));
}
@fragment fn fs(i: V, @builtin(front_facing) front: bool) -> Kept { return leaf(i, front); }
`;

const SWAY = /* wgsl */ `
/** What grows on the ground bends over with its height; a tree sways as a whole. */
fn sway(p: Pt, t: f32) -> vec3f { if (p.up < 0.) { return swayTree(p.P, -p.up, t); } let h = max(p.up, 0.); let g = gust(p.P, t) * h * min(h, 1.2) * 1.5; return vec3f(g.x, -.5 * dot(g.xz, g.xz) / max(h, .05), g.z); }
`;
const entry = (point: string) => SWAY + TILE + /* wgsl */ `
@group(1) @binding(9) var<storage, read> tiles: array<Tile>;
@vertex fn tile(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V { let p = ${point}; let t = tiles[((state[p.i] & 0x7fffffffu) >> 1u) - 1u]; let c = t.vp * vec4f(p.P, 1.); return V(vec4f(c.xy * t.rect.xy + t.rect.zw * c.w, c.zw), p.P, p.n, p.col, p.m, p.own, vec3f(0., 0., 1.), vec3f(0., 0., 1.)); }
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {
  let p = ${point}; let P = p.P + sway(p, F.eye.w); let now = F.stillViewProj * vec4f(P, 1.); let was = F.prevViewProj * vec4f(p.P + sway(p, F.wind.w), 1.); return V(F.viewProj * vec4f(P, 1.), P, p.n, p.col, p.m, p.own, now.xyw, was.xyw);
}
@vertex fn depth(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> D { let p = ${point}; return D(depthView.viewProj * vec4f(p.P, 1.)); }
`;

export const cardShader = (points: number) => FRAME + MATHS + TABLES + KEEP + WIND + KINDS + VARY + CARD + entry(`cardPoint(vi, ii, ${points}u)`) + FRAG;
const rowsOf = (rows: number) => Array.from({ length: rows + 1 }, (_, i) => i / rows).map((t) => `vec4f(${[t ** 1.7, t ** 3.2, 1.7 * Math.max(t, 0.001) ** 0.7, 3.2 * Math.max(t, 0.001) ** 2.2].map((v) => v.toFixed(5)).join(', ')})`).join(', ');
/** `across` is 3 with a fold and 2 without; `wide` makes up for what fewer rows leave out. */
export const bladeShader = (rows: number, across: number, wide: number) => FRAME + MATHS + TABLES + KEEP + WIND + KINDS + VARY + `
/** How far over, how far down, and how fast each, at every row: the same for every blade. */
const ROW = array<vec4f, ${rows + 1}>(${rowsOf(rows)});
` + WHOSE + BLADE + entry(`bladePoint(vi, ii, ${rows}u, ${across}u, ${wide})`) + FRAG;

/** Hair and moss: ribbons that face the camera, their light worked out as for a round thread. */
export const strandShader = (points: number) => FRAME + MATHS + KEEP + WIND + /* wgsl */ `
struct Strands { r0: vec4f, r1: vec4f, r2: vec4f, lo: vec3f, ext: f32, widen: f32, kind: f32, scale: f32, pad: f32 };
@group(1) @binding(0) var<storage, read> data: array<u32>;
@group(1) @binding(1) var<uniform> S: Strands;
struct Depth { viewProj: mat4x4f };
@group(2) @binding(0) var<uniform> depthView: Depth;
struct V { @builtin(position) pos: vec4f, @location(0) P: vec3f, @location(1) T: vec3f, @location(2) col: vec3f, @location(3) at: vec2f, @location(4) @interpolate(flat) m: u32, @location(5) @interpolate(flat) ao: f32, @location(6) now: vec3f, @location(7) was: vec3f };
struct D { @builtin(position) pos: vec4f };
const K = ${points}u; const STRIDE = ${points * 2 + 2}u;
fn pt(s: u32, k: u32) -> vec4f { let o = s * STRIDE + k * 2u; let b = data[o + 1u]; let p = S.lo + S.ext * vec3f(unpack2x16unorm(data[o]), f32(b & 0xffffu) / 65535.); let q = vec4f(p, 1.); return vec4f(dot(S.r0, q), dot(S.r1, q), dot(S.r2, q), unpack2x16float(b).y); }
fn colour(c: u32) -> vec3f { let q = unpack4x8unorm(c).rgb; return q * q; }
fn ribbon(vi: u32, toward: vec3f, facing: bool) -> V {
  let s = vi / (K * 2u); let v = vi % (K * 2u); let k = v / 2u; let side = f32(v & 1u) * 2. - 1.; let p = pt(s, k); let a = pt(s, max(k, 1u) - 1u).xyz; let b = pt(s, min(k + 1u, K - 1u)).xyz; let T = normalize(b - a);
  let view = select(toward, normalize(F.eye.xyz - p.xyz), facing); let X = normalize(cross(T, view)); let px = length(F.eye.xyz - p.xyz) * F.options.y; let r = max(p.w * S.widen, select(0., .35 * px, facing));
  let P = p.xyz + X * side * r; let t = f32(k) / f32(K - 1u); let c0 = data[s * STRIDE + K * 2u]; let kind_ = c0 >> 24u; var c = colour(c0); let c1 = data[s * STRIDE + K * 2u + 1u]; let tip = colour(c1);
  if (S.kind < .5) { c = mix(c, tip, clamp((t - .35) / .6, 0., 1.)); let band = mix(mix(.78, .96, clamp(t / .35, 0., 1.)), mix(1.06, 1., clamp((t - .62) / .23, 0., 1.)), clamp((t - .35) / .27, 0., 1.)); c = hsvShift(c, 0., 1.06, band); }
  else if (kind_ == 2u) { c = vec3f(.120, .083, .052); } else { c *= mix(mix(.42, .95, clamp(t / .55, 0., 1.)), 1.18, clamp((t - .55) / .45, 0., 1.)); }
  // the loose end of a hair lifts in the wind
  let give = t * t * length(pt(s, K - 1u).xyz - pt(s, 0u).xyz) * select(1.1, .7, S.kind > .5); let moved = P + gust(p.xyz * 2.2, F.eye.w) * give; let before = P + gust(p.xyz * 2.2, F.wind.w) * give; let now = F.stillViewProj * vec4f(moved, 1.); let was = F.prevViewProj * vec4f(before, 1.);
  return V(F.viewProj * vec4f(moved, 1.), moved, T, c, vec2f(side, t), u32(S.kind), f32(c1 >> 24u) / 255., now.xyw, was.xyw);
}
@vertex fn vs(@builtin(vertex_index) vi: u32) -> V { return ribbon(vi, vec3f(0.), true); }
@vertex fn depth(@builtin(vertex_index) vi: u32) -> D { let r = ribbon(vi, F.sunDir.xyz, false); return D(depthView.viewProj * vec4f(r.P, 1.)); }
@fragment fn fs(i: V) -> Kept {
  let T = normalize(i.T); var s: Surf; s.base = i.col; s.glow = vec3f(0.); s.off = 0.;
  // a hair keeps the way it runs, and how far across it this point is; the light does the rest
  if (S.kind < .5) { s.n = T; s.rough = i.at.x * .5 + .5; s.ao = i.ao * mix(.62, 1.12, i.at.y); s.spec = 0.; s.trans = 0.; s.through = vec3f(0.); return keep(s, 2u, went(i.now, i.was)); }
  let v = normalize(F.eye.xyz - i.P); let X = normalize(cross(T, v)); let fz = normalize(cross(X, T)); s.n = normalize(X * i.at.x * .9 + fz * sqrt(max(1. - .81 * i.at.x * i.at.x, 0.)));
  s.rough = .62; s.spec = .1; s.trans = .522; s.base *= 1.25; s.through = i.col * 1.8; s.ao = i.ao * mix(.5, 1.1, i.at.y); return keep(s, 1u, went(i.now, i.was));
}
`;
/** The same blades, one by one from the list of those in sight (grass.ts). Each leaves its number behind. */
export const nearShader = (rows: number, across: number, wide: number, lod: number) => FRAME + MATHS + KEEP + WIND + KINDS + VARY.replace('@location(6) was: vec3f };', '@location(6) was: vec3f, @location(7) @interpolate(flat) id: u32 };') + `
const LOD = ${lod}u;
const ROW = array<vec4f, ${rows + 1}>(${rowsOf(rows)});
` + LISTED + BLADE + SWAY + /* wgsl */ `
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {
  let id = whose(vi / ${rows * across + 1}u, ii).id; if (id == 0u) { return V(vec4f(0., 0., 0., 1.), vec3f(0.), vec3f(0., 1., 0.), vec3f(0.), 0u, vec4f(0.), vec3f(0., 0., 1.), vec3f(0., 0., 1.), 0u); }
  let p = bladePoint(vi, ii, ${rows}u, ${across}u, ${wide}); let P = p.P + sway(p, F.eye.w); let now = F.stillViewProj * vec4f(P, 1.); let was = F.prevViewProj * vec4f(p.P + sway(p, F.wind.w), 1.); return V(F.viewProj * vec4f(P, 1.), P, p.n, p.col, p.m, p.own, now.xyw, was.xyw, id);
}
` + FRAG + /* wgsl */ `
struct Told { @location(0) a: vec4f, @location(1) b: vec4f, @location(2) c: vec4f, @location(3) go: vec2f, @location(4) id: u32 };
@fragment fn told(i: V, @builtin(front_facing) front: bool) -> Told { let k = leaf(i, front); return Told(k.a, k.b, k.c, k.go, i.id); }
`;
