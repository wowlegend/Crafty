import { FRAME, KEEP, LIGHT, LIT, MATHS } from './common.wgsl.ts';

/** Lights everything that was kept, each point of the picture once, and puts the sky behind it. */
export const lightShader = FRAME + LIT + MATHS + KEEP + LIGHT + /* wgsl */ `
@group(1) @binding(0) var keptA: texture_2d<f32>;
@group(1) @binding(1) var keptB: texture_2d<f32>;
@group(1) @binding(2) var keptC: texture_2d<f32>;
@group(1) @binding(3) var depth: texture_depth_2d;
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
@fragment fn fs(i: V) -> @location(0) vec4f {
  let at = vec2i(i.pos.xy); let z = textureLoad(depth, at, 0); let w = F.invViewProj * vec4f(i.q, max(z, 1e-6), 1.); let P = w.xyz / w.w;
  if (z <= 0.) { return vec4f(skyAt(normalize(P - F.eye.xyz), 0.), 1.); }
  let a = textureLoad(keptA, at, 0); if (a.a > .999) { return vec4f(haze(textureLoad(keptB, at, 0).rgb, P), 1.); }   // a stand-in: lit when it was drawn
  let s = kept(a, textureLoad(keptB, at, 0), textureLoad(keptC, at, 0)); let strand = u32(a.a * 255. + .5) >> 6u == 2u; let v = normalize(F.eye.xyz - P);
  let toward = select(s.n, normalize(v - s.n * dot(v, s.n) + 1e-5), strand); let nl = dot(toward, F.sunDir.xyz); var sun = 0.; if (strand || nl > 0. || s.trans > 0.) { let soft = strand || (s.trans > .5 && s.off > 0.); sun = sunSeen(P, toward * select(sign(nl), .5, strand), i.pos.xy, select(0., .012, soft), select(0., .05, soft)); }
  let air = airLit(P, toward, select(s.off, 1., strand), ign(i.pos.xy + 7.3)); var c: vec3f; if (strand) { c = hair(s, P, toward, sun, air); } else { c = shade(s, P, sun, air); } return vec4f(haze(c, P), 1.);
}
`;
