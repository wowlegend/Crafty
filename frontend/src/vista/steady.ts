import { FRAME } from './common.wgsl.ts';
import { HDR } from './engine.ts';
import type { Stamp } from './clock.ts';

/**
 * Each frame looks from a hair to the side, and may be smaller than the picture. This lays every frame's points where they truly fell in the
 * picture and adds them up: all of them while nothing moves, so that a still view ends as fine as one drawn at four times the size, and the ones
 * that still fit while something does.
 */
const CODE = FRAME + /* wgsl */ `
@group(1) @binding(0) var now: texture_2d<f32>;
@group(1) @binding(1) var depth: texture_depth_2d;
@group(1) @binding(2) var past: texture_2d<f32>;
struct Mode { still: f32, first: f32, keep: f32, spread: f32, jitter: vec2f, pad: vec2f };
@group(1) @binding(3) var<uniform> M: Mode;
struct V { @builtin(position) p: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> V { let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return V(vec4f(q.x * 2. - 1., 1. - q.y * 2., 0., 1.), q); }
fn squeeze(c: vec3f) -> vec3f { return c / (1. + max(c.r, max(c.g, c.b))); }
fn loosen(c: vec3f) -> vec3f { return c / max(1. - max(c.r, max(c.g, c.b)), 1e-3); }
fn ycc(c: vec3f) -> vec3f { return vec3f(dot(c, vec3f(.25, .5, .25)), dot(c, vec3f(.5, 0., -.5)), dot(c, vec3f(-.25, .5, -.25))); }
fn rgb(c: vec3f) -> vec3f { let t = c.x - c.z; return vec3f(t + c.y, c.x + c.z, t - c.y); }
/** The past, sharper than a plain blend of four points: Catmull and Rom's curve in five looks. */
fn before(uv: vec2f) -> vec4f {
  let size = vec2f(textureDimensions(past)); let p = uv * size; let c = floor(p - .5) + .5; let f = p - c; let w0 = f * (-.5 + f * (1. - .5 * f)); let w1 = 1. + f * f * (-2.5 + 1.5 * f); let w2 = f * (.5 + f * (2. - 1.5 * f)); let w3 = f * f * (-.5 + .5 * f);
  let w12 = w1 + w2; let t0 = (c - 1.) / size; let t3 = (c + 2.) / size; let t12 = (c + w2 / w12) / size; let a = w12.x * w0.y; let b = w0.x * w12.y; let m = w12.x * w12.y; let d = w3.x * w12.y; let e = w12.x * w3.y; let mid = textureSampleLevel(past, smpClamp, t12, 0.);
  let s = a * textureSampleLevel(past, smpClamp, vec2f(t12.x, t0.y), 0.).rgb + b * textureSampleLevel(past, smpClamp, vec2f(t0.x, t12.y), 0.).rgb + m * mid.rgb + d * textureSampleLevel(past, smpClamp, vec2f(t3.x, t12.y), 0.).rgb + e * textureSampleLevel(past, smpClamp, vec2f(t12.x, t3.y), 0.).rgb;
  return vec4f(max(s / (a + b + m + d + e), vec3f(0.)), mid.a);
}
@fragment fn fs(i: V) -> @location(0) vec4f {
  // where this point of the picture lies among the frame's own points, and how many of the picture's go to one of those
  let small = vec2f(textureDimensions(now)); let big = vec2f(textureDimensions(past)); let ratio = big.x / small.x; let p = i.uv * small - M.jitter; let near = vec2i(floor(p)); let most = vec2i(small) - 1;
  var sum = vec3f(0.); var weight = 0.; var wide = vec3f(0.); var wideWeight = 0.; var mean = vec3f(0.); var sq = vec3f(0.); var z = 0.; var zt = near; var best = 0.;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let q = near + vec2i(x, y); let at = clamp(q, vec2i(0), most); let c = max(textureLoad(now, at, 0).rgb, vec3f(0.)); let o = (vec2f(q) + .5 - p); let d2 = dot(o, o); let w = exp(-.5 * d2 * ratio * ratio / (M.spread * M.spread)); sum += c * w; weight += w; best = max(best, w); let u = exp(-2. * d2); wide += squeeze(c) * u; wideWeight += u;
    let s = ycc(squeeze(c)); mean += s; sq += s * s; let dz = textureLoad(depth, at, 0); if (dz > z) { z = dz; zt = at; }
  } }
  if (M.still > .5) {
    if (M.first > .5) { return vec4f((sum + loosen(wide / wideWeight) * .02) / (weight + .02), weight + .02); }
    let h = textureLoad(past, vec2i(i.p.xy), 0); return vec4f((h.rgb * h.a + sum) / (h.a + weight), h.a + weight);
  }
  mean /= 9.; let dev = sqrt(max(sq / 9. - mean * mean, vec3f(0.))); let me = wide / wideWeight; let mine = select(me, squeeze(sum / max(weight, 1e-4)), best > .3);
  let ndc = (vec2f(zt) + .5) / small * vec2f(2., -2.) + vec2f(-1., 1.); let w = F.invViewProj * vec4f(ndc, max(z, 1e-7), 1.); let P = vec4f(w.xyz / w.w, 1.); let a = F.stillViewProj * P; let b = F.prevViewProj * P;
  let uv = i.uv + (b.xy / b.w - a.xy / a.w) * vec2f(.5, -.5);
  if (any(uv < vec2f(0.)) || any(uv > vec2f(1.)) || b.w <= 0. || M.first > .5) { return vec4f(loosen(me), .5); }
  let was = before(uv); var h = ycc(squeeze(was.rgb)); let e = dev * 1.35 + 2e-4; let q = abs((h - mean) / e); let far = max(q.x, max(q.y, q.z)); h = select(h, mean + (h - mean) / far, far > 1.);
  // a point of the frame that fell right here counts for much, one that fell half a step away for little
  let trust = clamp(best, .04, 1.); let count = min(was.a / max(sqrt(far), 1.), M.keep); return vec4f(loosen(rgb(mix(h, ycc(mine), trust / (count + trust)))), count + trust);
}
`;

export class Steady {
  private device: GPUDevice; private pipe: GPURenderPipeline; private uni: GPUBuffer; private both: GPUTexture[] = []; private turn = 0; private frame: GPUBindGroup; private bind: GPUBindGroupLayout; private count = 0; private wasStill = false;
  constructor(device: GPUDevice, frame: GPUBuffer) {
    this.device = device; this.uni = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); const FR = GPUShaderStage.FRAGMENT, module = device.createShaderModule({ code: CODE });
    const f = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: FR, buffer: {} }, { binding: 2, visibility: FR, sampler: {} }] }); this.bind = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: FR, texture: {} }, { binding: 1, visibility: FR, texture: { sampleType: 'depth' } }, { binding: 2, visibility: FR, texture: {} }, { binding: 3, visibility: FR, buffer: {} }] });
    this.frame = device.createBindGroup({ layout: f, entries: [{ binding: 0, resource: { buffer: frame } }, { binding: 2, resource: device.createSampler({ minFilter: 'linear', magFilter: 'linear' }) }] });
    this.pipe = device.createRenderPipeline({ layout: device.createPipelineLayout({ bindGroupLayouts: [f, this.bind] }), vertex: { module }, fragment: { module, targets: [{ format: HDR }] } });
  }
  /** How many frames are in the picture. */
  get depthOf() { return this.count; }
  run(enc: GPUCommandEncoder, now: GPUTexture, depth: GPUTexture, w: number, h: number, jitter: [number, number], still: boolean, stamp: Stamp = () => undefined, keep = 12): GPUTexture {
    if (this.both[0]?.width !== w || this.both[0]?.height !== h) { for (const t of this.both) t.destroy(); this.both = [0, 1].map((i) => this.device.createTexture({ label: `steady${i}`, size: [w, h], format: HDR, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC })); this.count = 0; }
    // a move that ends goes on from what is there, which counts for the few frames it is worth
    this.count = still && this.wasStill ? this.count + 1 : Math.min(this.count, still ? 8 : 60) + 1; this.wasStill = still;
    const from = this.both[this.turn], to = this.both[this.turn = 1 - this.turn]; this.device.queue.writeBuffer(this.uni, 0, new Float32Array([still ? 1 : 0, this.count < 2 ? 1 : 0, keep, 0.42, jitter[0], -jitter[1], 0, 0]));
    const p = enc.beginRenderPass({ colorAttachments: [{ view: to.createView(), loadOp: 'clear', storeOp: 'store' }], timestampWrites: stamp('steady') }); p.setPipeline(this.pipe); p.setBindGroup(0, this.frame);
    p.setBindGroup(1, this.device.createBindGroup({ layout: this.bind, entries: [{ binding: 0, resource: now.createView() }, { binding: 1, resource: depth.createView() }, { binding: 2, resource: from.createView() }, { binding: 3, resource: { buffer: this.uni } }] })); p.draw(3); p.end(); return to;
  }
}
