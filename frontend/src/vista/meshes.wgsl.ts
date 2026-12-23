import { FRAME, KEEP, MATHS, PHOTOS, WIND } from './common.wgsl.ts';

/** Every solid thing. `kind` is the kind of surface; its own colour and roughness are on its points, a photograph gives it grain. */
export const MESH_KINDS = ['plain', 'stone', 'cliff', 'bark', 'birchbark', 'wood', 'glow', 'leaf', 'range', 'gloss', 'eye', 'soil', 'water', 'seam', 'core'] as const;

export const meshShader = FRAME + MATHS + KEEP + WIND + PHOTOS + /* wgsl */ `
struct Instance { r0: vec4f, r1: vec4f, r2: vec4f, info: vec4f };
@group(1) @binding(0) var<storage, read> things: array<Instance>;
struct Depth { viewProj: mat4x4f };
@group(2) @binding(0) var<uniform> depthView: Depth;
override KIND: u32 = 0u;
struct In { @location(0) p: vec4f, @location(1) n: vec4f, @location(2) c: vec4f, @location(3) a: vec4f };
struct V { @builtin(position) pos: vec4f, @location(0) P: vec3f, @location(1) n: vec3f, @location(2) c: vec4f, @location(3) a: vec4f, @location(4) o: vec3f, @location(5) on: vec3f, @location(6) ao: f32, @location(7) now: vec3f, @location(8) was: vec3f };
fn place(i: Instance, p: vec3f) -> vec3f { let q = vec4f(p, 1.); return vec3f(dot(i.r0, q), dot(i.r1, q), dot(i.r2, q)); }
@vertex fn vs(v: In, @builtin(instance_index) ii: u32) -> V {
  let i = things[ii]; let o = i.info.xyz + abs(i.info.w) * v.p.xyz; let P0 = place(i, o); var P = P0; var Q = P0; if (i.info.w < 0.) { let up = P0.y - i.r1.w; P += swayTree(P0, up, F.eye.w); Q += swayTree(P0, up, F.wind.w); } let now = F.stillViewProj * vec4f(P, 1.); let was = F.prevViewProj * vec4f(Q, 1.); let on = octDecode(v.n.xy); let n = normalize(vec3f(dot(i.r0.xyz, on), dot(i.r1.xyz, on), dot(i.r2.xyz, on)));
  return V(F.viewProj * vec4f(P, 1.), P, n, v.c, v.a, o, on, v.n.z, now.xyw, was.xyw);
}
struct D { @builtin(position) pos: vec4f };
@vertex fn depth(@location(0) p: vec4f, @builtin(instance_index) ii: u32) -> D { let i = things[ii]; return D(depthView.viewProj * vec4f(place(i, i.info.xyz + abs(i.info.w) * p.xyz), 1.)); }
fn photo(p: vec3f, n: vec3f, layer: i32, metres: f32) -> vec4f {
  let w0 = pow(abs(n), vec3f(6.)); let w = w0 / (w0.x + w0.y + w0.z); let q = p / metres;
  let a = textureSample(surfTex, smp, q.zy, layer); let b = textureSample(surfTex, smp, q.xz, layer); let c = textureSample(surfTex, smp, q.xy, layer);
  let t = a * w.x + b * w.y + c * w.z; return vec4f(t.rgb * t.rgb * 6., t.a);
}
/** Presses a height into the normal by how it changes across the screen. */
fn pressed(P: vec3f, n: vec3f, h: f32) -> vec3f {
  let dx = dpdx(P); let dy = dpdy(P); let r1 = cross(dy, n); let r2 = cross(n, dx); let det = dot(dx, r1); let g = sign(det) * (dpdx(h) * r1 + dpdy(h) * r2); return normalize(abs(det) * n - g);
}
fn hash33(p: vec3f) -> vec3f { var q = fract(p * vec3f(.1031, .1030, .0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yxx) * q.zyx); }
fn lumps(p: vec3f) -> vec3f { let i = floor(p); let f = p - i; let u = f * f * (3. - 2. * f); var o = vec3f(0.); for (var k = 0; k < 8; k++) { let c = vec3f(f32(k & 1), f32((k >> 1) & 1), f32(k >> 2)); let w = mix(1. - u, u, c); o += hash33(i + c) * w.x * w.y * w.z; } return o; }
fn rough3(p: vec3f, n: i32) -> vec3f { var o = vec3f(0.); var a = .5; var q = p; var s = 0.; for (var k = 0; k < n; k++) { o += a * lumps(q); s += a; q = q * 2.03 + 17.1; a *= .5; } return o / s; }
/** How far a point is from the nearest wall between cells: where stone was broken, and mended. */
fn wall(p: vec3f) -> f32 {
  let i = floor(p); let f = p - i; var best = 9.; var mr = vec3f(0.); var mg = vec3f(0.);
  for (var k = 0; k < 27; k++) { let g = vec3f(f32(k % 3), f32((k / 3) % 3), f32(k / 9)) - 1.; let r = g + hash33(i + g) - f; let d = dot(r, r); if (d < best) { best = d; mr = r; mg = g; } }
  var e = 9.; for (var k = 0; k < 27; k++) { let g = mg + vec3f(f32(k % 3), f32((k / 3) % 3), f32(k / 9)) - 1.; let r = g + hash33(i + g) - f; let q = r - mr; let l = dot(q, q); if (l > 1e-5) { e = min(e, dot(.5 * (mr + r), q / sqrt(l))); } } return e;
}
/** A line of that width, never thinner than a point of the picture: then it is fainter instead. */
fn vein(d: f32, wide: f32, px: f32) -> f32 { let w = max(wide, px * .75); return (1. - smoothstep(w * .6, w * 1.25, d)) * min(1., wide / w * 1.3); }
fn poured(s: ptr<function, Surf>, g: f32, f: f32) { let k = smoothstep(.35, .68, f); (*s).base = mix((*s).base, mix(vec3f(1., .6, .16), vec3f(1., .8, .42), k) * .35, g); (*s).rough = mix((*s).rough, .28, g); (*s).glow = mix(vec3f(1., .42, .07), vec3f(1., .66, .24), k) * 3.2 * g; }
@fragment fn fs(i: V, @builtin(front_facing) front: bool) -> Kept {
  var s: Surf; let v = normalize(F.eye.xyz - i.P); s.base = i.c.rgb * i.c.rgb; s.rough = i.c.a; var n = normalize(i.n); var ng = cross(dpdx(i.P), dpdy(i.P)); ng *= sign(dot(ng, v)); let seenFrom = sign(dot(n, ng)); n *= select(1., -1., seenFrom < 0.); s.spec = .5; s.trans = 0.; s.through = vec3f(0.); s.ao = i.ao; s.off = .6; s.glow = vec3f(0.);
  if (KIND == 1u || KIND == 13u) { let a = photo(i.o, i.on, 0, 1.25); let b = photo(i.o + 3.7, i.on, 1, 3.1); s.base *= mix(vec3f(1.), a.rgb, .62) * mix(vec3f(1.), b.rgb, .40); n = pressed(i.P, n, a.a * .011 + b.a * .009); s.spec = .38; }
  else if (KIND == 14u) { let g = mix(.10, 1., smoothstep(.36, .50, rough3(i.o * 1.6, 3).x)) * mix(.45, 1., smoothstep(.28, .52, rough3(i.o * 11., 2).y)); poured(&s, g, rough3(i.o * 3., 2).z); }
  else if (KIND == 2u) { let a = photo(i.o, i.on, 2, 5.); s.base *= mix(vec3f(1.), a.rgb, .6); n = pressed(i.P, n, a.a * .06); s.spec = .3; }
  else if (KIND == 3u) { let a = photo(i.o * vec3f(1., .35, 1.), i.on, 3, .85); s.base *= mix(vec3f(1.), a.rgb, .75); n = pressed(i.P, n, a.a * .018); }
  else if (KIND == 6u) { s.glow = s.base * 14.; s.base = vec3f(0.); }
  else if (KIND == 7u) { s.trans = .5; s.through = s.base * 1.45; s.spec = .3; }
  else if (KIND == 10u) { s.glow = mix(s.base, vec3f(1., .97, .92), i.a.x) * (i.a.x * 5. + .22); s.rough = .08; }
  else if (KIND == 11u) {
    let uv = vec2f((i.P.x + 16.) / 32., (-i.P.z + 12.) / 32.); let inside = step(0., uv.x) * step(uv.x, 1.) * step(0., uv.y) * step(uv.y, 1.); let dist = length(i.P - F.eye.xyz); let far = clamp((dist - 14.) / 32., 0., 1.);
    let here = textureSample(soilNear, smpClamp, uv); let a = here.rgb; let b = textureSample(soilFar, smpClamp, uv).rgb; let near = a * a * .25; let away = mix(i.a.rgb * i.a.rgb, b * b * .5, inside); let dirt = photo(i.P, vec3f(0., 1., 0.), 5, 1.7); let path = i.c.r * i.c.r;
    let nn = textureSample(soilNormal, smpClamp, uv).xyz * 2. - 1.; let bent = normalize(vec3f(nn.x, nn.z, -nn.y));
    s.base = mix(away, mix(near, away, far), inside) * mix(vec3f(1.), dirt.rgb, .95 * path); if (inside > .5) { n = normalize(mix(bent, n, far)); } n = pressed(i.P, n, dirt.a * path * .032); s.rough = .7; s.off = 0.; let gold = here.a * inside; if (gold > .003) { poured(&s, gold, rough3(i.o * 3., 2).z); }
  }
  if (KIND == 13u) {   // gold runs where the stone was broken
    let px = length(i.P - F.eye.xyz) * F.options.y; let w = i.o + (rough3(i.o * 1.38, 3) - .5) * .30 * 1.6; let gate = rough3(i.o * vec3f(.9), 2).x; let gate2 = rough3(i.o * 1.7 + 5., 2).y; var g = smoothstep(.90, 1., i.a.x) * smoothstep(.40, .54, rough3(i.o * 1.6, 3).x);
    if (gate > .42) { g = max(g, vein(wall(w * 1.15) / 1.15, .0085, px) * smoothstep(.42, .52, gate)); } if (gate2 > .54) { g = max(g, vein(wall(w * 3.1) / 3.1, .003, px) * smoothstep(.54, .60, gate2)); } if (g > .003) { poured(&s, g, rough3(i.o * 3., 2).z); }
  }
  s.n = n; return keep(s, select(1u, 3u, s.glow.r + s.glow.g + s.glow.b > 0.), went(i.now, i.was));
}
`;
