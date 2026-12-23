import { HDR } from './engine.ts';
import { again, type Stamp } from './clock.ts';

/** The last steps from light to picture: bloom, colour of shade and sun, local contrast, film. The numbers are the look picture's own. */
const SHARED = /* wgsl */ `
struct Grade { ev: f32, sat: f32, power: f32, bloom: f32, shadow: vec3f, vig: f32, high: vec3f, clar: f32, fine: f32, px: f32, width: f32, height: f32, blurs: vec4f, levels: vec4f, wideLevel: f32, dither: f32, pad: vec2f };
@group(0) @binding(0) var<uniform> G: Grade;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var a: texture_2d<f32>;
@group(0) @binding(3) var b: texture_2d<f32>;
struct V { @builtin(position) p: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> V { let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return V(vec4f(q.x * 2. - 1., 1. - q.y * 2., 0., 1.), q); }
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(.2126, .7152, .0722)); }
fn wide(l: f32) -> f32 { return log(l + .02); }
struct Two { @location(0) soft: vec4f, @location(1) bright: vec4f };
`;
const FIRST = SHARED + /* wgsl */ `
/** A quarter of the size, by four looks that each take in four points: the light and its log, and what is brighter than white. */
@fragment fn fs(i: V) -> Two {
  let e = 1. / vec2f(textureDimensions(a)); var c = vec3f(0.); var l = 0.; var h = vec3f(0.);
  for (var k = 0; k < 4; k++) { let x = max(textureSampleLevel(a, smp, i.uv + e * (vec2f(f32(k & 1), f32(k >> 1)) * 2. - 1.), 0.).rgb, vec3f(0.)) * exp2(G.ev); c += x; l += wide(lum(x)); h += min(max(x - .9, vec3f(0.)), vec3f(6.)); }
  return Two(vec4f(c, l) * .25, vec4f(h * .25, 1.));
}
`;
const HALVE = SHARED + /* wgsl */ `@fragment fn fs(i: V) -> Two { return Two(textureSampleLevel(a, smp, i.uv, 0.), textureSampleLevel(b, smp, i.uv, 0.)); }`;
const BLUR = SHARED + /* wgsl */ `
override ACROSS: f32 = 1.; override WHICH: u32 = 0u;
@fragment fn fs(i: V) -> @location(0) vec4f {
  let s = G.blurs[WHICH]; let d = vec2f(ACROSS, 1. - ACROSS) / vec2f(textureDimensions(a)); let r = i32(ceil(s * 2.6)); var c = vec4f(0.); var w = 0.;
  for (var k = -r; k <= r; k++) { let g = exp(-.5 * f32(k * k) / (s * s)); c += g * textureSampleLevel(a, smp, i.uv + d * f32(k), 0.); w += g; } return c / w;
}
`;
const LAST = SHARED + /* wgsl */ `
@group(1) @binding(0) var glowA: texture_2d<f32>;
@group(1) @binding(1) var glowB: texture_2d<f32>;
@group(1) @binding(2) var glowC: texture_2d<f32>;
@group(1) @binding(3) var around: texture_2d<f32>;
@group(1) @binding(4) var aside: texture_2d<f32>;      // how far to the side to look, when the picture is moved on (warp.ts)
fn sharp(uv: vec2f) -> vec3f {
  let size = vec2f(textureDimensions(a)); let p = uv * size; let c = floor(p - .5) + .5; let f = p - c; let w0 = f * (-.5 + f * (1. - .5 * f)); let w1 = 1. + f * f * (-2.5 + 1.5 * f); let w2 = f * (.5 + f * (2. - 1.5 * f)); let w3 = f * f * (-.5 + .5 * f);
  let w = w1 + w2; let t0 = (c - 1.) / size; let t3 = (c + 2.) / size; let t = (c + w2 / w) / size; let k = vec4f(w.x * w0.y, w0.x * w.y, w3.x * w.y, w.x * w3.y); let m = w.x * w.y;
  return max(k.x * textureSampleLevel(a, smp, vec2f(t.x, t0.y), 0.).rgb + k.y * textureSampleLevel(a, smp, vec2f(t0.x, t.y), 0.).rgb + m * textureSampleLevel(a, smp, t, 0.).rgb + k.z * textureSampleLevel(a, smp, vec2f(t3.x, t.y), 0.).rgb + k.w * textureSampleLevel(a, smp, vec2f(t.x, t3.y), 0.).rgb, vec3f(0.)) / (k.x + k.y + k.z + k.w + m);
}
/** AgX, as Blender has it. */
fn film(c0: vec3f) -> vec3f {
  let A = mat3x3f(.6274, .0691, .0164, .3293, .9195, .0880, .0433, .0113, .8956); let B = mat3x3f(.856627153315983, .137318972929847, .11189821299995, .0951212405381588, .761241990602591, .0767994186031903, .0482516061458583, .101439036467562, .811302368396859);
  let x = clamp((log2(max(B * (A * c0), vec3f(1e-10))) + 12.47393) / (4.026069 + 12.47393), vec3f(0.), vec3f(1.)); let x2 = x * x; let x4 = x2 * x2; var c = 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + .4298 * x2 + .1191 * x - .00232;
  c = pow(max(c, vec3f(0.)), vec3f(G.power)); let l = lum(c); c = l + (c - l) * G.sat;
  let O = mat3x3f(1.1271005818144368, -.1413297634984383, -.14132976349843826, -.11060664309660323, 1.157823702216272, -.11060664309660294, -.016493938717834573, -.016493938717834257, 1.2519364065950405); c = pow(max(O * c, vec3f(0.)), vec3f(2.2));
  return clamp(mat3x3f(1.6605, -.1246, -.0182, -.5876, 1.1329, -.1006, -.0728, -.0083, 1.1187) * c, vec3f(0.), vec3f(1.));
}
@fragment fn fs(i: V) -> @location(0) vec4f {
  var uv = i.uv; var c: vec3f; if (G.pad.x > .5) { uv += textureSampleLevel(aside, smp, uv, 0.).xy; c = sharp(uv); } else { c = max(textureLoad(a, vec2i(i.p.xy), 0).rgb, vec3f(0.)); } c *= exp2(G.ev); let self_ = wide(lum(c)); let far = textureSampleLevel(around, smp, uv, 0.); let gC = textureSampleLevel(glowC, smp, uv, 0.).rgb;
  c += (textureSampleLevel(glowA, smp, uv, 0.).rgb * .45 + textureSampleLevel(glowB, smp, uv, 0.).rgb * .32 + gC * .23) * G.bloom * 4.;
  c = c * (1. - G.bloom * .35) + (far.rgb + gC * G.bloom * 4.) * G.bloom * .35;
  let l = lum(c); let t = l / (l + .25); c *= mix(G.shadow, G.high, t);
  let o = max(sqrt(max(sq(1.1 * G.px) - .25, 0.)), .5) / vec2f(G.width, G.height); var near = 0.; for (var k = 0; k < 4; k++) { near += wide(lum(textureSampleLevel(a, smp, uv + o * vec2f(f32(k & 1) * 2. - 1., f32(k >> 1) * 2. - 1.), 0.).rgb) * exp2(G.ev)) * .25; }
  c *= exp(clamp((near - far.a) * G.clar, -.5, .5) + clamp((self_ - near) * G.fine, -.4, .4));
  let e = i.uv - .5; c = film(c) * (1. - G.vig * pow(dot(e, e) * 2., 1.3));
  c = select(1.055 * pow(max(c, vec3f(1e-9)), vec3f(1. / 2.4)) - .055, c * 12.92, c <= vec3f(.0031308));
  let n = fract(52.9829189 * fract(dot(i.p.xy, vec2f(.06711056, .00583715)))) - .5; return vec4f(c + n * G.dither / 255., 1.);
}
fn sq(x: f32) -> f32 { return x * x; }
`;

export const LOOK = { ev: 0.6, sat: 1.36, power: 1.52, bloom: 0.06, shadow: [0.92, 0.99, 1.1], high: [1.04, 1, 0.93], vig: 0.12, clar: 0.22, fine: 0.55 };

export class Finish {
  private device: GPUDevice; private uni: GPUBuffer; private smp: GPUSampler; private pipes: Record<string, GPURenderPipeline> = {}; private w = 0; private h = 0; private made: GPUTexture[] = [];
  private soft: GPUTexture[] = []; private bright: GPUTexture[] = []; private blurred: { mid: GPUTexture; out: GPUTexture; from: GPUTexture; which: number }[] = []; private groups = new WeakMap<GPUTexture, Map<string, GPUBindGroup>>();
  look = { ...LOOK }; private nowhere: GPUTexture;
  constructor(device: GPUDevice, format: GPUTextureFormat) {
    this.device = device; this.nowhere = device.createTexture({ size: [1, 1], format: 'rg16float', usage: GPUTextureUsage.TEXTURE_BINDING }); this.uni = device.createBuffer({ size: 128, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); this.smp = device.createSampler({ minFilter: 'linear', magFilter: 'linear' });
    const pipe = (code: string, formats: GPUTextureFormat[], constants?: Record<string, number>) => { const module = device.createShaderModule({ code }); return device.createRenderPipeline({ layout: 'auto', vertex: { module }, fragment: { module, constants, targets: formats.map((f) => ({ format: f })) } }); };
    this.pipes.first = pipe(FIRST, [HDR, HDR]); this.pipes.halve = pipe(HALVE, [HDR, HDR]); this.pipes.last = pipe(LAST, [format]); for (let k = 0; k < 4; k++) for (const a of [0, 1]) this.pipes[`blur${k}${a}`] = pipe(BLUR, [HDR], { ACROSS: a, WHICH: k });
  }
  private size(w: number, h: number) {
    if (w === this.w && h === this.h) return; this.w = w; this.h = h; for (const t of this.made) t.destroy(); this.made = []; this.soft = []; this.bright = []; this.groups = new WeakMap();
    const make = (x: number, y: number) => { const t = this.device.createTexture({ size: [x, y], format: HDR, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING }); this.made.push(t); return t; };
    let x = w >> 1, y = h >> 1; for (let k = 0; k < 5; k++) { x = Math.max(1, x >> 1); y = Math.max(1, y >> 1); this.soft.push(make(x, y)); this.bright.push(make(x, y)); }
    // each blur runs on the copy where it is one and a half to three points wide
    const s = w / 1100, sigma = [3 * s, 10 * s, 34 * s, 26 * s], level = sigma.map((q) => Math.min(6, Math.max(2, Math.floor(Math.log2(q / 1.45)))));
    this.blurred = level.map((l, k) => { const from = (k === 3 ? this.soft : this.bright)[l - 2]; return { from, which: k, mid: make(from.width, from.height), out: make(from.width, from.height) }; });
    this.blurs = sigma.map((q, k) => q / 2 ** level[k]);
  }
  private blurs: number[] = [];
  private group(name: string, a: GPUTexture, b?: GPUTexture) {
    let of = this.groups.get(a); if (!of) this.groups.set(a, of = new Map()); let g = of.get(name);
    if (!g) { g = this.device.createBindGroup({ layout: this.pipes[name].getBindGroupLayout(0), entries: [...(name === 'halve' ? [] : [{ binding: 0, resource: { buffer: this.uni } }]), { binding: 1, resource: this.smp }, { binding: 2, resource: a.createView() }, ...(b ? [{ binding: 3, resource: b.createView() }] : [])] }); of.set(name, g); } return g;
  }
  run(enc: GPUCommandEncoder, light: GPUTexture, out: GPUTextureView, stamp: Stamp = () => undefined, edge = 0, aside?: GPUTexture, fresh = true) {
    const { width: w, height: h } = light; this.size(w, h); const L = this.look;
    this.device.queue.writeBuffer(this.uni, 0, new Float32Array([L.ev, L.sat, L.power, L.bloom, ...L.shadow, L.vig, ...L.high, L.clar, L.fine + edge, w / 1100, w, h, ...this.blurs, 0, 0, 0, 0, 0, 1, aside ? 1 : 0, 0]));
    const pass = (label: string, name: string, to: GPUTexture[] | GPUTextureView, groups: GPUBindGroup[]) => { for (let n = again[name === 'last' ? 'last' : 'glow'] ?? 1; n > 0; n--) { const p = enc.beginRenderPass({ colorAttachments: (Array.isArray(to) ? to.map((t) => t.createView()) : [to]).map((view) => ({ view, loadOp: 'clear' as const, storeOp: 'store' as const })), timestampWrites: stamp(label) }); p.setPipeline(this.pipes[name]); groups.forEach((g, i) => p.setBindGroup(i, g)); p.draw(3); p.end(); } };
    if (fresh) {
    pass('finish', 'first', [this.soft[0], this.bright[0]], [this.group('first', light)]);
    for (let k = 1; k < 5; k++) pass('finish', 'halve', [this.soft[k], this.bright[k]], [this.group('halve', this.soft[k - 1], this.bright[k - 1])]);
    for (const b of this.blurred) { pass('finish', `blur${b.which}1`, [b.mid], [this.group(`blur${b.which}1`, b.from)]); pass('finish', `blur${b.which}0`, [b.out], [this.group(`blur${b.which}0`, b.mid)]); }
    }
    const own = this.device.createBindGroup({ layout: this.pipes.last.getBindGroupLayout(1), entries: [...this.blurred.map((b) => b.out), aside ?? this.nowhere].map((t, binding) => ({ binding, resource: t.createView() })) });
    pass('finish', 'last', out, [this.group('last', light), own]);
  }
}
