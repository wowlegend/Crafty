/** The numbers of a frame, and the sky: what every shader starts from. */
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
  fill: vec4f,               // how much of the sky's light there is beside the real sky's
  cascade: array<mat4x4f, 4>,
  cascadeSize: vec4f,        // metres across
  cascadeDepth: vec4f,       // metres deep
  wind: vec4f,       // which way, how strong, the time a frame ago
  options: vec4f,
  stillViewProj: mat4x4f,    // this frame's, without the hair it looks to the side
  cloudSun: vec4f,
  cloudSky: vec4f,
  band: vec4f,       // how high the haze stands on the horizon, and how much of it
  lamps: array<vec4f, 8>,    // small warm lights, of gold and of eyes: where, and how strong
};
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var smpClamp: sampler;
@group(0) @binding(3) var skyTex: texture_2d<f32>;
`;

export const SKY = /* wgsl */ `
fn skyAt(d: vec3f, lod: f32) -> vec3f { let u = atan2(d.x, -d.z) / (2. * PI) + .5; let v = .5 - asin(clamp(d.y, -1., 1.)) / PI; return textureSampleLevel(skyTex, smp, vec2f(u, v), lod).rgb; }
`;

/** The wind: gusts that roll over the land, the same for everything that stands in them. Its answer is how far a thing one metre tall, and easy to bend, is pushed over. */
export const WIND = /* wgsl */ `
fn gust(P: vec3f, t: f32) -> vec3f {
  let d = F.wind.xy; let along = dot(P.xz, d); let side = dot(P.xz, vec2f(-d.y, d.x)); let swell = sin(along * .42 - t * 1.55 + 1.7 * sin(side * .23 + t * .21)); let ripple = sin(along * 1.35 - t * 3.3 + side * .7 + 1.3 * swell); let cross = sin(along * .8 + side * 1.1 - t * 2.35);
  let push = .05 + .06 * swell + .025 * ripple; return vec3f(d.x * push - d.y * cross * .03, 0., d.y * push + d.x * cross * .03) * F.wind.z;
}
/** A tree gives by its height, slowly at the foot: what each part of it, wood or leaf, is moved by. */
fn swayTree(P: vec3f, up: f32, t: f32) -> vec3f { let h = max(up, 0.); let g = gust(vec3f(P.x, 0., P.z) * .35, t * .8); return vec3f(g.x, -.15 * length(g.xz), g.z) * h * h / (h + 9.) * .10; }
`;
