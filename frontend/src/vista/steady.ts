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
@group(1) @binding(6) var went: texture_2d<f32>;
@group(1) @binding(7) var deepWas: texture_2d<f32>;
@group(1) @binding(2) var past: texture_2d<f32>;
struct Mode { still: f32, first: f32, keep: f32, spread: f32, jitter: vec2f, pad: vec2f };
@group(1) @binding(3) var<uniform> M: Mode;
struct V { @builtin(position) p: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> V { let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return V(vec4f(q.x * 2. - 1., 1. - q.y * 2., 0., 1.), q); }
fn squeeze(c: vec3f) -> vec3f { return c / (1. + max(c.r, max(c.g, c.b))); }
fn loosen(c: vec3f) -> vec3f { return c / max(1. - max(c.r, max(c.g, c.b)), 1e-3); }
fn ycc(c: vec3f) -> vec3f { return vec3f(dot(c, vec3f(.25, .5, .25)), dot(c, vec3f(.5, 0., -.5)), dot(c, vec3f(-.25, .5, -.25))); }
fn rgb(c: vec3f) -> vec3f { let t = c.x - c.z; return vec3f(t + c.y, c.x + c.z, t - c.y); }
override EDGE = -.5;
/** The past, sharper than a plain blend of four points: Catmull and Rom's curve in five looks. More edge than theirs rings, and each frame rings louder. */
fn before(uv: vec2f) -> vec4f {
  let size = vec2f(textureDimensions(past)); let p = uv * size; let c = floor(p - .5) + .5; let f = p - c; let w0 = EDGE * f * (1. + f * (f - 2.)); let w1 = 1. + f * f * ((EDGE + 2.) * f - EDGE - 3.); let w2 = f * (-EDGE + f * (2. * EDGE + 3. - (EDGE + 2.) * f)); let w3 = EDGE * f * f * (1. - f);
  let w12 = w1 + w2; let t0 = (c - 1.) / size; let t3 = (c + 2.) / size; let t12 = (c + w2 / w12) / size; let a = w12.x * w0.y; let b = w0.x * w12.y; let m = w12.x * w12.y; let d = w3.x * w12.y; let e = w12.x * w3.y; let mid = textureSampleLevel(past, smpClamp, t12, 0.);
  let s = a * textureSampleLevel(past, smpClamp, vec2f(t12.x, t0.y), 0.).rgb + b * textureSampleLevel(past, smpClamp, vec2f(t0.x, t12.y), 0.).rgb + m * mid.rgb + d * textureSampleLevel(past, smpClamp, vec2f(t3.x, t12.y), 0.).rgb + e * textureSampleLevel(past, smpClamp, vec2f(t12.x, t3.y), 0.).rgb;
  return vec4f(max(s / (a + b + m + d + e), vec3f(0.)), mid.a);
}
/** At the frame's own size: how the light runs round each point, and where the nearest thing there was a frame ago. */
struct Round { @location(0) mean: vec4f, @location(1) dev: vec4f, @location(2) deep: vec4f };   // deep: how far off the nearest and the furthest point round here are, and whether this place was hidden a frame ago
@fragment fn around(i: V) -> Round {
  let at = vec2i(i.p.xy); let small = vec2f(textureDimensions(now)); let most = vec2i(small) - 1; var mean = vec3f(0.); var sq = vec3f(0.); var z = 0.; var far = 1.; var zt = at;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { let q = clamp(at + vec2i(x, y), vec2i(0), most); let s = ycc(squeeze(max(textureLoad(now, q, 0).rgb, vec3f(0.)))); mean += s; sq += s * s; let d = textureLoad(depth, q, 0); far = min(far, d); if (d > z) { z = d; zt = q; } } }
  mean /= 9.; let ndc = (vec2f(zt) + .5) / small * vec2f(2., -2.) + vec2f(-1., 1.); let w = F.invViewProj * vec4f(ndc, max(z, 1e-7), 1.); let P = vec4f(w.xyz / w.w, 1.); let a = F.stillViewProj * P; let b = F.prevViewProj * P; var go = select((b.xy / b.w - a.xy / a.w) * vec2f(.5, -.5), vec2f(9.), b.w <= 0.); if (z > 0.) { go = textureLoad(went, zt, 0).xy; }   // the sky has no surface to say where it was
  // it was hidden if everything round the place it came from was nearer than it, or further, than it was itself
  let came = i.p.xy + go * small; let was = textureLoad(deepWas, clamp(vec2i(came), vec2i(0), most), 0); let own = .05 / max(z, 1e-6); let then = own + select(0., b.w - a.w, z > 0.); let hidden = select(0., 1., then < was.x * .95 - .05 || then > was.y * 1.05 + .05);
  return Round(vec4f(mean, go.x), vec4f(sqrt(max(sq / 9. - mean * mean, vec3f(0.))), go.y), vec4f(own, .05 / max(far, 1e-6), hidden, 0.));
}
@group(1) @binding(4) var roundMean: texture_2d<f32>;
@group(1) @binding(5) var roundDev: texture_2d<f32>;
@group(1) @binding(8) var roundDeep: texture_2d<f32>;
@fragment fn moving(i: V) -> @location(0) vec4f {
  // where this point of the picture lies among the frame's own points, and how many of the picture's go to one of those
  let small = vec2f(textureDimensions(now)); let ratio = f32(textureDimensions(past).x) / small.x; let p = i.uv * small - M.jitter; let base = vec2i(floor(p - .5)); let most = vec2i(small) - 1; var sum = vec3f(0.); var weight = 0.; var best = 0.; var bestLight = vec3f(0.);
  for (var k = 0; k < 4; k++) { let q = base + vec2i(k & 1, k >> 1); let c = squeeze(max(textureLoad(now, clamp(q, vec2i(0), most), 0).rgb, vec3f(0.))); let o = vec2f(q) + .5 - p; let d2 = dot(o, o); let u = exp(-2. * d2); sum += c * u; weight += u; let w = exp(-.5 * d2 * ratio * ratio / (M.spread * M.spread)); if (w > best) { best = w; bestLight = c; } }
  let me = sum / weight; let near = clamp(vec2i(i.uv * small), vec2i(0), most); let mean = textureSampleLevel(roundMean, smpClamp, i.uv, 0.).xyz; let dev = textureSampleLevel(roundDev, smpClamp, i.uv, 0.).xyz; let uv = i.uv + vec2f(textureLoad(roundMean, near, 0).a, textureLoad(roundDev, near, 0).a);
  if (any(uv < vec2f(0.)) || any(uv > vec2f(1.)) || M.first > .5) { return vec4f(loosen(me), .5); }
  let was = before(uv); var h = ycc(squeeze(was.rgb)); let pace = length((uv - i.uv) * vec2f(textureDimensions(past))); let hid = textureLoad(roundDeep, near, 0).z; let e = dev * mix(1.35, 1., smoothstep(.5, 4., pace)) + 2e-4; let q = abs((h - mean) / e); let far = max(q.x, max(q.y, q.z)); h = select(h, mean + (h - mean) / far, far > 1.);
  // a point of the frame that fell right here counts for much, one that fell half a step away for little
  let mine = mix(mix(me, bestLight, smoothstep(.15, .6, best)), rgb(mean), hid * .6); let trust = clamp(best, .04, 1.); let count = min(was.a / max(sqrt(far), 1.), mix(M.keep, M.pad.x, smoothstep(.02, .15, pace))) * (1. - hid * select(.7, 1., far > 1.)); return vec4f(loosen(rgb(mix(h, ycc(mine), trust / (count + trust)))), count + trust);
}
@fragment fn still(i: V) -> @location(0) vec4f {
  let small = vec2f(textureDimensions(now)); let ratio = f32(textureDimensions(past).x) / small.x; let p = i.uv * small - M.jitter; let near = vec2i(floor(p)); let most = vec2i(small) - 1; var sum = vec3f(0.); var weight = 0.; var wide = vec3f(0.); var wideWeight = 0.;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { let q = near + vec2i(x, y); let c = max(textureLoad(now, clamp(q, vec2i(0), most), 0).rgb, vec3f(0.)); let o = (vec2f(q) + .5 - p); let d2 = dot(o, o); let w = exp(-.5 * d2 * ratio * ratio / (M.spread * M.spread)); sum += c * w; weight += w; let u = exp(-2. * d2); wide += squeeze(c) * u; wideWeight += u; } }
  if (M.first > .5) { return vec4f((sum + loosen(wide / wideWeight) * .02) / (weight + .02), weight + .02); }
  let h = textureLoad(past, vec2i(i.p.xy), 0); return vec4f((h.rgb * h.a + sum) / (h.a + weight), h.a + weight);
}
`;

export class Steady {
  private device: GPUDevice; private pipes: Record<string, GPURenderPipeline> = {}; private uni: GPUBuffer; private both: GPUTexture[] = []; private round: GPUTexture[] = []; private turn = 0; private flip = 0; private frame: GPUBindGroup; private count = 0; private wasStill = false; private layouts: GPUBindGroupLayout[];
  constructor(device: GPUDevice, frame: GPUBuffer) {
    this.device = device; this.uni = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); const FR = GPUShaderStage.FRAGMENT, module = device.createShaderModule({ code: CODE }), tex = (binding: number, sampleType: GPUTextureSampleType = 'float'): GPUBindGroupLayoutEntry => ({ binding, visibility: FR, texture: { sampleType } }), uni: GPUBindGroupLayoutEntry = { binding: 3, visibility: FR, buffer: {} };
    const f = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: FR, buffer: {} }, { binding: 2, visibility: FR, sampler: {} }] }); this.layouts = [[tex(0), tex(1, 'depth'), tex(6), tex(7)], [tex(0), tex(2), uni, tex(4), tex(5), tex(8)], [tex(0), tex(2), uni]].map((entries) => device.createBindGroupLayout({ entries }));
    this.frame = device.createBindGroup({ layout: f, entries: [{ binding: 0, resource: { buffer: frame } }, { binding: 2, resource: device.createSampler({ minFilter: 'linear', magFilter: 'linear' }) }] });
    ['around', 'moving', 'still'].forEach((entryPoint, i) => { this.pipes[entryPoint] = device.createRenderPipeline({ layout: device.createPipelineLayout({ bindGroupLayouts: [f, this.layouts[i]] }), vertex: { module }, fragment: { module, entryPoint, targets: i ? [{ format: HDR }] : [{ format: HDR }, { format: HDR }, { format: HDR }] } }); });
  }
  /** For whoever moves the picture on: how far each place went across, how far down, and how far off it is. */
  get flow(): [GPUTexture, GPUTexture, GPUTexture] { return [this.round[0], this.round[1], this.round[2 + this.flip]]; }
  /** How much of the past counts where things move, in frames that fell just right: every move softens it, so more is worse. */
  brisk = 1.5;
  /** Begins the picture again with the next frame. */
  clear() { this.count = 0; this.wasStill = false; }
  /** How many frames are in the picture. */
  get depthOf() { return this.count; }
  run(enc: GPUCommandEncoder, now: GPUTexture, depth: GPUTexture, went: GPUTexture, w: number, h: number, jitter: [number, number], still: boolean, stamp: Stamp = () => undefined, keep = 12): GPUTexture {
    const U = GPUTextureUsage, make = (label: string, x: number, y: number) => this.device.createTexture({ label, size: [x, y], format: HDR, usage: U.RENDER_ATTACHMENT | U.TEXTURE_BINDING | U.COPY_SRC });
    if (this.both[0]?.width !== w || this.both[0]?.height !== h) { for (const t of this.both) t.destroy(); this.both = [0, 1].map((i) => make(`steady${i}`, w, h)); this.count = 0; } if (this.round[0]?.width !== now.width || this.round[0]?.height !== now.height) { for (const t of this.round) t.destroy(); this.round = [0, 1, 2, 3].map((i) => make(`round${i}`, now.width, now.height)); }
    // a move that ends goes on from what is there, which counts for the few frames it is worth
    this.count = still && this.wasStill ? this.count + 1 : Math.min(this.count, still ? 8 : 60) + 1; this.wasStill = still;
    const from = this.both[this.turn], to = this.both[this.turn = 1 - this.turn]; this.device.queue.writeBuffer(this.uni, 0, new Float32Array([still ? 1 : 0, this.count < 2 ? 1 : 0, keep, 0.42, jitter[0], -jitter[1], this.brisk, 0]));
    const pass = (name: string, layout: number, into: GPUTexture[], e: [number, GPUBindingResource][]) => { const p = enc.beginRenderPass({ colorAttachments: into.map((t) => ({ view: t.createView(), loadOp: 'clear', storeOp: 'store' })), timestampWrites: stamp('steady') }); p.setPipeline(this.pipes[name]); p.setBindGroup(0, this.frame); p.setBindGroup(1, this.device.createBindGroup({ layout: this.layouts[layout], entries: e.map(([binding, resource]) => ({ binding, resource })) })); p.draw(3); p.end(); };
    if (still) pass('still', 2, [to], [[0, now.createView()], [2, from.createView()], [3, { buffer: this.uni }]]);
    else { const deep = this.round[2 + (this.flip = 1 - this.flip)]; pass('around', 0, [this.round[0], this.round[1], deep], [[0, now.createView()], [1, depth.createView()], [6, went.createView()], [7, this.round[3 - this.flip].createView()]]); pass('moving', 1, [to], [[0, now.createView()], [2, from.createView()], [3, { buffer: this.uni }], [4, this.round[0].createView()], [5, this.round[1].createView()], [8, deep.createView()]]); }
    return to;
  }
  destroy() { for (const t of [...this.both, ...this.round]) t.destroy(); this.uni.destroy(); }
}
