import type { M4 } from './engine.ts';
import type { Steady } from './steady.ts';
import { again, type Stamp } from './clock.ts';

/**
 * A picture takes more than one frame to draw, and the eye does not wait. Each frame in between is the last whole picture, every point of it moved
 * to where it is from here and now: how far off it was is known, and so is how it was moving by itself. This says, for each place in the new
 * frame, how far to the side in the last picture to look; the finish looks there.
 */
export type Taken = { eye: number[]; x: number[]; y: number[]; f: number[]; now: M4; was: M4; time: number; before: number; onward: number };

const CODE = /* wgsl */ `
struct Two { at: vec4f, far: vec4f, right: vec4f, up: vec4f };       // a point of the picture z metres off is at + z (far + x right + y up), seen from another place
struct W { now: Two, was: Two, age: f32, pad: vec3f };
@group(0) @binding(0) var<uniform> U: W;
@group(0) @binding(1) var goX: texture_2d<f32>;
@group(0) @binding(2) var goY: texture_2d<f32>;
@group(0) @binding(3) var deep: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return vec4f(q.x * 2. - 1., 1. - q.y * 2., 0., 1.); }
fn see(t: Two, s: vec2f, z: f32) -> vec2f { let c = t.at + z * (t.far + (s.x * 2. - 1.) * t.right + (1. - 2. * s.y) * t.up); return vec2f(c.x, -c.y) / max(c.w, .01) * .5 + .5; }
/** Where the point that was at s is now, and how far off it was. */
fn flow(s: vec2f, size: vec2f) -> vec3f {
  let q = vec2i(clamp(s, vec2f(0.), vec2f(.99999)) * size); let z = textureLoad(deep, q, 0).x; let went = vec2f(textureLoad(goX, q, 0).a, textureLoad(goY, q, 0).a); let own = went - (see(U.was, s, z) - s); return vec3f(see(U.now, s, z) - own * U.age, z);
}
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec2f {
  let size = vec2f(textureDimensions(deep)); let uv = p.xy / size; var from_ = array<vec2f, 2>(uv, uv); let r = vec2f(.010, .010 * size.x / size.y); var least = 1e9;
  // two guesses: that it moved like what was right here, and like the nearest thing round here
  for (var k = 0; k < 5; k++) { let s = uv + r * vec2f(f32(k & 1) * 2. - 1., f32(k >> 1) * 2. - 1.) * select(1., 0., k == 4); let f = flow(s, size); let d = f.xy - s; if (k == 4) { from_[0] = uv - d; } if (f.z < least) { least = f.z; from_[1] = uv - d; } }
  var best = from_[0]; var mark = 1e9;
  for (var g = 0; g < 2; g++) {
    var s = from_[g]; var f = flow(s, size); var e = uv - f.xy; for (var k = 0; k < 2; k++) { s += e; f = flow(s, size); e = uv - f.xy; }
    // of two that both lead here the nearer hides the other; where neither does, something has come into sight that no picture has yet
    let miss = length(e * size); let score = select(10. + miss, f.z / (f.z + 5.), miss < 1.5); if (score < mark) { mark = score; best = s + select(vec2f(0.), e, miss < 1.5); }
  }
  return clamp(best, vec2f(0.), vec2f(1.)) - uv;
}
`;

export class Warp {
  private device: GPUDevice; private pipe: GPURenderPipeline; private uni: GPUBuffer; private to?: GPUTexture; private data = new Float32Array(36);
  constructor(device: GPUDevice) {
    this.device = device; this.uni = device.createBuffer({ size: 160, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); const module = device.createShaderModule({ code: CODE }), FR = GPUShaderStage.FRAGMENT;
    const layout = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: FR, buffer: {} }, ...[1, 2, 3].map((binding): GPUBindGroupLayoutEntry => ({ binding, visibility: FR, texture: {} }))] }); this.pipe = device.createRenderPipeline({ layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }), vertex: { module }, fragment: { module, targets: [{ format: 'rg16float' }] } });
  }
  run(enc: GPUCommandEncoder, steady: Steady, was: Taken, now: M4, time: number, stamp: Stamp = () => undefined): GPUTexture {
    const [goX, goY, deep] = steady.flow, U = GPUTextureUsage, D = this.data; if (this.to?.width !== deep.width || this.to.height !== deep.height) { this.to?.destroy(); this.to = this.device.createTexture({ size: [deep.width, deep.height], format: 'rg16float', usage: U.RENDER_ATTACHMENT | U.TEXTURE_BINDING }); }
    [now, was.was].forEach((M, k) => { [[...was.eye, 1], [...was.f, 0], [...was.x, 0], [...was.y, 0]].forEach((v, j) => { for (let r = 0; r < 4; r++) D[k * 16 + j * 4 + r] = M[r] * v[0] + M[4 + r] * v[1] + M[8 + r] * v[2] + M[12 + r] * v[3]; }); });
    D[32] = Math.min(2, (time - was.time) / Math.max(1e-3, was.time - was.before)); this.device.queue.writeBuffer(this.uni, 0, D);
    for (let n = again.move ?? 1; n > 0; n--) { const p = enc.beginRenderPass({ colorAttachments: [{ view: this.to.createView(), loadOp: 'clear', storeOp: 'store' }], timestampWrites: stamp('move') }); p.setPipeline(this.pipe); p.setBindGroup(0, this.device.createBindGroup({ layout: this.pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: this.uni } }, ...[goX, goY, deep].map((t, i) => ({ binding: i + 1, resource: t.createView() }))] })); p.draw(3); p.end(); } return this.to;
  }
  destroy() { this.to?.destroy(); this.uni.destroy(); }
}
