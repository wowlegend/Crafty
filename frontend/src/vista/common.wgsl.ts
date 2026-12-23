import { AIR, AIR_READ } from './air.ts';
import { SKY, WIND } from './base.wgsl.ts';
export { FRAME, WIND } from './base.wgsl.ts';

/** What the shaders of the vista's things share: the pack's tables, colour and light. */
export const LIT = /* wgsl */ `
@group(0) @binding(4) var shadowMap: texture_depth_2d_array;
@group(0) @binding(5) var smpCmp: sampler_comparison;
${AIR}
@group(0) @binding(10) var<uniform> A: AirBox;
@group(0) @binding(11) var airSmp: sampler;
@group(0) @binding(12) var airFloor: texture_2d<f32>;
@group(0) @binding(13) var airR: texture_3d<f32>;
@group(0) @binding(14) var airG: texture_3d<f32>;
@group(0) @binding(15) var airB: texture_3d<f32>;
`;

export const MATHS = /* wgsl */ `
const PI = 3.14159265;
fn sq(x: f32) -> f32 { return x * x; }
fn hash12(p: vec2f) -> f32 { var q = fract(vec3f(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn ign(p: vec2f) -> f32 { return fract(52.9829189 * fract(dot(p, vec2f(.06711056, .00583715)))); }
/** Light as it is kept in a picture of eight bits a colour, where several looks at the same thing are laid over each other: what is empty stays empty. */
fn tuck(c: vec3f) -> vec3f { let q = max(c, vec3f(0.)); return sqrt(q / (1. + max(q.r, max(q.g, q.b)))); }
fn untuck(a: vec4f) -> vec3f { let q = a.rgb / max(a.a, .004); let s = q * q; return s / max(1. - max(s.r, max(s.g, s.b)), .004); }
fn dice(p: vec2f) -> vec2f { let k = F.options.x * 5.588; return vec2f(ign(p + k), ign(p.yx + 31.7 + k * 1.7)) - .5; }
fn toHsv(c: vec3f) -> vec3f {
  let mx = max(c.r, max(c.g, c.b)); let mn = min(c.r, min(c.g, c.b)); let d = mx - mn; var h = 0.;
  if (d > 1e-6) { let k = (vec3f(mx) - c) / d; if (c.r == mx) { h = k.b - k.g; } else if (c.g == mx) { h = 2. + k.r - k.b; } else { h = 4. + k.g - k.r; } h = fract(h / 6. + 1.); }
  return vec3f(h, select(0., d / mx, mx > 0.), mx);
}
fn fromHsv(c: vec3f) -> vec3f { let k = abs(fract(c.x + vec3f(1., 2. / 3., 1. / 3.)) * 6. - 3.); return c.z * mix(vec3f(1.), clamp(k - 1., vec3f(0.), vec3f(1.)), c.y); }
/** Blender's Hue/Saturation/Value node, all of it. */
fn hsvShift(c: vec3f, h: f32, s: f32, v: f32) -> vec3f { var q = toHsv(c); q.x = fract(q.x + h + 1.); q.y = clamp(q.y * s, 0., 1.); q.z *= v; return max(fromHsv(q), vec3f(0.)); }
fn octDecode(e: vec2f) -> vec3f { var n = vec3f(e, 1. - abs(e.x) - abs(e.y)); let t = max(-n.z, 0.); n.x += select(t, -t, n.x >= 0.); n.y += select(t, -t, n.y >= 0.); return normalize(n); }
fn rotate(q: vec4f, v: vec3f) -> vec3f { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
`;

export const TABLES = /* wgsl */ `
struct Instance { r0: vec4f, r1: vec4f, r2: vec4f, info: vec4f };   // rows of the placement; asset, own number, two patches of noise
struct Cluster { a: vec4f, b: vec4f, c: vec4f };                    // kind start count x | y z r size | material shape level _
struct Asset { lo: vec3f, ext: f32 };
@group(1) @binding(0) var<storage, read> seen: array<vec2u>;        // instance | cluster << 16 | small << 30, how many of it
@group(1) @binding(1) var<storage, read> instances: array<Instance>;
@group(1) @binding(2) var<storage, read> clusters: array<Cluster>;
@group(1) @binding(3) var<storage, read> assets: array<Asset>;
@group(1) @binding(6) var<storage, read> offsets: array<u32>;       // where each draw's part of what is seen begins
@group(1) @binding(7) var<uniform> BIN: vec4u;
@group(1) @binding(8) var<storage, read> state: array<u32>;         // which stand-in a plant is being drawn for (standins.ts)
fn place(i: Instance, p: vec3f) -> vec3f { let q = vec4f(p, 1.); return vec3f(dot(i.r0, q), dot(i.r1, q), dot(i.r2, q)); }
fn turn(i: Instance, v: vec3f) -> vec3f { return vec3f(dot(i.r0.xyz, v), dot(i.r1.xyz, v), dot(i.r2.xyz, v)); }
`;

/** Photographed surfaces: colour over its own mean, height; and the ground's own pictures. */
export const PHOTOS = /* wgsl */ `
@group(0) @binding(6) var surfTex: texture_2d_array<f32>;
@group(0) @binding(7) var soilNear: texture_2d<f32>;
@group(0) @binding(8) var soilNormal: texture_2d<f32>;
@group(0) @binding(9) var soilFar: texture_2d<f32>;
`;

/** What is known of a surface, and how it is kept until the light comes: colour, lie and gloss, and what comes through it. */
export const KEEP = /* wgsl */ `
struct Surf { base: vec3f, rough: f32, n: vec3f, spec: f32, through: vec3f, trans: f32, ao: f32, glow: vec3f, off: f32 };   // off: how far from its own surface it asks for light, in cells
struct Kept { @location(0) a: vec4f, @location(1) b: vec4f, @location(2) c: vec4f, @location(3) go: vec2f };   // go: how far across the picture it has come since the frame before
fn octEncode(n: vec3f) -> vec2f { let p = n.xy / (abs(n.x) + abs(n.y) + abs(n.z)); return select(p, (1. - abs(p.yx)) * select(vec2f(-1.), vec2f(1.), p >= vec2f(0.)), n.z < 0.); }
/** class: 0 leaf, 1 solid, 2 hair, 3 gives light of its own */
fn went(now: vec3f, was: vec3f) -> vec2f { return (was.xy / was.z - now.xy / now.z) * vec2f(.5, -.5); }
fn keep(s: Surf, class_: u32, go: vec2f) -> Kept { let last = select(sqrt(s.through), sqrt(s.glow / 8.), class_ == 3u); return Kept(vec4f(sqrt(s.base), (f32(class_ * 64u) + round(clamp(s.spec, 0., 1.) * 63.)) / 255.), vec4f(octEncode(s.n), s.rough, s.ao), vec4f(last, s.trans), go); }
fn kept(a: vec4f, b: vec4f, c: vec4f) -> Surf {
  let id = u32(a.a * 255. + .5); let class_ = id >> 6u; var s: Surf; s.base = a.rgb * a.rgb; s.spec = f32(id & 63u) / 63.; s.n = octDecode(b.xy); s.rough = b.z; s.ao = b.w; s.trans = c.a; s.off = select(0., 1.1, class_ == 1u || class_ == 3u); let q = c.rgb * c.rgb; s.through = select(q, vec3f(0.), class_ == 3u); s.glow = select(vec3f(0.), q * 8., class_ == 3u); return s;
}
`;

/** Light on a surface. The numbers are Blender's: base colour over pi, a dielectric gloss, light through a leaf. */
export const LIGHT = WIND + /* wgsl */ `
${SKY}${AIR_READ}fn bright(c: vec3f) -> f32 { return dot(c, vec3f(.2126, .7152, .0722)); }
fn shadowTap(c: i32, uv: vec2f, z: f32) -> f32 { return textureSampleCompareLevel(shadowMap, smpCmp, uv, c, z); }
override LOOKS: i32 = 6; override TAPS: i32 = 8;
/** How much of the sun's face is seen: the blockers' mean distance sets how soft the edge is, least metres at the least. */
fn sunSeen(P: vec3f, n: vec3f, px: vec2f, least: f32, thin: f32) -> f32 {
  var c = -1; var q = vec3f(0.);
  for (var i = 0; i < 4; i++) { let h = F.cascade[i] * vec4f(P + n * F.cascadeSize[i] / 2048. * 1.2, 1.); let m = max(abs(h.x), abs(h.y)); if (m < .97 && h.z > 0. && h.z < 1.) { c = i; q = h.xyz; break; } }
  if (c < 0) { return 1.; }
  let uv = vec2f(q.x, -q.y) * .5 + .5; let size = F.cascadeSize[c]; let depth = F.cascadeDepth[c]; let bias = .0004 + .35 * size / 2048. / depth;
  let a0 = ign(px + F.options.x * 5.588) * 6.2831; let search = clamp(F.sunDir.w * 14. / size, 1.5 / 2048., .02);
  var hits = 0.; var sum = 0.;
  for (var i = 0; i < LOOKS; i++) { let r = sqrt((f32(i) + .5) / f32(LOOKS)) * search; let a = a0 + f32(i) * 2.39996; let d = textureLoad(shadowMap, vec2i((uv + vec2f(cos(a), sin(a)) * r) * vec2f(textureDimensions(shadowMap))), c, 0); if (d < q.z - bias) { hits += 1.; sum += d; } }
  if (hits < .5) { return 1.; }
  // what casts it has swayed since the map was drawn, so the place to ask is that much the other way
  let gap = (q.z - sum / hits) * depth; let B = P + F.sunDir.xyz * gap; let sway = select(gust(B, F.eye.w) * .5 * min(gap, .5), swayTree(B, gap * F.sunDir.y + 1., F.eye.w), gap > 1.6); let moved = (F.cascade[c] * vec4f(sway, 0.)).xy; let uw = uv - vec2f(moved.x, -moved.y) * .5; let soft = max(max(gap * F.sunDir.w, least) / size, .7 / 2048.);
  var s = 0.;
  for (var i = 0; i < TAPS; i++) { let r = sqrt((f32(i) + .5) / f32(TAPS)) * soft; let a = a0 + f32(i) * 2.39996; s += shadowTap(c, uw + vec2f(cos(a), sin(a)) * r, q.z - bias); }
  return max(s / f32(TAPS), .4 * exp(-gap / max(thin, 1e-4)));   // through a little hair or moss some light comes
}
fn ggx(n: vec3f, v: vec3f, l: vec3f, rough: f32, f0: f32) -> f32 {
  let h = normalize(v + l); let a = max(rough * rough, .002); let nh = max(dot(n, h), 0.); let nl = max(dot(n, l), 1e-4); let nv = max(dot(n, v), 1e-3); let vh = max(dot(v, h), 0.);
  let d = a * a / (PI * sq(nh * nh * (a * a - 1.) + 1.)); let k = a * .5; let g = 1. / ((nl * (1. - k) + k) * (nv * (1. - k) + k) * 4.); let f = f0 + (1. - f0) * pow(1. - vh, 5.); return d * g * f;
}
fn haze(c: vec3f, P: vec3f) -> vec3f {
  let v = P - F.eye.xyz; let dist = length(v); let d = max(dist - F.haze.x, 0.); let h = exp(-max(P.y, 0.) / F.haze.z) * .75 + .25; let f = (1. - exp(-d * h / F.haze.y)) * F.haze.w;
  let g = pow(max(dot(v / dist, F.sunDir.xyz), 0.), 5.); let col = mix(mix(F.hazeNear.rgb, F.hazeFar.rgb, clamp(dist / 900., 0., 1.)), F.hazeSun.rgb, g); return mix(c, col, f);
}
/** sun: how much of its face is seen from here. air: the light from everywhere else. */
fn shade(s: Surf, P: vec3f, sun: f32, air: Lit) -> vec3f {
  let v = normalize(F.eye.xyz - P); let l = F.sunDir.xyz; let nl = dot(s.n, l);
  let f0 = .08 * s.spec; let fresnel = f0 + (max(1. - s.rough, f0) - f0) * pow(1. - max(dot(s.n, v), 0.), 5.);
  var c = F.sunCol.rgb * sun * ((1. - s.trans) * (s.base * (1. - f0) / PI * max(nl, 0.) + ggx(s.n, v, l, s.rough, f0) * max(nl, 0.)) + s.trans * s.through / PI * max(-nl, 0.));
  // what a crack loses it gets back in part from its own other side
  let many = max(vec3f(s.ao), ((s.ao * (2.0404 * s.base - .3324) + (-4.7951 * s.base + .6417)) * s.ao + (2.7552 * s.base + .6903)) * s.ao);
  c += many * ((1. - s.trans) * s.base * airOn(air, s.n) + s.trans * s.through * airOn(air, -s.n));
  // the sky in the shine is the sky's own picture, as far as the air here sees that way
  let r = reflect(-v, s.n); let from_ = airFrom(air, r); let open = clamp(bright(from_) / max(bright(skyAt(r, 7.)), 1e-4), 0., 1.); c += s.ao * (1. - s.trans) * fresnel * mix(from_, skyAt(r, 2. + s.rough * 6.) * open, smoothstep(select(-.1, .3, s.trans > 0.), select(.2, .9, s.trans > 0.), r.y));
  return c + s.glow;
}
`;
