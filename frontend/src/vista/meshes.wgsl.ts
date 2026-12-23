import { FRAME, LIGHT, LIT, MATHS } from './common.wgsl.ts';

/** Every solid thing. `kind` is the kind of surface; its own colour and roughness are on its points, a photograph gives it grain. */
export const MESH_KINDS = ['plain', 'stone', 'cliff', 'bark', 'birchbark', 'wood', 'glow', 'leaf', 'range', 'gloss', 'eye', 'soil', 'water'] as const;

export const meshShader = FRAME + LIT + MATHS + LIGHT + /* wgsl */ `
struct Instance { r0: vec4f, r1: vec4f, r2: vec4f, info: vec4f };
@group(1) @binding(0) var<storage, read> things: array<Instance>;
struct Depth { viewProj: mat4x4f };
@group(2) @binding(0) var<uniform> depthView: Depth;
override KIND: u32 = 0u;
struct In { @location(0) p: vec4f, @location(1) n: vec2f, @location(2) c: vec4f, @location(3) a: vec4f };
struct V { @builtin(position) pos: vec4f, @location(0) P: vec3f, @location(1) n: vec3f, @location(2) c: vec4f, @location(3) a: vec4f, @location(4) o: vec3f, @location(5) on: vec3f };
fn place(i: Instance, p: vec3f) -> vec3f { let q = vec4f(p, 1.); return vec3f(dot(i.r0, q), dot(i.r1, q), dot(i.r2, q)); }
@vertex fn vs(v: In, @builtin(instance_index) ii: u32) -> V {
  let i = things[ii]; let o = i.info.xyz + i.info.w * v.p.xyz; let P = place(i, o); let on = octDecode(v.n); let n = normalize(vec3f(dot(i.r0.xyz, on), dot(i.r1.xyz, on), dot(i.r2.xyz, on)));
  return V(F.viewProj * vec4f(P, 1.), P, n, v.c, v.a, o, on);
}
struct D { @builtin(position) pos: vec4f };
@vertex fn depth(@location(0) p: vec4f, @builtin(instance_index) ii: u32) -> D { let i = things[ii]; return D(depthView.viewProj * vec4f(place(i, i.info.xyz + i.info.w * p.xyz), 1.)); }
fn photo(p: vec3f, n: vec3f, layer: i32, metres: f32) -> vec4f {
  let w0 = pow(abs(n), vec3f(6.)); let w = w0 / (w0.x + w0.y + w0.z); let q = p / metres;
  let a = textureSample(surfTex, smp, q.zy, layer); let b = textureSample(surfTex, smp, q.xz, layer); let c = textureSample(surfTex, smp, q.xy, layer);
  let t = a * w.x + b * w.y + c * w.z; return vec4f(t.rgb * t.rgb * 6., t.a);
}
/** Presses a height into the normal by how it changes across the screen. */
fn pressed(P: vec3f, n: vec3f, h: f32) -> vec3f {
  let dx = dpdx(P); let dy = dpdy(P); let r1 = cross(dy, n); let r2 = cross(n, dx); let det = dot(dx, r1); let g = sign(det) * (dpdx(h) * r1 + dpdy(h) * r2); return normalize(abs(det) * n - g);
}
@fragment fn fs(i: V, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  var s: Surf; let v = normalize(F.eye.xyz - i.P); s.base = i.c.rgb * i.c.rgb; s.rough = i.c.a; var n = normalize(i.n); var ng = cross(dpdx(i.P), dpdy(i.P)); ng *= sign(dot(ng, v)); let seenFrom = sign(dot(n, ng)); n *= select(1., -1., seenFrom < 0.); s.spec = .5; s.trans = 0.; s.through = vec3f(0.); s.ao = 1.; s.glow = vec3f(0.);
  if (KIND == 1u) { let a = photo(i.o, i.on, 0, 1.25); let b = photo(i.o + 3.7, i.on, 1, 3.1); s.base *= mix(vec3f(1.), a.rgb, .62) * mix(vec3f(1.), b.rgb, .40); n = pressed(i.P, n, a.a * .011 + b.a * .009); s.spec = .38; }
  else if (KIND == 2u) { let a = photo(i.o, i.on, 2, 5.); s.base *= mix(vec3f(1.), a.rgb, .6); n = pressed(i.P, n, a.a * .06); s.spec = .3; }
  else if (KIND == 3u) { let a = photo(i.o * vec3f(1., .35, 1.), i.on, 3, .85); s.base *= mix(vec3f(1.), a.rgb, .75); n = pressed(i.P, n, a.a * .018); }
  else if (KIND == 6u) { s.glow = s.base * 4.; s.base = vec3f(0.); }
  else if (KIND == 7u) { s.trans = .5; s.through = s.base * 1.45; s.spec = .3; }
  else if (KIND == 10u) { s.glow = mix(s.base, vec3f(1., .97, .92), i.a.x) * (i.a.x * 5. + .22); s.rough = .08; }
  else if (KIND == 11u) {
    let uv = vec2f((i.P.x + 16.) / 32., (-i.P.z + 12.) / 32.); let inside = step(0., uv.x) * step(uv.x, 1.) * step(0., uv.y) * step(uv.y, 1.); let dist = length(i.P - F.eye.xyz); let far = clamp((dist - 14.) / 32., 0., 1.);
    let a = textureSample(soilNear, smpClamp, uv).rgb; let b = textureSample(soilFar, smpClamp, uv).rgb; let near = a * a * .25; let away = mix(i.a.rgb * i.a.rgb, b * b * .5, inside); let dirt = photo(i.P, vec3f(0., 1., 0.), 5, 1.7); let path = i.c.r * i.c.r;
    let nn = textureSample(soilNormal, smpClamp, uv).xyz * 2. - 1.; let bent = normalize(vec3f(nn.x, nn.z, -nn.y));
    s.base = mix(away, mix(near, away, far), inside) * mix(vec3f(1.), dirt.rgb, .95 * path); if (inside > .5) { n = normalize(mix(bent, n, far)); } n = pressed(i.P, n, dirt.a * path * .032); s.rough = .7;
  }
  s.n = n; return vec4f(shade(s, i.P, i.pos.xy), 1.);
}
`;

/** The sky behind everything: the same picture that lights the scene. */
export const skyShader = FRAME + LIT + MATHS + LIGHT + /* wgsl */ `
struct V { @builtin(position) pos: vec4f, @location(0) q: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> V { let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2. - 1.; return V(vec4f(q, 0., 1.), q); }
@fragment fn fs(i: V) -> @location(0) vec4f { let a = F.invViewProj * vec4f(i.q, .5, 1.); return vec4f(skyAt(normalize(a.xyz / a.w - F.eye.xyz), 0.), 1.); }
`;
