import { bladeShader, cardShader, strandShader } from './plants.wgsl.ts';
import { MESH_KINDS, meshShader, skyShader } from './meshes.wgsl.ts';

/** The vista: a meadow drawn by its own small WebGPU renderer, leaf by leaf and hair by hair. */
type V3 = [number, number, number];
type ArrayInfo = { off: number; len: number; type: string; shape: number[]; k?: number; lo?: V3; ext?: number };
type AssetInfo = { lo: V3; ext: number; clusters: number[]; wood: string | null };
export type Plants = {
  arrays: Record<string, ArrayInfo>; shapes: { v: number[][]; tone: number[]; tri: V3[] }[]; assets: Record<string, AssetInfo>; assetNames: string[];
  objects: { mesh: string; m: number[] }[]; sun: { dir: V3; energy: number; colour: V3; angle: number }; env: Record<string, number | number[]>;
};
export type Part = { mesh: string; kind: (typeof MESH_KINDS)[number]; nv: number; ni: number; pos: V3; nor: V3; col: V3; aux: V3; idx: V3; lo: V3; hi: V3 };
type Tex = { fmt: GPUTextureFormat; w: number; h: number; layers: number; mips: [number, number][] };
export type Pack = { plants: Plants; plantsBin: ArrayBuffer; parts: Part[]; partsBin: ArrayBuffer; tex: { tex: Record<string, Tex>; sh: V3[] }; texBin: ArrayBuffer };
export type View = { eye: V3; at: V3; fov: number; jitter?: [number, number]; lens?: [number, number]; focus?: number };

export const HDR: GPUTextureFormat = 'rgba16float';
const DEPTH: GPUTextureFormat = 'depth32float';
const SHADOW = 2048;
const CASCADES = 4;

// ---- small matrix kit: column-major, z from 1 near to 0 far
type M4 = Float32Array;
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mul = (a: M4, b: M4): M4 => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; };
const viewMatrix = (eye: V3, z: V3, up: V3 = [0, 1, 0]): M4 => { const x = norm(cross(up, z)), y = cross(z, x); return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]); };
const perspective = (fov: number, aspect: number, near: number): M4 => { const f = 1 / Math.tan(fov / 2); return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, 0, -1, 0, 0, near, 0]); };
export function invert(m: M4): M4 {
  const a = Array.from(m), o = new Float32Array(16), t = a.map((_, i) => (i % 5 === 0 ? 1 : 0));
  for (let c = 0; c < 4; c++) {
    let p = c; for (let r = c + 1; r < 4; r++) if (Math.abs(a[c * 4 + r]) > Math.abs(a[c * 4 + p])) p = r;
    for (let k = 0; k < 4; k++) { [a[k * 4 + c], a[k * 4 + p]] = [a[k * 4 + p], a[k * 4 + c]]; [t[k * 4 + c], t[k * 4 + p]] = [t[k * 4 + p], t[k * 4 + c]]; }
    const d = a[c * 4 + c]; for (let k = 0; k < 4; k++) { a[k * 4 + c] /= d; t[k * 4 + c] /= d; }
    for (let r = 0; r < 4; r++) if (r !== c) { const f = a[c * 4 + r]; for (let k = 0; k < 4; k++) { a[k * 4 + r] -= f * a[k * 4 + c]; t[k * 4 + r] -= f * t[k * 4 + c]; } }
  }
  o.set(t); return o;
}

/** What one camera (the eye, or a slice of the sun) sees of the plants, in draws of the same number of points. */
type Look = { planes: number[][]; eye: V3; pxPerMetre: number; ortho: boolean; minPx: number; far: number };
type Draw = { pipe: number; first: number; n: number };
const HALVES = [1, 0.5, 0.25, 0.125];

export class Vista {
  device: GPUDevice; pack: Pack; frame: GPUBuffer; frameData = new Float32Array(256); time = 0; frameNo = 0;
  private bufs: Record<string, GPUBuffer> = {};
  private texs: Record<string, GPUTexture> = {};
  private shadow: GPUTexture; private depthViews: GPUBuffer; private groups: Record<string, GPUBindGroup> = {};
  private litLayout: GPUBindGroupLayout; private depthLayout0: GPUBindGroupLayout; private plantLayout: GPUBindGroupLayout; private thingLayout: GPUBindGroupLayout; private strandLayout: GPUBindGroupLayout; private viewLayout: GPUBindGroupLayout;
  private topo: { points: number; tris: number; index: GPUBuffer; blade: boolean; pipes: Record<string, GPURenderPipeline>; elements: number }[] = [];
  private shapeTopo: number[] = []; private bladeTopo: number[] = [];
  private meshPipes: Record<string, GPURenderPipeline> = {}; private skyPipe!: GPURenderPipeline; private strandPipes: { name: string; k: number; n: number; pipe: GPURenderPipeline; depth: GPURenderPipeline; index: GPUBuffer; group: GPUBindGroup; uni: GPUBuffer; data: Float32Array; budget: number }[] = [];
  private seen: Uint32Array<ArrayBuffer>; private seenF: Float32Array; private seenUsed = 0;
  private inst: Float32Array; private info: Float32Array; private clusters: Float32Array; private assetClusters: Int32Array[][]; private assetRadius: Float32Array;
  private things: { part: Part; first: number; n: number; centre: V3; radius: number; metres: number[] }[] = [];
  samples: number; stats: Record<string, number> = {};
  prevViewProj: M4 = new Float32Array(16);
  /** Plain settings a page may change. */
  set = { minPx: 1.6, shadowPx: 2.2, hair: 1, shadowHair: 0.35, ambient: 1 };

  constructor(device: GPUDevice, pack: Pack, samples = 1) {
    this.device = device; this.pack = pack; this.samples = samples; const { plants } = pack;
    const S = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST;
    const arr = (n: string) => { const a = plants.arrays[n]; return new Uint8Array(pack.plantsBin, a.off, a.len); };
    const upload = (n: string, data: ArrayBufferView, usage = S) => { const b = device.createBuffer({ label: n, size: Math.ceil(data.byteLength / 4) * 4, usage }); device.queue.writeBuffer(b, 0, data.buffer as ArrayBuffer, data.byteOffset, data.byteLength); this.bufs[n] = b; return b; };
    for (const n of ['cards', 'blades', 'clusters']) upload(n, arr(n));
    this.clusters = new Float32Array(arr('clusters').slice().buffer);
    // clusters are ten numbers in the file and twelve on the card
    const nc = this.clusters.length / 11, cl = new Float32Array(nc * 12); for (let i = 0; i < nc; i++) { const s = this.clusters.subarray(i * 11, i * 11 + 11); cl.set(s.subarray(0, 3), i * 12); cl.set(s.subarray(3, 7), i * 12 + 3); cl[i * 12 + 7] = s[7]; cl.set(s.subarray(8, 11), i * 12 + 8); }
    upload('clusters', cl);
    const m = new Float32Array(arr('instances').slice().buffer), f = new Float32Array(arr('instinfo').slice().buffer), ni = f.length / 4; this.inst = new Float32Array(ni * 16); this.info = f;
    for (let i = 0; i < ni; i++) { this.inst.set(m.subarray(i * 12, i * 12 + 12), i * 16); this.inst.set(f.subarray(i * 4, i * 4 + 4), i * 16 + 12); }
    upload('instances', this.inst);
    const as = new Float32Array(plants.assetNames.length * 4); plants.assetNames.forEach((n, i) => as.set([...plants.assets[n].lo, plants.assets[n].ext], i * 4)); upload('assets', as);
    const sh = new Float32Array(plants.shapes.length * 20 * 4); plants.shapes.forEach((s, i) => { for (let v = 0; v < 20; v++) { const j = Math.min(v, s.v.length - 1); sh.set([s.v[j][0], s.v[j][1], s.tone[j], 0], (i * 20 + v) * 4); } }); upload('shapes', sh);
    this.assetClusters = plants.assetNames.map((n) => { const lv: number[][] = [[], [], []]; for (const c of plants.assets[n].clusters) lv[this.clusters[c * 11 + 10]].push(c); return lv.map((l) => Int32Array.from(l)); });
    this.assetRadius = Float32Array.from(plants.assetNames, (n) => { let r = 0; for (const c of plants.assets[n].clusters) { const o = c * 11; r = Math.max(r, Math.hypot(this.clusters[o + 3], this.clusters[o + 4], this.clusters[o + 5]) + this.clusters[o + 6]); } return r; });
    this.seen = new Uint32Array(400000 * 2); this.seenF = new Float32Array(this.seen.buffer); this.bufs.seen = device.createBuffer({ size: this.seen.byteLength, usage: S });

    this.frame = device.createBuffer({ size: 1024, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.depthViews = device.createBuffer({ size: 256 * CASCADES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.shadow = device.createTexture({ size: [SHADOW, SHADOW, CASCADES], format: DEPTH, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
    for (const [n, t] of Object.entries(pack.tex.tex)) {
      const tex = device.createTexture({ label: n, size: [t.w, t.h, t.layers], format: t.fmt, mipLevelCount: t.mips.length, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST }), px = t.fmt === 'rgba16float' ? 8 : 4;
      t.mips.forEach(([off, len], i) => { const w = Math.max(1, t.w >> i), h = Math.max(1, t.h >> i); device.queue.writeTexture({ texture: tex, mipLevel: i }, new Uint8Array(pack.texBin, off, len), { bytesPerRow: w * px, rowsPerImage: h }, [w, h, t.layers]); }); this.texs[n] = tex;
    }
    const VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, FR = GPUShaderStage.FRAGMENT, tex2d: GPUTextureBindingLayout = { sampleType: 'float' };
    this.litLayout = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: VF, buffer: {} }, { binding: 1, visibility: FR, sampler: {} }, { binding: 2, visibility: FR, sampler: {} }, { binding: 3, visibility: FR, texture: tex2d }, { binding: 4, visibility: FR, texture: { sampleType: 'depth', viewDimension: '2d-array' } }, { binding: 5, visibility: FR, sampler: { type: 'comparison' } }, { binding: 6, visibility: FR, texture: { viewDimension: '2d-array' } }, { binding: 7, visibility: FR, texture: tex2d }, { binding: 8, visibility: FR, texture: tex2d }, { binding: 9, visibility: FR, texture: tex2d }] });
    this.depthLayout0 = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: VF, buffer: {} }] });
    const ro = (binding: number, visibility: number = GPUShaderStage.VERTEX): GPUBindGroupLayoutEntry => ({ binding, visibility, buffer: { type: 'read-only-storage' } });
    this.plantLayout = device.createBindGroupLayout({ entries: [0, 1, 2, 3, 4, 5].map((b) => ro(b)) }); this.thingLayout = device.createBindGroupLayout({ entries: [ro(0)] });
    this.strandLayout = device.createBindGroupLayout({ entries: [ro(0), { binding: 1, visibility: VF, buffer: {} }] }); this.viewLayout = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { hasDynamicOffset: true, minBindingSize: 64 } }] });
    const wrap = device.createSampler({ addressModeU: 'repeat', addressModeV: 'repeat', magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', maxAnisotropy: 8 }), clamp = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', maxAnisotropy: 8 }), cmp = device.createSampler({ compare: 'less', magFilter: 'linear', minFilter: 'linear' });
    this.groups.lit = device.createBindGroup({ layout: this.litLayout, entries: [{ binding: 0, resource: { buffer: this.frame } }, { binding: 1, resource: wrap }, { binding: 2, resource: clamp }, { binding: 3, resource: this.texs.sky.createView() }, { binding: 4, resource: this.shadow.createView({ dimension: '2d-array' }) }, { binding: 5, resource: cmp }, { binding: 6, resource: this.texs.surf.createView({ dimension: '2d-array' }) }, { binding: 7, resource: this.texs.soil_near.createView() }, { binding: 8, resource: this.texs.soil_normal.createView() }, { binding: 9, resource: this.texs.soil_far.createView() }] });
    this.groups.frame = device.createBindGroup({ layout: this.depthLayout0, entries: [{ binding: 0, resource: { buffer: this.frame } }] });
    this.groups.view = device.createBindGroup({ layout: this.viewLayout, entries: [{ binding: 0, resource: { buffer: this.depthViews, size: 64 } }] });
    const g = (list: string, extra?: string) => device.createBindGroup({ layout: this.plantLayout, entries: ['seen', 'instances', 'clusters', 'assets', list, extra ?? 'shapes'].map((n, binding) => ({ binding, resource: { buffer: this.bufs[n] } })) });
    this.groups.cards = g('cards'); this.groups.blades = g('blades');
    this.buildPlants(); this.buildMeshes(); this.buildStrands();
  }

  private pipe(module: GPUShaderModule, layout: GPUBindGroupLayout[], vs: string, fs: string | null, over: Partial<GPURenderPipelineDescriptor> = {}, constants?: Record<string, number>, buffers?: GPUVertexBufferLayout[]): GPURenderPipeline {
    const lit = fs !== null;
    return this.device.createRenderPipeline({
      layout: this.device.createPipelineLayout({ bindGroupLayouts: layout }), vertex: { module, entryPoint: vs, buffers, constants }, fragment: lit ? { module, entryPoint: fs, constants, targets: [{ format: HDR }] } : undefined,
      primitive: { topology: 'triangle-list', cullMode: 'none' }, depthStencil: lit ? { format: DEPTH, depthCompare: 'greater', depthWriteEnabled: true } : { format: DEPTH, depthCompare: 'less', depthWriteEnabled: true, depthBias: 1, depthBiasSlopeScale: 1.5 }, multisample: { count: lit ? this.samples : 1 }, ...over,
    });
  }

  private buildPlants() {
    const { device, pack: { plants } } = this;
    const add = (points: number, tri: number[][], elements: number, blade: boolean, code: string) => {
      const ix = new Uint32Array(elements * tri.length * 3); let o = 0; for (let e = 0; e < elements; e++) for (const t of tri) for (const v of t) ix[o++] = e * points + v;
      const index = device.createBuffer({ size: ix.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST }); device.queue.writeBuffer(index, 0, ix); const module = device.createShaderModule({ code });
      this.topo.push({ points, tris: tri.length, index, blade, elements, pipes: { lit: this.pipe(module, [this.litLayout, this.plantLayout], 'vs', 'fs'), depth: this.pipe(module, [this.depthLayout0, this.plantLayout, this.viewLayout], 'depth', null) } }); return this.topo.length - 1;
    };
    const known = new Map<string, number>();
    this.shapeTopo = plants.shapes.map((s) => { const key = JSON.stringify([s.v.length, s.tri]); if (!known.has(key)) known.set(key, add(s.v.length, s.tri, 128, false, cardShader(s.v.length))); return known.get(key)!; });
    this.bladeTopo = [5, 3, 2].map((rows) => { const t: number[][] = [], tip = rows * 3; for (let r = 0; r < rows - 1; r++) { const a = r * 3; t.push([a, a + 1, a + 4], [a, a + 4, a + 3], [a + 1, a + 2, a + 5], [a + 1, a + 5, a + 4]); } const a = (rows - 1) * 3; t.push([a, a + 1, tip], [a + 1, a + 2, tip]); return add(tip + 1, t, 800, true, bladeShader(rows)); });
  }

  private buildMeshes() {
    const { device, pack } = this, V = GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST, module = device.createShaderModule({ code: meshShader }), buffers: GPUVertexBufferLayout[] = [{ arrayStride: 12, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] }, { arrayStride: 4, attributes: [{ shaderLocation: 1, offset: 0, format: 'snorm16x2' }] }, { arrayStride: 4, attributes: [{ shaderLocation: 2, offset: 0, format: 'unorm8x4' }] }, { arrayStride: 4, attributes: [{ shaderLocation: 3, offset: 0, format: 'unorm8x4' }] }];
    const places = new Map<string, number[][]>(); for (const o of pack.plants.objects) { if (!places.has(o.mesh)) places.set(o.mesh, []); places.get(o.mesh)!.push(o.m); }
    const info = this.info, all: number[] = [];
    for (const part of pack.parts) {
      const at = part.mesh.startsWith('wood_') ? places.get(part.mesh.slice(5)) : places.get(part.mesh); if (!at) continue;
      const c: V3 = [(part.lo[0] + part.hi[0]) / 2, (part.lo[1] + part.hi[1]) / 2, (part.lo[2] + part.hi[2]) / 2];
      this.things.push({ part, first: all.length / 16, n: at.length, centre: c, radius: Math.hypot(...sub(part.hi, c)), metres: at.flat() }); for (const m of at) all.push(...m, 0, 0, 0, 0);
      const up = (n: 'pos' | 'nor' | 'col' | 'aux') => { const [off, len] = part[n]; const b = device.createBuffer({ size: Math.ceil(len / 4) * 4, usage: V }); device.queue.writeBuffer(b, 0, new Uint8Array(pack.partsBin, off, len)); this.bufs[`${part.mesh}:${part.kind}:${n}`] = b; };
      up('pos'); up('nor'); up('col'); up('aux'); const [off, len] = part.idx; const b = device.createBuffer({ size: len, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST }); device.queue.writeBuffer(b, 0, new Uint8Array(pack.partsBin, off, len)); this.bufs[`${part.mesh}:${part.kind}:idx`] = b;
    }
    void info; const d = new Float32Array(all); this.bufs.things = device.createBuffer({ size: d.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }); device.queue.writeBuffer(this.bufs.things, 0, d);
    this.groups.things = device.createBindGroup({ layout: this.thingLayout, entries: [{ binding: 0, resource: { buffer: this.bufs.things } }] });
    MESH_KINDS.forEach((k, i) => { this.meshPipes[k] = this.pipe(module, [this.litLayout, this.thingLayout], 'vs', 'fs', {}, { KIND: i }, buffers); });
    this.meshPipes.depth = this.pipe(module, [this.depthLayout0, this.thingLayout, this.viewLayout], 'depth', null, {}, undefined, [buffers[0]]);
    this.skyPipe = this.pipe(device.createShaderModule({ code: skyShader }), [this.litLayout], 'vs', 'fs', { depthStencil: { format: DEPTH, depthCompare: 'equal', depthWriteEnabled: false } });
  }

  private buildStrands() {
    const { device, pack: { plants } } = this, find = (mesh: string) => plants.objects.find((o) => o.mesh === mesh)!.m;
    for (const [name, kind, mesh] of [['fur', 0, 'fur body'], ['moss', 1, 'giant_moss'], ['hang', 1, 'giant_hanging']] as const) {
      const a = plants.arrays[`strand_${name}`], k = a.k!, n = a.shape[0]; const buf = device.createBuffer({ size: a.len, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }); device.queue.writeBuffer(buf, 0, new Uint8Array(this.pack.plantsBin, a.off, a.len));
      const tri = (k - 1) * 6, ix = new Uint32Array(n * tri); let o = 0; for (let s = 0; s < n; s++) for (let j = 0; j < k - 1; j++) { const v = s * k * 2 + j * 2; ix[o++] = v; ix[o++] = v + 1; ix[o++] = v + 3; ix[o++] = v; ix[o++] = v + 3; ix[o++] = v + 2; }
      const index = device.createBuffer({ size: ix.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST }); device.queue.writeBuffer(index, 0, ix); const data = new Float32Array(20); data.set(find(mesh)); data.set([...a.lo!, a.ext!, 1, kind, 1, 0], 12);
      const uni = device.createBuffer({ size: 80, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); const module = device.createShaderModule({ code: strandShader(k) });
      this.strandPipes.push({ name, k, n, index, uni, data, budget: 1, group: device.createBindGroup({ layout: this.strandLayout, entries: [{ binding: 0, resource: { buffer: buf } }, { binding: 1, resource: { buffer: uni } }] }), pipe: this.pipe(module, [this.litLayout, this.strandLayout], 'vs', 'fs'), depth: this.pipe(module, [this.depthLayout0, this.strandLayout, this.viewLayout], 'depth', null) });
    }
  }

  /** Which clusters of leaves this look sees, how many leaves each needs, filed by the length of the draw. */
  private gather(look: Look): Draw[] {
    const { inst, info, clusters: C, assetClusters, assetRadius, topo } = this, bins: number[][] = Array.from({ length: topo.length * HALVES.length }, () => []), n = info.length / 4, P = look.planes; let tris = 0;
    for (let i = 0; i < n; i++) {
      const o = i * 16, a = info[i * 4], x = inst[o + 3], y = inst[o + 7], z = inst[o + 11], sc = Math.hypot(inst[o], inst[o + 4], inst[o + 8]), R = assetRadius[a] * sc * 1.1; let out = false;
      for (const p of P) if (p[0] * x + p[1] * y + p[2] * z + p[3] < -R) { out = true; break; }
      if (out) continue;
      const d0 = look.ortho ? 1 : Math.max(Math.hypot(x - look.eye[0], y - look.eye[1], z - look.eye[2]) - R, 0.3); if (d0 > look.far) continue;
      const lv = assetClusters[a]; let level = 0;
      for (let l = 2; l > 0; l--) if (lv[l].length) { const s = C[lv[0][0] * 11 + 7] * sc * (look.pxPerMetre / d0) / look.minPx; if (s * s < 8 ** -l) { level = l; break; } }
      for (const c of lv[level]) {
        const q = c * 11, kindIsBlade = C[q] === 1, cx = C[q + 3], cy = C[q + 4], cz = C[q + 5], r = C[q + 6] * sc * 1.05; const wx = inst[o] * cx + inst[o + 1] * cy + inst[o + 2] * cz + x, wy = inst[o + 4] * cx + inst[o + 5] * cy + inst[o + 6] * cz + y, wz = inst[o + 8] * cx + inst[o + 9] * cy + inst[o + 10] * cz + z; out = false;
        for (const p of P) if (p[0] * wx + p[1] * wy + p[2] * wz + p[3] < -r) { out = true; break; }
        if (out) continue;
        const d = look.ortho ? 1 : Math.max(Math.hypot(wx - look.eye[0], wy - look.eye[1], wz - look.eye[2]) - r * 0.5, 0.25), px = C[q + 7] * sc * look.pxPerMetre / d, count = C[q + 2]; let keep: number, t: number;
        if (kindIsBlade) { const w = 0.0045 * sc * look.pxPerMetre / d; keep = Math.min(1, w / (0.45 * look.minPx)); t = this.bladeTopo[px > 60 ? 0 : px > 14 ? 1 : 2]; } else { const s = px / (2 * look.minPx); keep = Math.min(1, s * s); t = this.shapeTopo[C[q + 9]]; }
        const m = Math.max(Math.min(count, 4), count * keep), E = topo[t].elements; let h = 0; while (h < HALVES.length - 1 && m <= E * HALVES[h + 1]) h++;
        this.f32[0] = m; bins[t * HALVES.length + h].push(i | (c << 16), this.u32[0]); tris += E * HALVES[h] * topo[t].tris;
      }
    }
    const draws: Draw[] = []; bins.forEach((b, pipe) => { if (!b.length) return; const first = this.seenUsed; this.seen.set(b, first * 2); this.seenUsed += b.length / 2; draws.push({ pipe, first, n: b.length / 2 }); }); this.stats.plantTris = tris; return draws;
  }
  private u32 = new Uint32Array(1); private f32 = new Float32Array(this.u32.buffer);

  private drawPlants(pass: GPURenderPassEncoder, draws: Draw[], which: 'lit' | 'depth') {
    for (const d of draws) { const t = this.topo[Math.floor(d.pipe / HALVES.length)], part = HALVES[d.pipe % HALVES.length]; pass.setPipeline(t.pipes[which]); pass.setBindGroup(1, t.blade ? this.groups.blades : this.groups.cards); pass.setIndexBuffer(t.index, 'uint32'); pass.drawIndexed(Math.round(t.elements * part) * t.tris * 3, d.n, 0, 0, d.first); }
  }
  private drawThings(pass: GPURenderPassEncoder, look: Look, which: 'lit' | 'depth') {
    pass.setBindGroup(1, this.groups.things); let tris = 0;
    for (const t of this.things) {
      if (which === 'depth' && (t.part.kind === 'range' || t.part.kind === 'soil')) continue; const key = `${t.part.mesh}:${t.part.kind}`; let bound = false;
      for (let i = 0; i < t.n; i++) {
        const m = t.metres, o = i * 12, [cx, cy, cz] = t.centre, x = m[o] * cx + m[o + 1] * cy + m[o + 2] * cz + m[o + 3], y = m[o + 4] * cx + m[o + 5] * cy + m[o + 6] * cz + m[o + 7], z = m[o + 8] * cx + m[o + 9] * cy + m[o + 10] * cz + m[o + 11], r = t.radius * Math.hypot(m[o], m[o + 4], m[o + 8]); let out = false;
        for (const p of look.planes) if (p[0] * x + p[1] * y + p[2] * z + p[3] < -r) { out = true; break; }
        if (out) continue; const d = look.ortho ? 1 : Math.max(Math.hypot(x - look.eye[0], y - look.eye[1], z - look.eye[2]) - r, 0.1); if (r * look.pxPerMetre / d < 1.5) continue;
        if (!bound) { pass.setPipeline(which === 'lit' ? this.meshPipes[t.part.kind] : this.meshPipes.depth); pass.setVertexBuffer(0, this.bufs[`${key}:pos`]); if (which === 'lit') { pass.setVertexBuffer(1, this.bufs[`${key}:nor`]); pass.setVertexBuffer(2, this.bufs[`${key}:col`]); pass.setVertexBuffer(3, this.bufs[`${key}:aux`]); } pass.setIndexBuffer(this.bufs[`${key}:idx`], 'uint32'); bound = true; }
        pass.drawIndexed(t.part.ni, 1, 0, 0, t.first + i); tris += t.part.ni / 3;
      }
    }
    if (which === 'lit') this.stats.meshTris = tris;
  }
  private drawStrands(pass: GPURenderPassEncoder, share: number, which: 'pipe' | 'depth') { for (const s of this.strandPipes) { pass.setPipeline(s[which]); pass.setBindGroup(1, s.group); pass.setIndexBuffer(s.index, 'uint32'); pass.drawIndexed(Math.round(s.n * share) * (s.k - 1) * 6); } }

  /** Draws one view into colour and depth. */
  render(view: View, colour: GPUTextureView, depth: GPUTextureView, width: number, height: number, resolve?: GPUTextureView, before?: (e: GPUCommandEncoder) => void) {
    const { device, pack: { plants, tex } } = this, env = plants.env as Record<string, number & number[]>, d = this.frameData, back = norm(sub(view.eye, view.at)), P = perspective(view.fov, width / height, 0.05), eye = [...view.eye] as V3;
    let V = viewMatrix(eye, back);
    if (view.lens && view.focus) { const x: V3 = [V[0], V[4], V[8]], y: V3 = [V[1], V[5], V[9]]; for (let k = 0; k < 3; k++) eye[k] += x[k] * view.lens[0] + y[k] * view.lens[1]; V = viewMatrix(eye, back); P[8] -= view.lens[0] / view.focus * P[0] * 1; P[9] -= view.lens[1] / view.focus * P[5]; }
    if (view.jitter) { P[8] += view.jitter[0] * 2 / width; P[9] += view.jitter[1] * 2 / height; }
    const VP = mul(P, V), sun = norm(plants.sun.dir.length ? [plants.sun.dir[0], plants.sun.dir[2], -plants.sun.dir[1]] : [0, 1, 0]);
    d.set(VP, 0); d.set(invert(VP), 16); d.set(this.prevViewProj, 32); this.prevViewProj = VP; d.set([...eye, this.time], 48); d.set([...sun, Math.tan(plants.sun.angle * Math.PI / 360)], 52); d.set([...plants.sun.colour.map((c) => c * plants.sun.energy), 1], 56); d.set([width, height, 1 / width, 1 / height], 60);
    d.set([env.clear, env.fog, env.fogtop, env.fogmax], 64); d.set([...env.haze, 1], 68); d.set([...env.haze_near, 1], 72); d.set([...env.hazesun, 1], 76); tex.sh.forEach((s, i) => d.set([...s, 0], 80 + i * 4)); d.set([...this.ground, 0], 116);
    // the sun's four slices, each a disc round a point ahead of the eye, held to whole texels so that shadows stand still
    const fwd: V3 = [-back[0], -back[1], -back[2]], sv = viewMatrix([0, 0, 0], sun, Math.abs(sun[1]) > 0.99 ? [1, 0, 0] : [0, 1, 0]), looks: Look[] = []; const SIZE = [9, 26, 90, 700], AHEAD = [3.2, 9, 30, 220], views = new Float32Array(64 * CASCADES);
    for (let i = 0; i < CASCADES; i++) {
      const c: V3 = [eye[0] + fwd[0] * AHEAD[i], eye[1] + Math.min(0.5, fwd[1]) * AHEAD[i] * 0.4, eye[2] + fwd[2] * AHEAD[i]], s = SIZE[i], step = s / SHADOW, lx = Math.round((sv[0] * c[0] + sv[4] * c[1] + sv[8] * c[2]) / step) * step, ly = Math.round((sv[1] * c[0] + sv[5] * c[1] + sv[9] * c[2]) / step) * step, lz = sv[2] * c[0] + sv[6] * c[1] + sv[10] * c[2], deep = Math.max(s * 1.6, 60), top = lz + deep * 0.6;
      const O = new Float32Array([2 / s, 0, 0, 0, 0, 2 / s, 0, 0, 0, 0, -1 / deep, 0, -2 * lx / s, -2 * ly / s, top / deep, 1]), M = mul(O, sv); d.set(M, 120 + i * 16); d[184 + i] = s; d[188 + i] = deep; views.set(M, i * 64);
      const row = (r: number, k: number): number[] => { const p = [k * M[r] + M[3], k * M[4 + r] + M[7], k * M[8 + r] + M[11], k * M[12 + r] + M[15]], l = Math.hypot(p[0], p[1], p[2]); return p.map((q) => q / l); };
      looks.push({ planes: [row(0, 1), row(0, -1), row(1, 1), row(1, -1)], eye, pxPerMetre: SHADOW / s, ortho: true, minPx: this.set.shadowPx, far: 1e9 });
    }
    d.set([0, 0, 0, 0], 192); d.set([this.frameNo % 64, 2 * Math.tan(view.fov / 2) / height, this.set.ambient, 0], 196); device.queue.writeBuffer(this.frame, 0, d); device.queue.writeBuffer(this.depthViews, 0, views);
    for (const s of this.strandPipes) { s.data[16] = Math.min(4, 1 / this.set.hair); device.queue.writeBuffer(s.uni, 0, s.data); }
    const side = (r: number, k: number): number[] => { const p = [k * VP[r] + VP[3], k * VP[4 + r] + VP[7], k * VP[8 + r] + VP[11], k * VP[12 + r] + VP[15]], l = Math.hypot(p[0], p[1], p[2]); return p.map((q) => q / l); };
    const look: Look = { planes: [side(0, 1), side(0, -1), side(1, 1), side(1, -1)], eye, pxPerMetre: height / (2 * Math.tan(view.fov / 2)), ortho: false, minPx: this.set.minPx, far: 1e9 };
    this.seenUsed = 0; const sunDraws = looks.map((l) => this.gather(l)), draws = this.gather(look); device.queue.writeBuffer(this.bufs.seen, 0, this.seen, 0, this.seenUsed * 2);
    const enc = device.createCommandEncoder(); before?.(enc);
    for (let i = 0; i < CASCADES; i++) {
      const pass = enc.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: this.shadow.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 }), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } });
      pass.setBindGroup(0, this.groups.frame); pass.setBindGroup(2, this.groups.view, [i * 256]); this.drawPlants(pass, sunDraws[i], 'depth'); this.drawThings(pass, looks[i], 'depth'); if (i < 2) this.drawStrands(pass, this.set.shadowHair, 'depth'); pass.end();
    }
    const pass = enc.beginRenderPass({ colorAttachments: [{ view: colour, resolveTarget: resolve, clearValue: [0, 0, 0, 1], loadOp: 'clear', storeOp: 'store' }], depthStencilAttachment: { view: depth, depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' } });
    pass.setBindGroup(0, this.groups.lit); this.drawThings(pass, look, 'lit'); this.drawStrands(pass, this.set.hair, 'pipe'); this.drawPlants(pass, draws, 'lit'); pass.setPipeline(this.skyPipe); pass.draw(3); pass.end();
    device.queue.submit([enc.finish()]); this.frameNo++;
  }
  /** Light the grass and earth send back up, before anything better works it out. */
  ground: V3 = [0.55, 0.75, 0.22];
}
