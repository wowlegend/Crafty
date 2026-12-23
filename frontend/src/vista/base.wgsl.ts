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
  ground: vec4f,             // spare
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

export const SKY = /* wgsl */ `
fn skyAt(d: vec3f, lod: f32) -> vec3f { let u = atan2(d.x, -d.z) / (2. * PI) + .5; let v = .5 - asin(clamp(d.y, -1., 1.)) / PI; return textureSampleLevel(skyTex, smp, vec2f(u, v), lod).rgb; }
`;

