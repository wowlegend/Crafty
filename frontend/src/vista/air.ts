import { FRAME, SKY } from './base.wgsl.ts';
import type { Air as Stuff } from './engine.ts';
import type { Stamp } from './clock.ts';

/**
 * The light in the air. Three nested boxes of cells, fine near the scene and coarse far away, hold how much leaf, hair and rock stands in each
 * cell and what colour it is. Every sweep sends rays from every cell: each ray picks up what the cells on its way send back, and the sky's light if it
 * gets out. So leaves shade leaves, grass is dark at its feet, and light bounces as often as there are sweeps.
 * A cell keeps the light that arrives as four numbers a colour: all of it, and the way it leans.
 */
export const AIR = /* wgsl */ `
struct AirBox { n: vec4f, cell: vec4f, a: vec4f, b: vec4f, centre: vec4f };   // n ny levels _ | metres a cell | the curve that spaces the heights
`;
/** Where a place falls in the boxes: a texture coordinate, or a w below zero when it is outside all of them. */
export const AIR_AT = /* wgsl */ `
fn airGround(l: i32, xz: vec2f) -> vec4f { let u = (xz - A.centre.xy) / (A.cell[l] * A.n.x) + .5; let e = .5 / A.n.x; return textureSampleLevel(airFloor, airSmp, vec2f(clamp(u.x, e, 1. - e), (clamp(u.y, e, 1. - e) + f32(l)) / A.n.z), 0.); }
fn airUV(l: i32, xz: vec2f, h: f32) -> vec3f { let u = (xz - A.centre.xy) / (A.cell[l] * A.n.x) + .5; let e = .5 / A.n.x; let y = log(max(h, 0.) / A.a[l] + 1.) / A.b[l] / A.n.y; return vec3f(clamp(u.x, e, 1. - e), y, (clamp(u.y, e, 1. - e) + f32(l)) / A.n.z); }
fn airLevel(xz: vec2f, least: i32, margin: f32) -> i32 { let u = abs(xz - A.centre.xy); let in_ = vec3f(max(u.x, u.y)) < A.cell.xyz * A.n.x * (.5 - margin); return select(select(select(-1, 2, in_.z), 1, in_.y && least < 2), 0, in_.x && least < 1); }
`;
/** What a surface reads: the light that falls on it from everywhere but straight from the sun. */
export const AIR_READ = AIR_AT + /* wgsl */ `
struct Lit { flat_: vec3f, x: vec3f, y: vec3f, z: vec3f };   // mean light from all round, and its lean along each axis
fn airLit(P: vec3f, n: vec3f, out_: f32, jit: f32) -> Lit {
  let l = airLevel(P.xz, 0, .02 + .03 * jit); if (l < 0) { let k = 1.5 / PI; return Lit(F.sh[0].rgb / PI, F.sh[3].rgb * k, F.sh[1].rgb * k, F.sh[2].rgb * k); }
  let q = P + n * A.cell[l] * out_; let h = q.y - airGround(l, q.xz).a; let c = airUV(l, q.xz, h);
  let r = textureSampleLevel(airR, airSmp, c, 0.); let g = textureSampleLevel(airG, airSmp, c, 0.); let b = textureSampleLevel(airB, airSmp, c, 0.); return Lit(vec3f(r.x, g.x, b.x), vec3f(r.y, g.y, b.y), vec3f(r.z, g.z, b.z), vec3f(r.w, g.w, b.w));
}
/** Light on a surface facing n, over pi. The lean is bent so that it never goes dark behind (Hazel's curve). */
fn airOn(L: Lit, n: vec3f) -> vec3f {
  let r0 = max(L.flat_, vec3f(1e-6)); let len = max(sqrt(L.x * L.x + L.y * L.y + L.z * L.z) / 3., vec3f(1e-7)); let q = clamp(.5 + (L.x * n.x + L.y * n.y + L.z * n.z) / (6. * len), vec3f(0.), vec3f(1.));
  let s = min(len / r0, vec3f(1.)); let p = 1. + 2. * s; let a = (1. - s) / (1. + s); return r0 * (a + (1. - a) * (p + 1.) * pow(q, p));
}
/** Light that comes from about one way, for a soft shine. */
fn airFrom(L: Lit, d: vec3f) -> vec3f { return max(L.flat_ + (L.x * d.x + L.y * d.y + L.z * d.z) * .9, L.flat_ * .1); }
`;

const COMMON = FRAME + AIR + /* wgsl */ `
const PI = 3.14159265;
@group(1) @binding(0) var<uniform> A: AirBox;
@group(1) @binding(1) var airSmp: sampler;
@group(1) @binding(2) var airFloor: texture_2d<f32>;          // the ground's colour, and its height
@group(1) @binding(3) var stuff: texture_3d<f32>;             // colour, and how much a metre of it stops
struct Sweep { slab: u32, slabs: u32, turn: u32, blend: f32, sky: vec4f };
@group(1) @binding(4) var<uniform> W: Sweep;
${SKY}
` + AIR_AT;

/** What every cell sends back: its colour times all that falls on it. */
const GLOW = COMMON + /* wgsl */ `
@group(2) @binding(0) var airR: texture_3d<f32>;
@group(2) @binding(1) var airG: texture_3d<f32>;
@group(2) @binding(2) var airB: texture_3d<f32>;
@group(2) @binding(3) var glowOut: texture_storage_3d<rgba16float, write>;
@group(2) @binding(4) var sunIn: texture_3d<f32>;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) g: vec3u) {
  let s = textureLoad(stuff, g, 0); let all = vec3f(textureLoad(airR, g, 0).x, textureLoad(airG, g, 0).x, textureLoad(airB, g, 0).x); let sun = textureLoad(sunIn, g, 0).r;
  textureStore(glowOut, g, vec4f(s.rgb * (all + F.sunCol.rgb * sun / (4. * PI)), s.a));
}
`;
const MARCH = COMMON + /* wgsl */ `
@group(2) @binding(0) var glow: texture_3d<f32>;
@group(2) @binding(1) var rock: texture_3d<f32>;
fn metresOf(l: i32, y: u32) -> f32 { return A.a[l] * (exp(A.b[l] * (f32(y) + .5)) - 1.); }
fn cellAt(g: vec3u) -> vec4f { let n = u32(A.n.x); let l = i32(g.z / n); let xz = (vec2f(f32(g.x), f32(g.z % n)) + .5 - A.n.x * .5) * A.cell[l] + A.centre.xy; return vec4f(xz.x, airGround(l, xz).a + metresOf(l, g.y), xz.y, f32(l)); }
`;
/** How much of the sun gets to each cell. */
const SUN = MARCH + /* wgsl */ `
@group(2) @binding(2) var sunOut: texture_storage_3d<r32float, write>;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) g0: vec3u) {
  let g = g0 + vec3u(0u, 0u, W.slab); let c = cellAt(g); let d = F.sunDir.xyz; let own = i32(c.w); let mine = textureLoad(rock, g, 0).r; let size = A.cell[own]; var t = .02; var thick = 0.;
  for (var i = 0; i < 40; i++) {
    let dt = .03 + t * .16; let p = c.xyz + d * (t + dt * .5); let l = airLevel(p.xz, max(own, i32(t > 12.) + i32(t > 60.)), 0.); if (l < 0) { break; } let h = p.y - airGround(l, p.xz).a; if (h > A.a[l] * (exp(A.b[l] * A.n.y) - 1.)) { break; } if (h < -.02) { thick = 50.; break; }
    let uv = airUV(l, p.xz, h); thick += (textureSampleLevel(glow, airSmp, uv, 0.).a + max(textureSampleLevel(rock, airSmp, uv, 0.).r - mine * step(t, size * .6), 0.) * 9.) * dt; t += dt; if (thick > 9.) { break; }
  }
  textureStore(sunOut, g0, vec4f(exp(-thick), 0., 0., 0.));
}
`;
const RAYS = 16;
const GATHER = MARCH + /* wgsl */ `
@group(2) @binding(2) var oldR: texture_3d<f32>;
@group(2) @binding(3) var oldG: texture_3d<f32>;
@group(2) @binding(4) var oldB: texture_3d<f32>;
@group(3) @binding(0) var outR: texture_storage_3d<rgba16float, write>;
@group(3) @binding(1) var outG: texture_storage_3d<rgba16float, write>;
@group(3) @binding(2) var outB: texture_storage_3d<rgba16float, write>;
@group(3) @binding(3) var sunIn: texture_3d<f32>;
fn groundLight(l: i32, xz: vec2f) -> vec3f {
  let f = airGround(l, xz); let uv = airUV(l, xz, .01); let r = textureSampleLevel(oldR, airSmp, uv, 0.); let g = textureSampleLevel(oldG, airSmp, uv, 0.); let b = textureSampleLevel(oldB, airSmp, uv, 0.);
  let down = max(vec3f(r.x + r.z * .67, g.x + g.z * .67, b.x + b.z * .67), vec3f(0.)); let n = A.n.x; let i = vec3i(vec3f(uv.x * n, 0., uv.z * n * A.n.z)); return f.rgb * (down + F.sunCol.rgb * F.sunDir.y * textureLoad(sunIn, i, 0).r / PI);
}
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) g0: vec3u) {
  let g = g0 + vec3u(0u, 0u, W.slab); let c = cellAt(g); let own = i32(c.w); let size = A.cell[own]; let mine = textureLoad(rock, g, 0).r; var all = vec3f(0.); var X = vec3f(0.); var Y = vec3f(0.); var Z = vec3f(0.);
  for (var k = 0; k < ${RAYS}; k++) {
    // a new set of ways each sweep, the same for every cell, so that what is left of the error is smooth
    let i = f32(k) + fract(f32(W.turn) * .754877666); let y = 1. - 2. * (i + .0) / ${RAYS}.; let r = sqrt(max(1. - y * y, 0.)); let a = i * 2.39996323 + f32(W.turn) * 1.32471795; let d = vec3f(cos(a) * r, y, sin(a) * r);
    var t = .02 + .05 * fract(f32(W.turn) * .569840291); var through = 1.; var light = vec3f(0.); var out_ = false;
    for (var s = 0; s < 26; s++) {
      let dt = .05 + t * .32; let p = c.xyz + d * (t + dt * .5); let l = airLevel(p.xz, max(own, i32(t > 3.) + i32(t > 14.)), 0.); if (l < 0) { out_ = true; break; } let h = p.y - airGround(l, p.xz).a; if (h > A.a[l] * (exp(A.b[l] * A.n.y) - 1.)) { out_ = true; break; }
      if (h < 0.) { light += through * groundLight(l, p.xz); through = 0.; break; }
      let uv = airUV(l, p.xz, h); let q = textureSampleLevel(glow, airSmp, uv, 0.); let hard = max(textureSampleLevel(rock, airSmp, uv, 0.).r - mine * step(t, size * .6), 0.) * 9.; let stop = exp(-(q.a + hard) * dt); light += through * (1. - stop) * q.rgb; through *= stop; t += dt; if (through < .01) { through = 0.; break; }
    }
    if (through > 0.) { light += through * F.fill.x * skyAt(normalize(vec3f(d.x, max(d.y, .02), d.z)), 7.); }
    all += light; X += light * d.x; Y += light * d.y; Z += light * d.z;
  }
  let w = 1. / ${RAYS}.; all *= w; X *= w * 3.; Y *= w * 3.; Z *= w * 3.;
  textureStore(outR, g0, mix(textureLoad(oldR, g, 0), vec4f(all.r, X.r, Y.r, Z.r), W.blend)); textureStore(outG, g0, mix(textureLoad(oldG, g, 0), vec4f(all.g, X.g, Y.g, Z.g), W.blend)); textureStore(outB, g0, mix(textureLoad(oldB, g, 0), vec4f(all.b, X.b, Y.b, Z.b), W.blend));
}
`;

export class Air {
  private device: GPUDevice; private n: number; private ny: number; private deep: number; private tex: Record<string, GPUTexture> = {}; private pipes: Record<string, GPUComputePipeline> = {}; private groups: Record<string, GPUBindGroup> = {}; private sweep: GPUBuffer; private frame: GPUBindGroup;
  box: GPUBuffer; smp: GPUSampler; private slab = 0; private turn = 0; private slot = 0; private slabs: number;
  /** Sweeps since the light last changed. */
  done = 0;
  constructor(device: GPUDevice, stuff: Stuff, frame: GPUBuffer, sky: GPUTexture, skySampler: GPUSampler, slabs = 12) {
    const { n, ny, levels: L } = stuff, U = GPUTextureUsage, size = [n, ny, n * L]; this.device = device; this.n = n; this.ny = ny; this.deep = n * L; this.slabs = slabs;
    const make = (name: string, format: GPUTextureFormat, usage: number, s = size, dimension: GPUTextureDimension = '3d') => (this.tex[name] = device.createTexture({ label: name, size: s, format, dimension, usage: usage | U.TEXTURE_BINDING }));
    const put = (name: string, data: ArrayBufferView, row: number, s = size) => device.queue.writeTexture({ texture: this.tex[name] }, data as Uint8Array<ArrayBuffer>, { bytesPerRow: row, rowsPerImage: s[1] }, s);
    make('stuff', 'rgba16float', U.COPY_DST); put('stuff', stuff.stuff, n * 8); make('rock', 'r8unorm', U.COPY_DST); put('rock', stuff.solid, n); const fs = [n, n * L]; make('floor', 'rgba16float', U.COPY_DST, fs, '2d'); put('floor', stuff.floor, n * 8, fs);
    make('glow', 'rgba16float', U.STORAGE_BINDING); make('sun', 'r32float', U.COPY_DST); const part = [n, ny, this.deep / slabs]; make('sunPart', 'r32float', U.STORAGE_BINDING | U.COPY_SRC, part); for (const c of 'RGB') { make(c, 'rgba16float', U.COPY_DST | U.COPY_SRC); make(`${c}part`, 'rgba16float', U.STORAGE_BINDING | U.COPY_SRC, part); }
    const b = stuff.top.map((t, l) => Math.log(t / stuff.a[l] + 1) / ny); this.box = device.createBuffer({ size: 80, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); device.queue.writeBuffer(this.box, 0, new Float32Array([n, ny, L, 0, ...stuff.cell, 0, ...stuff.a, 0, ...b, 0, ...stuff.centre, 0, 0]));
    this.sweep = device.createBuffer({ size: 256 * 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); this.smp = device.createSampler({ minFilter: 'linear', magFilter: 'linear' });
    // one layout for every step, by hand: a step does not use every part of it
    const C = GPUShaderStage.COMPUTE, t3: GPUTextureBindingLayout = { viewDimension: '3d' }, raw: GPUTextureBindingLayout = { viewDimension: '3d', sampleType: 'unfilterable-float' }, st = (format: GPUTextureFormat): GPUStorageTextureBindingLayout => ({ format, viewDimension: '3d' }), layout = (e: Omit<GPUBindGroupLayoutEntry, 'binding' | 'visibility'>[]) => device.createBindGroupLayout({ entries: e.map((q, binding) => ({ binding, visibility: C, ...q })) }), v = (name: string) => this.tex[name].createView();
    const l0 = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: C, buffer: {} }, { binding: 1, visibility: C, sampler: {} }, { binding: 3, visibility: C, texture: {} }] }); this.frame = device.createBindGroup({ layout: l0, entries: [{ binding: 0, resource: { buffer: frame } }, { binding: 1, resource: skySampler }, { binding: 3, resource: sky.createView() }] });
    const l1 = layout([{ buffer: {} }, { sampler: {} }, { texture: {} }, { texture: t3 }, { buffer: { hasDynamicOffset: true, minBindingSize: 32 } }]); const bind = (l: GPUBindGroupLayout, r: GPUBindingResource[]) => device.createBindGroup({ layout: l, entries: r.map((resource, binding) => ({ binding, resource })) }); this.groups.common = bind(l1, [{ buffer: this.box }, this.smp, v('floor'), v('stuff'), { buffer: this.sweep, size: 32 }]);
    const lg = layout([{ texture: t3 }, { texture: t3 }, { texture: t3 }, { storageTexture: st('rgba16float') }, { texture: raw }]), ls = layout([{ texture: t3 }, { texture: t3 }, { storageTexture: st('r32float') }]), la = layout([{ texture: t3 }, { texture: t3 }, { texture: t3 }, { texture: t3 }, { texture: t3 }]), lb = layout([{ storageTexture: st('rgba16float') }, { storageTexture: st('rgba16float') }, { storageTexture: st('rgba16float') }, { texture: raw }]);
    this.groups.glow = bind(lg, [v('R'), v('G'), v('B'), v('glow'), v('sun')]); this.groups.sun = bind(ls, [v('stuff'), v('rock'), v('sunPart')]); this.groups.gather = bind(la, [v('glow'), v('rock'), v('R'), v('G'), v('B')]); this.groups.out = bind(lb, [v('Rpart'), v('Gpart'), v('Bpart'), v('sun')]);
    const pipe = (code: string, ...l: GPUBindGroupLayout[]) => device.createComputePipeline({ layout: device.createPipelineLayout({ bindGroupLayouts: [l0, l1, ...l] }), compute: { module: device.createShaderModule({ code }) } }); this.pipes.glow = pipe(GLOW, lg); this.pipes.sun = pipe(SUN, ls); this.pipes.gather = pipe(GATHER, la, lb);
  }
  /** What a surface's shader binds: the box, the sampler, the floor and the three colours. */
  get views(): GPUBindingResource[] { return [{ buffer: this.box }, this.smp, this.tex.floor.createView(), this.tex.R.createView(), this.tex.G.createView(), this.tex.B.createView()]; }
  /** The light as it stands, to begin with another time, and back. */
  async take(): Promise<Uint8Array> {
    const row = this.n * 8, size = row * this.ny * this.deep, pad = Math.ceil(row / 256) * 256, out = new Uint8Array(size * 3);
    for (const [k, c] of ['R', 'G', 'B'].entries()) {
      const b = this.device.createBuffer({ size: pad * this.ny * this.deep, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), e = this.device.createCommandEncoder(); e.copyTextureToBuffer({ texture: this.tex[c] }, { buffer: b, bytesPerRow: pad, rowsPerImage: this.ny }, [this.n, this.ny, this.deep]); this.device.queue.submit([e.finish()]); await b.mapAsync(GPUMapMode.READ);
      const all = new Uint8Array(b.getMappedRange()); for (let y = 0; y < this.ny * this.deep; y++) out.set(all.subarray(y * pad, y * pad + row), k * size + y * row); b.destroy();
    }
    return out;
  }
  put(light: Uint8Array) { const row = this.n * 8, size = row * this.ny * this.deep; for (const [k, c] of ['R', 'G', 'B'].entries()) this.device.queue.writeTexture({ texture: this.tex[c] }, light.slice(k * size, (k + 1) * size), { bytesPerRow: row, rowsPerImage: this.ny }, [this.n, this.ny, this.deep]); }
  /** The sun has moved: what is known fades out over the next sweeps. */
  changed() { this.done = Math.min(this.done, 3); }
  /** One slab of the boxes. A sweep is all of them. No more than 32 before a submit. */
  step(enc: GPUCommandEncoder, stamp: Stamp = () => undefined) {
    const deep = this.deep / this.slabs, z = this.slab * deep, at = this.slot * 256, w = new ArrayBuffer(16); this.slot = (this.slot + 1) % 32; new Uint32Array(w).set([z, this.slabs, this.turn]); new Float32Array(w)[3] = this.done < 3 ? 1 : 1 / (this.done - 1); this.device.queue.writeBuffer(this.sweep, at, w);
    const pass = enc.beginComputePass({ timestampWrites: stamp('air') }); pass.setBindGroup(0, this.frame); pass.setBindGroup(1, this.groups.common, [at]); const go = (name: string, d: number, ...g: GPUBindGroup[]) => { pass.setPipeline(this.pipes[name]); g.forEach((q, i) => pass.setBindGroup(i + 2, q)); pass.dispatchWorkgroups(this.n / 4, this.ny / 4, d / 4); };
    if (this.slab === 0) go('glow', this.deep, this.groups.glow); go('sun', deep, this.groups.sun); go('gather', deep, this.groups.gather, this.groups.out); pass.end();
    for (const [from, to] of [['sunPart', 'sun'], ['Rpart', 'R'], ['Gpart', 'G'], ['Bpart', 'B']]) enc.copyTextureToTexture({ texture: this.tex[from] }, { texture: this.tex[to], origin: [0, 0, z] }, [this.n, this.ny, deep]);
    this.slab = (this.slab + 1) % this.slabs; if (this.slab === 0) { this.turn++; this.done++; }
  }
}
