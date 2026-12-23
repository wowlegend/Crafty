import { FRAME, KEEP, LIGHT, LIT, MATHS } from './common.wgsl.ts';
import { RING } from './ring.ts';

/** Lights everything that was kept, each point of the picture once, and puts the sky behind it. */
export const lightShader = FRAME + LIT + MATHS + KEEP + LIGHT + RING + /* wgsl */ `
@group(1) @binding(0) var keptA: texture_2d<f32>;
@group(1) @binding(1) var keptB: texture_2d<f32>;
@group(1) @binding(2) var keptC: texture_2d<f32>;
@group(1) @binding(3) var depth: texture_depth_2d;
@group(1) @binding(7) var wentTex: texture_2d<f32>;
@group(0) @binding(16) var clearTex: texture_2d<f32>;
@group(0) @binding(17) var cloudTex: texture_2d<f32>;
/** The sky as the eye sees it: clear air, and in front of it the clouds, each part of their light in the colour of what gives it. */
fn skySeen(d: vec3f, by: vec2f) -> vec3f {
  let up = asin(clamp(d.y, 0., 1.)) / (.5 * PI); let u = atan2(d.x, -d.z) / (2. * PI) + .5; let clear = textureSampleLevel(clearTex, smp, vec2f(u, clamp(1. - up, .002, .998)), 0.).rgb;
  let size = vec2f(textureDimensions(cloudTex)); let c = textureSampleLevel(cloudTex, smp, vec2f(u + by.x / size.x, clamp(1. - up + by.y / size.y, .001, .999)), 0.); let low = clamp(1. - d.y / F.band.x, 0., 1.) * F.band.y;
  return clear * c.a + (1. - low) * (c.r * c.r * 4. * F.cloudSun.rgb + c.g * c.g * 2. * F.cloudSky.rgb + c.b * F.hazeFar.rgb) + low * F.hazeFar.rgb * (1. - c.a);
}
struct V { @builtin(position) pos: vec4f, @location(0) q: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> V { let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2. - 1.; return V(vec4f(q, 0., 1.), q); }
/** A soft body of light round the thread, one sharp shine along it, one coloured one that has been through it. */
fn hair(s: Surf, P: vec3f, fz: vec3f, sun: f32, air: Lit) -> vec3f {
  let v = normalize(F.eye.xyz - P); let T = s.n; let X = normalize(cross(T, v)); let x = s.rough * 2. - 1.; let n = normalize(X * x * .9 + fz * sqrt(max(1. - .81 * x * x, 0.))); let l = F.sunDir.xyz;
  let sl = dot(T, l); let cl = sqrt(max(1. - sl * sl, 0.)); let sv = dot(T, v); let cosPhi = dot(normalize(l - T * sl + 1e-5), normalize(v - T * sv + 1e-5));
  let shift = .05; let g = (sl + sv) * .5; let b1 = .16; let b2 = .10; let R = exp(-.5 * sq((g - shift) / b1)) / (b1 * 2.5) * .25 * sqrt(max(.5 + .5 * cosPhi, 0.)); let TT = exp(-.5 * sq((g + shift * .5) / b2)) / (b2 * 2.5) * exp(-3.65 * cosPhi - 3.98);
  let wrap = clamp((dot(n, l) + .35) / 1.35, 0., 1.); let body = s.base * .6 / PI * mix(cl * .55, wrap, .55);
  return F.sunCol.rgb * sun * (body + (R * .045 + TT * .6 * s.base) * cl) + (s.base * .56 + .06) * airOn(air, normalize(n + fz)) * s.ao;
}
/** The light that leaves a point that was kept, before the air between here and there. */
fn lit(at: vec2i, px: vec2f, P: vec3f, a: vec4f) -> vec3f {
  let s = kept(a, textureLoad(keptB, at, 0), textureLoad(keptC, at, 0)); let strand = u32(a.a * 255. + .5) >> 6u == 2u; let v = normalize(F.eye.xyz - P);
  let toward = select(s.n, normalize(v - s.n * dot(v, s.n) + 1e-5), strand); let nl = dot(toward, F.sunDir.xyz); var sun = 0.; if (strand || nl > 0. || s.trans > 0.) { let soft = strand || (s.trans > .5 && s.off > 0.); sun = sunSeen(P, toward * select(sign(nl), .5, strand), px, select(0., .012, soft), select(0., .05, soft)); }
  var lamps = vec3f(0.); let heart = P - F.lamps[7].xyz; if (dot(heart, heart) < F.lamps[7].w) { for (var k = 0; k < 7; k++) { let d = F.lamps[k].xyz - P; let r = dot(d, d) + .03; let c = dot(d, toward) / sqrt(r); lamps += .5 * F.lamps[k].w / (12.566 * r) * max(select(c, c * .5 + .5, strand || s.trans > 0.), 0.); } lamps *= smoothstep(F.lamps[7].w, F.lamps[7].w * .5, dot(heart, heart)) * s.ao; }
  let warm = vec3f(1., .56, .17) * lamps * s.base / PI; let air = airLit(P, toward, select(s.off, 1., strand), ign(px + 7.3)); if (strand) { return hair(s, P, toward, sun, air) + warm; } return shade(s, P, sun, air) + warm;
}
fn whereIs(q: vec2f, z: f32) -> vec3f { let w = F.invViewProj * vec4f(q, max(z, 1e-6), 1.); return w.xyz / w.w; }
/** One slice of the ring: its light, and how far off each point is. */
struct Slice { @location(0) light: vec4f, @location(1) far: f32 };
@fragment fn slice(i: V) -> Slice { let at = vec2i((vec2f(i.q.x, -i.q.y) * .5 + .5) * vec2f(textureDimensions(depth))); let z = textureLoad(depth, at, 0); if (z <= 0.) { return Slice(vec4f(0.), 0.); } return Slice(vec4f(tuck(lit(at, i.pos.xy, whereIs(i.q, z), textureLoad(keptA, at, 0))), 1.), .05 / z); }
/** The picture's light, and of each point how far it has come across the picture since the one before and how far off it is. */
struct Out { @location(0) light: vec4f, @location(1) flow: vec4f };
fn flowOf(P: vec3f, Q: vec3f, z: f32) -> vec4f { return vec4f(went((F.stillViewProj * vec4f(P, 1.)).xyw, (F.prevViewProj * vec4f(Q, 1.)).xyw), min(z, 5e4), 0.); }
@fragment fn fs(i: V) -> Out {
  let at = vec2i(i.pos.xy); let z = textureLoad(depth, at, 0); let P = whereIs(i.q, z); let E = F.eye.xyz; let v = normalize(P - E); let own = select(.05 / z, 1e6, z <= 0.);
  if (R.size.w > .5 && own > 18.) {
    let b = beyond(E, v, dice(i.pos.xy)); let far = b.t * (F.viewProj * vec4f(v, 0.)).w; if (b.t > 0. && far < own) { let Q = E + v * b.t; let up = clamp(Q.y - E.y + 1.5, 0., 14.); return Out(vec4f(haze(b.light, Q), 1.), flowOf(Q, Q - b.sway + swayTree(Q, up, F.wind.w), far)); }
  }
  if (z <= 0.) { return Out(vec4f(skySeen(v, dice(i.pos.xy)), 1.), flowOf(E + v * 1e5, E + v * 1e5, 5e4)); }
  let a = textureLoad(keptA, at, 0); let flow = vec4f(textureLoad(wentTex, at, 0).xy, own, 0.); if (a.a > .999) { return Out(vec4f(haze(textureLoad(keptB, at, 0).rgb, P), 1.), flow); }   // a stand-in: lit when it was drawn
  return Out(vec4f(haze(lit(at, i.pos.xy, P, a), P), 1.), flow);
}
`;
