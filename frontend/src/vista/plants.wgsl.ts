import { FRAME, LIGHT, LIT, MATHS, TABLES } from './common.wgsl.ts';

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
struct V { @builtin(position) pos: vec4f, @location(0) P: vec3f, @location(1) n: vec3f, @location(2) col: vec3f, @location(3) @interpolate(flat) m: u32, @location(4) @interpolate(flat) own: vec4f };
struct D { @builtin(position) pos: vec4f };
struct Depth { viewProj: mat4x4f };
@group(2) @binding(0) var<uniform> depthView: Depth;
`;

const CARD = /* wgsl */ `
struct Card { w: array<u32, 5> };
@group(1) @binding(4) var<storage, read> cards: array<Card>;
@group(1) @binding(5) var<storage, read> shapes: array<vec4f>;      // across, along, tone, _ : 20 to a shape
fn colour(c: u32) -> vec3f { let q = unpack4x8unorm(c).rgb; return q * q; }
struct Pt { P: vec3f, n: vec3f, col: vec3f, m: u32, own: vec4f };
fn cardPoint(vi: u32, ii: u32, points: u32) -> Pt {
  let s = seen[ii]; let inst = instances[s.x & 0xffffu]; let cl = clusters[s.x >> 16u]; let count = cl.a.z; let n = bitcast<f32>(s.y); let k = vi / points; let v = vi % points;
  let e = cards[u32(cl.a.y) + min(k, u32(count) - 1u)]; let as_ = assets[u32(inst.info.x)];
  let xy = unpack2x16unorm(e.w[0]); let zs = e.w[1]; let p = as_.lo + as_.ext * vec3f(xy, f32(zs & 0xffffu) / 65535.); let size = unpack2x16float(zs).y;
  let q = normalize(unpack4x8snorm(e.w[2])); let f = unpack4x8unorm(e.w[3]); let wide = f.x * 2.; let fold = f.y * 2.; let bend = f.z * 3.5 - .5; let sh = shapes[(e.w[4] >> 24u) * 20u + v];
  let left = clamp(n - f32(k), 0., 1.); let big = size * sqrt(count / max(n, 1.)) * select(0., sqrt(left), f32(k) < count);
  let c = vec3f(sh.x * wide, sh.y, abs(sh.x) * fold * .55 - bend * .16 * sh.y * sh.y);
  // the fold tilts each half its own way, the bend tips the leaf over
  let nl = normalize(vec3f(-sign(sh.x) * fold * .55 / max(wide, .05) * step(.001, abs(sh.x)), bend * .32 * sh.y, 1.));
  return Pt(place(inst, p + rotate(q, c) * big), normalize(turn(inst, rotate(q, nl))), colour(e.w[4]) * sh.z, u32(cl.c.x), inst.info);
}
`;

const BLADE = /* wgsl */ `
struct Blade { w: array<u32, 8> };
@group(1) @binding(4) var<storage, read> bladeSet: array<Blade>;
fn colour(c: u32) -> vec3f { let q = unpack4x8unorm(c).rgb; return q * q; }
struct Pt { P: vec3f, n: vec3f, col: vec3f, m: u32, own: vec4f };
/** One bent, folded blade. rows + 1 points along it, two sides and the fold. */
fn bladePoint(vi: u32, ii: u32, rows: u32) -> Pt {
  let s = seen[ii]; let inst = instances[s.x & 0xffffu]; let cl = clusters[s.x >> 16u]; let count = cl.a.z; let n = bitcast<f32>(s.y); let per = rows * 3u + 1u; let k = vi / per; let v = vi % per;
  let e = bladeSet[u32(cl.a.y) + min(k, u32(count) - 1u)]; let rt = unpack2x16snorm(e.w[0]); let hw = unpack2x16float(e.w[1]); let f = unpack4x8unorm(e.w[2]); let g = unpack4x8unorm(e.w[3]);
  let h = hw.x; let az = f.x * 6.2831853 * 255. / 256.; let tw = f.y * 6.2831853 * 255. / 256.; let lean = f.z * 2.; let droop = f.w; let fold = g.x; let taper = g.y * 4.;
  let row = v / 3u; let t = select(f32(row) / f32(rows), 1., v == per - 1u); let H = vec3f(cos(az), 0., -sin(az)); let S = vec3f(-sin(az + tw), 0., -cos(az + tw));
  let x = lean * h * pow(t, 1.7); let y = h * (t - droop * pow(t, 3.2)); let dx = lean * h * 1.7 * pow(max(t, .001), .7); let dy = h * (1. - droop * 3.2 * pow(max(t, .001), 2.2));
  let T = normalize(H * dx + vec3f(0., dy, 0.)); let N = normalize(cross(S, T)); let left = clamp(n - f32(k), 0., 1.) * step(f32(k), count - .5);
  let w = hw.y * min(1., .55 + 2.2 * t) * (1. - pow(t, taper)) * min(count / max(n, 1.), 6.) * left; let side = f32(i32(v % 3u) - 1) * select(1., 0., v == per - 1u);
  let c = vec3f(rt.x, g.w * .1 - .05, rt.y) + H * x * step(.001, left) + vec3f(0., y * step(.001, left), 0.) + S * side * w * .5 + N * w * fold * select(-.35, .5, side != 0.);
  let nl = normalize(N - S * side * fold * .9); let a = clamp(t / .4, 0., 1.); let b = clamp((t - .4) / .6, 0., 1.);
  return Pt(place(inst, c), normalize(turn(inst, nl)), mix(mix(colour(e.w[4]), colour(e.w[5]), a), colour(e.w[6]), b), u32(cl.c.x), inst.info);
}
`;

const FRAG = /* wgsl */ `
@fragment fn fs(i: V, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  let k = kind(i.m); let v = normalize(F.eye.xyz - i.P); var n = normalize(i.n); let back = dot(n, v) < 0.; n = select(n, -n, back); let own = i.own.y;
  var hue = k.hue.x + k.hue.y * own; var sat = k.sat.x + k.sat.y * own; var val = k.val.x + k.val.y * own;
  if (i.m == 0u) { hue += .10 * i.own.z; sat -= .55 * i.own.z; val += .9 * i.own.w; }
  let c = hsvShift(i.col, hue, sat, val); var s: Surf; s.base = select(c, hsvShift(c, 0., .78, 1.12), back && k.pale > 0.); s.rough = k.rough + select(0., .25, back); s.spec = k.spec; s.trans = k.trans; s.through = hsvShift(c, k.thue, k.tsat, k.gain); s.n = n; s.ao = 1.; s.glow = vec3f(0.);
  return vec4f(shade(s, i.P, i.pos.xy), 1.);
}
`;

const entry = (point: string) => /* wgsl */ `
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V { let p = ${point}; return V(F.viewProj * vec4f(p.P, 1.), p.P, p.n, p.col, p.m, p.own); }
@vertex fn depth(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> D { let p = ${point}; return D(depthView.viewProj * vec4f(p.P, 1.)); }
`;

export const cardShader = (points: number) => FRAME + LIT + MATHS + TABLES + LIGHT + KINDS + VARY + CARD + entry(`cardPoint(vi, ii, ${points}u)`) + FRAG;
export const bladeShader = (rows: number) => FRAME + LIT + MATHS + TABLES + LIGHT + KINDS + VARY + BLADE + entry(`bladePoint(vi, ii, ${rows}u)`) + FRAG;

/** Hair and moss: ribbons that face the camera, their light worked out as for a round thread. */
export const strandShader = (points: number) => FRAME + LIT + MATHS + LIGHT + /* wgsl */ `
struct Strands { r0: vec4f, r1: vec4f, r2: vec4f, lo: vec3f, ext: f32, widen: f32, kind: f32, scale: f32, pad: f32 };
@group(1) @binding(0) var<storage, read> data: array<u32>;
@group(1) @binding(1) var<uniform> S: Strands;
struct Depth { viewProj: mat4x4f };
@group(2) @binding(0) var<uniform> depthView: Depth;
struct V { @builtin(position) pos: vec4f, @location(0) P: vec3f, @location(1) T: vec3f, @location(2) col: vec3f, @location(3) at: vec2f, @location(4) @interpolate(flat) m: u32 };
struct D { @builtin(position) pos: vec4f };
const K = ${points}u; const STRIDE = ${points * 2 + 2}u;
fn pt(s: u32, k: u32) -> vec4f { let o = s * STRIDE + k * 2u; let b = data[o + 1u]; let p = S.lo + S.ext * vec3f(unpack2x16unorm(data[o]), f32(b & 0xffffu) / 65535.); let q = vec4f(p, 1.); return vec4f(dot(S.r0, q), dot(S.r1, q), dot(S.r2, q), unpack2x16float(b).y); }
fn colour(c: u32) -> vec3f { let q = unpack4x8unorm(c).rgb; return q * q; }
fn ribbon(vi: u32, toward: vec3f, facing: bool) -> V {
  let s = vi / (K * 2u); let v = vi % (K * 2u); let k = v / 2u; let side = f32(v & 1u) * 2. - 1.; let p = pt(s, k); let a = pt(s, max(k, 1u) - 1u).xyz; let b = pt(s, min(k + 1u, K - 1u)).xyz; let T = normalize(b - a);
  let view = select(toward, normalize(F.eye.xyz - p.xyz), facing); let X = normalize(cross(T, view)); let px = length(F.eye.xyz - p.xyz) * F.options.y; let r = max(p.w * S.widen, select(0., .35 * px, facing));
  let P = p.xyz + X * side * r; let t = f32(k) / f32(K - 1u); let c0 = data[s * STRIDE + K * 2u]; let kind_ = c0 >> 24u; var c = colour(c0); let tip = colour(data[s * STRIDE + K * 2u + 1u]);
  if (S.kind < .5) { c = mix(c, tip, clamp((t - .35) / .6, 0., 1.)); let band = mix(mix(.78, .96, clamp(t / .35, 0., 1.)), mix(1.06, 1., clamp((t - .62) / .23, 0., 1.)), clamp((t - .35) / .27, 0., 1.)); c = hsvShift(c, 0., 1.06, band); }
  else if (kind_ == 2u) { c = vec3f(.120, .083, .052); } else { c *= mix(mix(.42, .95, clamp(t / .55, 0., 1.)), 1.18, clamp((t - .55) / .45, 0., 1.)); }
  return V(F.viewProj * vec4f(P, 1.), P, T, c, vec2f(side, t), u32(S.kind));
}
@vertex fn vs(@builtin(vertex_index) vi: u32) -> V { return ribbon(vi, vec3f(0.), true); }
@vertex fn depth(@builtin(vertex_index) vi: u32) -> D { let r = ribbon(vi, F.sunDir.xyz, false); return D(depthView.viewProj * vec4f(r.P, 1.)); }
@fragment fn fs(i: V) -> @location(0) vec4f {
  let v = normalize(F.eye.xyz - i.P); let T = normalize(i.T); let X = normalize(cross(T, v)); let fz = normalize(cross(X, T)); let n = normalize(X * i.at.x * .9 + fz * sqrt(max(1. - .81 * i.at.x * i.at.x, 0.)));
  let l = F.sunDir.xyz; let sun = sunSeen(i.P, fz * .5, i.pos.xy);
  if (S.kind > .5) {
    var s: Surf; s.base = i.col; s.rough = .62; s.spec = .25; s.trans = .522; s.through = i.col * 1.45; s.n = n; s.ao = 1.; s.glow = vec3f(0.);
    return vec4f(shade(s, i.P, i.pos.xy), 1.);
  }
  // hair: a soft body of light round the thread, one sharp shine along it, one coloured one that has been through it
  let sl = dot(T, l); let cl = sqrt(max(1. - sl * sl, 0.)); let sv = dot(T, v); let cv = sqrt(max(1. - sv * sv, 0.)); let cosPhi = dot(normalize(l - T * sl + 1e-5), normalize(v - T * sv + 1e-5));
  let shift = .05; let g = (sl + sv) * .5; let b1 = .16; let b2 = .10; let R = exp(-.5 * sq((g - shift) / b1)) / (b1 * 2.5) * .25 * sqrt(max(.5 + .5 * cosPhi, 0.)); let TT = exp(-.5 * sq((g + shift * .5) / b2)) / (b2 * 2.5) * exp(-3.65 * cosPhi - 3.98);
  let wrap = clamp((dot(n, l) + .35) / 1.35, 0., 1.); let body = i.col / PI * mix(cl * .55, wrap, .55);
  let c = F.sunCol.rgb * sun * (body + (R * .045 + TT * .6 * i.col) * cl) + i.col * skyLight(normalize(n + fz)) / PI;
  return vec4f(haze(c, i.P), 1.);
}
`;
