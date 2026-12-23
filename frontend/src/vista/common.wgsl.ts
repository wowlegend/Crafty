/** What every shader of the vista shares: the frame's numbers, the pack's tables, colour and light. */
export const FRAME = /* wgsl */ `
struct Frame {
  viewProj: mat4x4f,
  invViewProj: mat4x4f,
  prevViewProj: mat4x4f,
  eye: vec4f,        // where the camera is, and the time in seconds
  sunDir: vec4f,     // toward the sun, and the tangent of half its width
  sunCol: vec4f,     // what falls on a surface that faces it
  screen: vec4f,     // width, height and their inverses
  haze: vec4f,       // clear metres, fall-off metres, height it thins over, the most of it
  hazeFar: vec4f,
  hazeNear: vec4f,
  hazeSun: vec4f,
  sh: array<vec4f, 9>,       // the sky's light on a surface that faces n
  ground: vec4f,             // what the ground sends back up
  cascade: array<mat4x4f, 4>,
  cascadeSize: vec4f,        // metres across
  cascadeDepth: vec4f,       // metres deep
  wind: vec4f,
  options: vec4f,
  stillViewProj: mat4x4f,    // this frame's, without the hair it looks to the side
};
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var smpClamp: sampler;
@group(0) @binding(3) var skyTex: texture_2d<f32>;
`;

export const LIT = /* wgsl */ `
@group(0) @binding(4) var shadowMap: texture_depth_2d_array;
@group(0) @binding(5) var smpCmp: sampler_comparison;
@group(0) @binding(6) var surfTex: texture_2d_array<f32>;   // photographed surfaces: colour over its own mean, height
@group(0) @binding(7) var soilNear: texture_2d<f32>;
@group(0) @binding(8) var soilNormal: texture_2d<f32>;
@group(0) @binding(9) var soilFar: texture_2d<f32>;
`;

export const MATHS = /* wgsl */ `
const PI = 3.14159265;
fn sq(x: f32) -> f32 { return x * x; }
fn hash12(p: vec2f) -> f32 { var q = fract(vec3f(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn ign(p: vec2f) -> f32 { return fract(52.9829189 * fract(dot(p, vec2f(.06711056, .00583715)))); }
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
@group(1) @binding(0) var<storage, read> seen: array<vec2u>;        // instance | cluster << 16, how many of it
@group(1) @binding(1) var<storage, read> instances: array<Instance>;
@group(1) @binding(2) var<storage, read> clusters: array<Cluster>;
@group(1) @binding(3) var<storage, read> assets: array<Asset>;
fn place(i: Instance, p: vec3f) -> vec3f { let q = vec4f(p, 1.); return vec3f(dot(i.r0, q), dot(i.r1, q), dot(i.r2, q)); }
fn turn(i: Instance, v: vec3f) -> vec3f { return vec3f(dot(i.r0.xyz, v), dot(i.r1.xyz, v), dot(i.r2.xyz, v)); }
`;

/** Light on a surface. The numbers are Blender's: base colour over pi, a dielectric gloss, light through a leaf. */
export const LIGHT = /* wgsl */ `
struct Surf { base: vec3f, rough: f32, n: vec3f, spec: f32, through: vec3f, trans: f32, ao: f32, glow: vec3f };
fn skyAt(d: vec3f, lod: f32) -> vec3f { let u = atan2(d.x, -d.z) / (2. * PI) + .5; let v = .5 - asin(clamp(d.y, -1., 1.)) / PI; return textureSampleLevel(skyTex, smp, vec2f(u, v), lod).rgb; }
fn skyLight(n: vec3f) -> vec3f {
  let s = &F.sh; let e = (*s)[0].rgb + (*s)[1].rgb * n.y + (*s)[2].rgb * n.z + (*s)[3].rgb * n.x + (*s)[4].rgb * n.x * n.y + (*s)[5].rgb * n.y * n.z + (*s)[6].rgb * (3. * n.z * n.z - 1.) + (*s)[7].rgb * n.x * n.z + (*s)[8].rgb * (n.x * n.x - n.y * n.y);
  return max(e, vec3f(0.)) + F.ground.rgb * (.5 - .5 * n.y);
}
fn shadowTap(c: i32, uv: vec2f, z: f32) -> f32 { return textureSampleCompareLevel(shadowMap, smpCmp, uv, c, z); }
/** How much of the sun's face is seen: the blockers' mean distance sets how soft the edge is. */
fn sunSeen(P: vec3f, n: vec3f, px: vec2f) -> f32 {
  var c = -1; var q = vec3f(0.);
  for (var i = 0; i < 4; i++) { let h = F.cascade[i] * vec4f(P + n * F.cascadeSize[i] / 2048. * 1.2, 1.); let m = max(abs(h.x), abs(h.y)); if (m < .97 && h.z > 0. && h.z < 1.) { c = i; q = h.xyz; break; } }
  if (c < 0) { return 1.; }
  let uv = vec2f(q.x, -q.y) * .5 + .5; let size = F.cascadeSize[c]; let depth = F.cascadeDepth[c]; let bias = .0004 + .35 * size / 2048. / depth;
  let a0 = ign(px + F.options.x * 5.588) * 6.2831; let search = clamp(F.sunDir.w * 14. / size, 1.5 / 2048., .02);
  var hits = 0.; var sum = 0.;
  for (var i = 0; i < 10; i++) { let r = sqrt((f32(i) + .5) / 10.) * search; let a = a0 + f32(i) * 2.39996; let d = textureLoad(shadowMap, vec2i((uv + vec2f(cos(a), sin(a)) * r) * vec2f(textureDimensions(shadowMap))), c, 0); if (d < q.z - bias) { hits += 1.; sum += d; } }
  if (hits < .5) { return 1.; }
  let gap = (q.z - sum / hits) * depth; let soft = max(gap * F.sunDir.w / size, .7 / 2048.);
  var s = 0.;
  for (var i = 0; i < 16; i++) { let r = sqrt((f32(i) + .5) / 16.) * soft; let a = a0 + f32(i) * 2.39996; s += shadowTap(c, uv + vec2f(cos(a), sin(a)) * r, q.z - bias); }
  return s / 16.;
}
fn ggx(n: vec3f, v: vec3f, l: vec3f, rough: f32, f0: f32) -> f32 {
  let h = normalize(v + l); let a = max(rough * rough, .002); let nh = max(dot(n, h), 0.); let nl = max(dot(n, l), 1e-4); let nv = max(dot(n, v), 1e-3); let vh = max(dot(v, h), 0.);
  let d = a * a / (PI * sq(nh * nh * (a * a - 1.) + 1.)); let k = a * .5; let g = 1. / ((nl * (1. - k) + k) * (nv * (1. - k) + k) * 4.); let f = f0 + (1. - f0) * pow(1. - vh, 5.); return d * g * f;
}
fn haze(c: vec3f, P: vec3f) -> vec3f {
  let v = P - F.eye.xyz; let dist = length(v); let d = max(dist - F.haze.x, 0.); let h = exp(-max(P.y, 0.) / F.haze.z) * .75 + .25; let f = (1. - exp(-d * h / F.haze.y)) * F.haze.w;
  let g = pow(max(dot(v / dist, F.sunDir.xyz), 0.), 5.); let col = mix(mix(F.hazeNear.rgb, F.hazeFar.rgb, clamp(dist / 900., 0., 1.)), F.hazeSun.rgb, g); return mix(c, col, f);
}
fn shade(s: Surf, P: vec3f, px: vec2f) -> vec3f {
  let v = normalize(F.eye.xyz - P); let l = F.sunDir.xyz; let nl = dot(s.n, l); var sun = 0.;
  if (nl > 0. || s.trans > 0.) { sun = sunSeen(P, s.n * sign(nl), px); }
  let f0 = .08 * s.spec; let fresnel = f0 + (max(1. - s.rough, f0) - f0) * pow(1. - max(dot(s.n, v), 0.), 5.);
  var c = F.sunCol.rgb * sun * ((1. - s.trans) * (s.base * (1. - f0) / PI * max(nl, 0.) + ggx(s.n, v, l, s.rough, f0) * max(nl, 0.)) + s.trans * s.through / PI * max(-nl, 0.));
  c += s.ao * ((1. - s.trans) * s.base * skyLight(s.n) + s.trans * s.through * skyLight(-s.n)) / PI;
  let r = reflect(-v, s.n); c += s.ao * (1. - s.trans) * fresnel * mix(skyAt(r, 2. + s.rough * 6.), F.ground.rgb / PI, smoothstep(.1, -.2, r.y));
  return haze(c + s.glow, P);
}
`;
