import { bladeShader, nearShader, cardShader, strandShader } from './plants.wgsl.ts';
import { MESH_KINDS, meshShader } from './meshes.wgsl.ts';
import { lightShader } from './light.wgsl.ts';
import { Cull, PARTS, type Look, type Seen } from './cull.ts';
import { Air as AirLight } from './air.ts';
import { hang } from './pictures.ts';
import { again, type Stamp } from './clock.ts';
import { Grass, GROUP } from './grass.ts';
import { Ring, type Far } from './ring.ts';
import type { Taken } from './warp.ts';
import { FURTHEST, JITTER, LAID, StandIns } from './standins.ts';

/** The vista: a meadow drawn by its own small WebGPU renderer, leaf by leaf and hair by hair. */
type V3 = [number, number, number];
type ArrayInfo = { shape: number[]; k?: number; lo?: V3; ext?: number; tiers?: number[] };
type AssetInfo = { lo: V3; ext: number; clusters: number[]; wood: string | null };
export type Plants = {
  arrays: Record<string, ArrayInfo>; shapes: { v: number[][]; tone: number[]; tri: V3[] }[]; assets: Record<string, AssetInfo>; assetNames: string[];
  objects: { mesh: string; m: number[] }[]; lights?: { light: string; m: number[]; energy: number }[]; sun: { dir: V3; energy: number; colour: V3; angle: number }; env: Record<string, number | number[]>;
};
/** A solid thing's points: place (3 x 16 bits in its box, and two to spare), way it faces and how open it is, colour and roughness, four more numbers: 20 bytes. */
export type Part = { mesh: string; kind: (typeof MESH_KINDS)[number]; nv: number; lo: V3; hi: V3; ext: number; points: Uint8Array; index: Uint32Array; chunks: { lo: V3; hi: V3; lods: { first: number; n: number; error: number }[] }[] };
export type Picture = { format: GPUTextureFormat; w: number; h: number; layers: number; data: Uint8Array };
/** The height of the ground in nested maps round `centre`, n by n cells of `cell` metres. */
export type Floor = { n: number; levels: number; cell: number[]; centre: [number, number]; heights: Float32Array };
/** What stands in the air's cells (air.ts): colour and how much a metre of it stops, how much is rock, the ground's colour and height. */
export type Air = { n: number; ny: number; levels: number; cell: number[]; a: number[]; top: number[]; centre: [number, number]; stuff: Uint8Array; solid: Uint8Array; floor: Uint8Array };
export type Pack = { floor: Floor; air: Air; plants: Plants; data: Record<string, Uint8Array>; parts: Part[]; pictures: Record<string, Picture>; sh: V3[] };
/** `shift` slides the film behind the lens, in shares of the picture's width: more to one side with nothing leaning. */
export type View = { eye: V3; at: V3; fov: number; shift?: [number, number]; jitter?: [number, number]; lens?: [number, number]; focus?: number };

export const HDR: GPUTextureFormat = 'rgba16float';
const DEPTH: GPUTextureFormat = 'depth32float';
const SHADOW = 2048;
const CASCADES = 4;

// ---- small matrix kit: column-major, z from 1 near to 0 far
export type M4 = Float32Array;
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mul = (a: M4, b: M4): M4 => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; };
const viewMatrix = (eye: V3, z: V3, up: V3 = [0, 1, 0]): M4 => { const x = norm(cross(up, z)), y = cross(z, x); return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]); };
const perspective = (fov: number, aspect: number, near: number): M4 => { const f = 1 / Math.tan(fov / 2); return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, 0, -1, 0, 0, near, 0]); };
export function invert(m: M4): M4 {
  const a = Array.from(m), o = new Float32Array(16), t: number[] = a.map((_, i) => (i % 5 === 0 ? 1 : 0));
  for (let c = 0; c < 4; c++) {
    let p = c; for (let r = c + 1; r < 4; r++) if (Math.abs(a[c * 4 + r]) > Math.abs(a[c * 4 + p])) p = r;
    for (let k = 0; k < 4; k++) { [a[k * 4 + c], a[k * 4 + p]] = [a[k * 4 + p], a[k * 4 + c]]; [t[k * 4 + c], t[k * 4 + p]] = [t[k * 4 + p], t[k * 4 + c]]; }
    const d = a[c * 4 + c]; for (let k = 0; k < 4; k++) { a[k * 4 + c] /= d; t[k * 4 + c] /= d; }
    for (let r = 0; r < 4; r++) if (r !== c) { const f = a[c * 4 + r]; for (let k = 0; k < 4; k++) { a[k * 4 + r] -= f * a[k * 4 + c]; t[k * 4 + r] -= f * t[k * 4 + c]; } }
  }
  o.set(t); return o;
}

/** What is kept of each point until the light comes. */
const KEPT: GPUTextureFormat[] = ['rgba8unorm', 'rgba16float', 'rgba8unorm', 'rg16float'];
/** And which blade of grass each is, for those that say (grass.ts). */
const IDS: GPUTextureFormat = 'r32uint';
const SIZE = [11, 32, 110, 760];      // metres across each slice of the sun's view
const AHEAD = [3.2, 9, 30, 220];      // and how far ahead of the eye it lies
const filmed = (v: View, aspect: number): M4 => { const P = perspective(v.fov, aspect, 0.05); if (v.shift) { P[8] = 2 * v.shift[0]; P[9] = 2 * v.shift[1] * aspect; } return P; };
/** A slice of the sun's view, as it was last drawn. */
type Slice = { at?: V3; matrix: M4; deep: number; seen: Seen; look?: Look };

export class Vista {
  device: GPUDevice; pack: Pack; frame: GPUBuffer; frameData = new Float32Array(260); time = 0; frameNo = 0; air: AirLight; stats: Record<string, number> = {}; prevViewProj: M4 = new Float32Array(16);
  private bufs: Record<string, GPUBuffer> = {}; private texs: Record<string, GPUTexture> = {}; private groups: Record<string, GPUBindGroup> = {}; private layouts: Record<string, GPUBindGroupLayout> = {};
  private shadow: GPUTexture; private depthViews: GPUBuffer; private cull!: Cull; private main!: Seen; private freshSeen!: Seen; standIns: StandIns; private slices: Slice[] = []; private plantGroups = new Map<Seen, Record<string, GPUBindGroup>>();
  private topo: { points: number; tris: number; elements: number; blade: boolean; index: GPUBuffer; pipes: Record<string, GPURenderPipeline> }[] = [];
  private meshPipes: Record<string, GPURenderPipeline> = {}; private lightPipe!: GPURenderPipeline; private kept: GPUTexture[] = []; private keptGroup!: GPUBindGroup; private keptDepth?: GPUTextureView; private keptRing?: GPUTexture;
  private strands: { name: string; k: number; n: number; tiers: number[]; long: number; r: number; centre: V3; pipe: GPURenderPipeline; depth: GPURenderPipeline; bends: { segs: number; index: GPUBuffer }[]; group: GPUBindGroup; uni: GPUBuffer; data: Float32Array }[] = [];
  private grass!: Grass; private nearPipes: GPURenderPipeline[] = []; private nearGroup!: GPUBindGroup;
  ring!: Ring; private ringLook!: Look; private ringFrame!: GPUBuffer; private ringSeen!: Seen; private ringData = new Float32Array(260); private ringKept: GPUTexture[] = []; private slicePipes: GPURenderPipeline[] = []; private lastEye: V3 = [0, 0, 0]; private lit = 0;
  private things: { items: Far[]; part: Part; key: string; lods: Part['chunks'][number]['lods']; first: number; n: number; centre: V3; radius: number; metres: number[] }[] = [];
  private lamps = new Float32Array(32);
  /** Plain settings a page may change. */
  set = { minPx: 1.6, bladePx: 0.9, shadowPx: 2.2, meshPx: 0.8, hairPx: 5, airSteps: 1, standIns: true, ring: true, grass: true, wind: 1, fill: 1.3 };
  /** From where the picture being drawn was taken, and the one before it. */
  taken!: Taken;
  /** The time of the frame before. */
  private before = 0;
  /** Parts to leave out, for timing what is left. */
  redraw: number[] = [];
  skip = new Set<'plants' | 'things' | 'strands' | 'light' | 'shadows'>();

  constructor(device: GPUDevice, pack: Pack) {
    this.device = device; this.pack = pack; const { plants } = pack;
    const S = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST;
    const arr = (n: string) => pack.data[n];
    const upload = (n: string, data: ArrayBufferView, usage = S) => { const b = device.createBuffer({ label: n, size: Math.ceil(data.byteLength / 4) * 4, usage }); device.queue.writeBuffer(b, 0, data.buffer as ArrayBuffer, data.byteOffset, data.byteLength); this.bufs[n] = b; return b; };
    for (const n of ['cards', 'blades', 'clusters']) upload(n, arr(n));
    const cs = new Float32Array(arr('clusters').slice().buffer);
    // clusters are ten numbers in the file and twelve on the card
    const nc = cs.length / 11, cl = new Float32Array(nc * 12); for (let i = 0; i < nc; i++) { const s = cs.subarray(i * 11, i * 11 + 11); cl.set(s.subarray(0, 3), i * 12); cl.set(s.subarray(3, 7), i * 12 + 3); cl[i * 12 + 7] = s[7]; cl.set(s.subarray(8, 11), i * 12 + 8); }
    upload('clusters', cl);
    const m = new Float32Array(arr('instances').slice().buffer), f = new Float32Array(arr('instinfo').slice().buffer), ni = f.length / 4, inst = new Float32Array(ni * 16);
    for (let i = 0; i < ni; i++) { inst.set(m.subarray(i * 12, i * 12 + 12), i * 16); inst.set(f.subarray(i * 4, i * 4 + 4), i * 16 + 12); }
    upload('instances', inst);
    const as = new Float32Array(plants.assetNames.length * 4); plants.assetNames.forEach((n, i) => as.set([...plants.assets[n].lo, plants.assets[n].ext], i * 4)); upload('assets', as);
    // each outline as it is, 32 places on as a diamond of the same area, for when it is a few points long, and 64 on as a triangle, for less than that
    const sh = new Float32Array(96 * 20 * 4), across = (v: number[][], t: V3) => Math.abs((v[t[1]][0] - v[t[0]][0]) * (v[t[2]][1] - v[t[0]][1]) - (v[t[1]][1] - v[t[0]][1]) * (v[t[2]][0] - v[t[0]][0])) / 2;
    plants.shapes.forEach((s, i) => {
      const area = s.tri.reduce((q, t) => q + across(s.v, t), 0), tone = s.tone.reduce((q, t) => q + t, 0) / s.tone.length, plain = [[0, 0], [area, 0.45], [0, 1], [-area, 0.45]], least = [[-area, 0.05], [area, 0.05], [0, 1]];
      for (let v = 0; v < 20; v++) { const j = Math.min(v, s.v.length - 1), k = Math.min(v, 3); sh.set([s.v[j][0], s.v[j][1], s.tone[j], 0], (i * 20 + v) * 4); sh.set([plain[k][0], plain[k][1], tone, 0], ((i + 32) * 20 + v) * 4); const m = Math.min(v, 2); sh.set([least[m][0], least[m][1], tone, 0], ((i + 64) * 20 + v) * 4); }
    }); upload('shapes', sh);
    // for the choice of what to draw: how far each plant reaches, how big its leaves are, which coarser versions it has; and every cluster of every plant that stands here
    const kinds = new Float32Array(plants.assetNames.length * 4), of = plants.assetNames.map((n, i) => { const c = plants.assets[n].clusters; let r = 0; const lv = [0, 0, 0]; for (const k of c) { const o = k * 11; r = Math.max(r, Math.hypot(cs[o + 3], cs[o + 4], cs[o + 5]) + cs[o + 6]); lv[cs[o + 10]]++; } const first = c.find((k) => cs[k * 11 + 10] === 0) ?? c[0]; kinds.set([r, cs[first * 11 + 7], lv[1], lv[2]], i * 4); return c; }); upload('kinds', kinds);
    // the box each plant fills, and whether it is big enough to have a stand-in to itself
    const bounds = new Float32Array(ni * 6), own: boolean[] = []; for (let i = 0; i < ni; i++) {
      const o = i * 16, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], scale = Math.hypot(inst[o], inst[o + 4], inst[o + 8]); for (const k of of[f[i * 4]]) { const c = k * 11; if (cs[c + 10]) continue; for (let r = 0; r < 3; r++) { const m = inst.subarray(o + r * 4, o + r * 4 + 4), at = m[0] * cs[c + 3] + m[1] * cs[c + 4] + m[2] * cs[c + 5] + m[3], w = cs[c + 6] * scale; lo[r] = Math.min(lo[r], at - w); hi[r] = Math.max(hi[r], at + w); } }
      bounds.set([...lo, ...hi], i * 6); own.push(hi[1] - lo[1] > 4.5);
    }
    const pairs: number[] = []; for (let i = 0; i < ni; i++) for (const c of of[f[i * 4]]) pairs.push(i | (c << 16));

    // the small lights, and in the last place the middle of them and how far they matter
    const small = (plants.lights ?? []).filter((l) => l.light !== 'sun').slice(0, 7), mid: V3 = [0, 0, 0]; small.forEach((l, i) => { const p: V3 = [l.m[3], l.m[11], -l.m[7]]; this.lamps.set([...p, l.energy], i * 4); for (let r = 0; r < 3; r++) mid[r] += p[r] / small.length; }); if (small.length) this.lamps.set([...mid, 30], 28);
    this.frame = device.createBuffer({ size: 1040, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.depthViews = device.createBuffer({ size: 256 * CASCADES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.shadow = device.createTexture({ size: [SHADOW, SHADOW, CASCADES], format: DEPTH, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
    this.texs = hang(device, pack.pictures);
    const VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, FR = GPUShaderStage.FRAGMENT, VX = GPUShaderStage.VERTEX, tex2d: GPUTextureBindingLayout = { sampleType: 'float' }, tex3d: GPUTextureBindingLayout = { viewDimension: '3d' }, raw: GPUTextureBindingLayout = { sampleType: 'unfilterable-float' };
    const layout = (name: string, entries: GPUBindGroupLayoutEntry[]) => (this.layouts[name] = device.createBindGroupLayout({ label: name, entries })), ro = (binding: number, visibility: number = VX): GPUBindGroupLayoutEntry => ({ binding, visibility, buffer: { type: 'read-only-storage' } });
    layout('lit', [{ binding: 0, visibility: VF, buffer: {} }, { binding: 1, visibility: FR, sampler: {} }, { binding: 2, visibility: FR, sampler: {} }, { binding: 3, visibility: FR, texture: tex2d }, { binding: 4, visibility: FR, texture: { sampleType: 'depth', viewDimension: '2d-array' } }, { binding: 5, visibility: FR, sampler: { type: 'comparison' } }, { binding: 10, visibility: FR, buffer: {} }, { binding: 11, visibility: FR, sampler: {} }, { binding: 12, visibility: FR, texture: tex2d }, ...[13, 14, 15].map((binding) => ({ binding, visibility: FR, texture: tex3d })), ...[16, 17].map((binding) => ({ binding, visibility: FR, texture: tex2d }))]);
    layout('things0', [{ binding: 0, visibility: VF, buffer: {} }, { binding: 1, visibility: FR, sampler: {} }, { binding: 2, visibility: FR, sampler: {} }, { binding: 6, visibility: FR, texture: { viewDimension: '2d-array' } }, { binding: 7, visibility: FR, texture: tex2d }, { binding: 8, visibility: FR, texture: tex2d }, { binding: 9, visibility: FR, texture: tex2d }]);
    layout('frame', [{ binding: 0, visibility: VF, buffer: {} }]); layout('plants', [...[0, 1, 2, 3, 4, 5, 6, 8, 9].map((b) => ro(b)), { binding: 7, visibility: VX, buffer: { hasDynamicOffset: true, minBindingSize: 16 } }]); layout('near', [0, 1, 2, 4, 5, 6].map((b) => ro(b))); layout('things', [ro(0)]); layout('strands', [ro(0), { binding: 1, visibility: VF, buffer: {} }]);
    layout('view', [{ binding: 0, visibility: VX, buffer: { hasDynamicOffset: true, minBindingSize: 64 } }]); layout('kept', [{ binding: 0, visibility: FR, texture: tex2d }, { binding: 1, visibility: FR, texture: raw }, { binding: 2, visibility: FR, texture: tex2d }, { binding: 3, visibility: FR, texture: { sampleType: 'depth' } }]);
    const wrap = device.createSampler({ addressModeU: 'repeat', addressModeV: 'repeat', magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', maxAnisotropy: 8 }), clamp = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', maxAnisotropy: 8 }), cmp = device.createSampler({ compare: 'less', magFilter: 'linear', minFilter: 'linear' });
    this.air = new AirLight(device, pack.air, this.frame, this.texs.sky, wrap); const T = this.texs, group = (name: string, list: string, e: [number, GPUBindingResource][]) => (this.groups[name] = device.createBindGroup({ layout: this.layouts[list], entries: e.map(([binding, resource]) => ({ binding, resource })) }));
    group('lit', 'lit', [[0, { buffer: this.frame }], [1, wrap], [2, clamp], [3, T.sky.createView()], [4, this.shadow.createView({ dimension: '2d-array' })], [5, cmp], ...this.air.views.map((r, i): [number, GPUBindingResource] => [10 + i, r]), [16, T.clear.createView()], [17, T.clouds.createView()]]);
    group('things0', 'things0', [[0, { buffer: this.frame }], [1, wrap], [2, clamp], [6, T.surf.createView({ dimension: '2d-array' })], [7, T.soil_near.createView()], [8, T.soil_normal.createView()], [9, T.soil_far.createView()]]); group('frame', 'frame', [[0, { buffer: this.frame }]]); group('view', 'view', [[0, { buffer: this.depthViews, size: 64 }]]);
    this.standIns = new StandIns(device, bounds, own, KEPT, { lit: this.layouts.lit, kept: this.layouts.kept, frame: this.layouts.frame }); this.buildPlants(Uint32Array.from(pairs)); this.buildMeshes(); this.buildStrands();
    this.ring = new Ring(device); this.ring.items = [...this.standIns.items, ...this.things.flatMap((t) => t.items)]; this.ringFrame = device.createBuffer({ size: 1040, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); group('ringFrame', 'frame', [[0, { buffer: this.ringFrame }]]);
    group('ringThings', 'things0', [[0, { buffer: this.ringFrame }], [1, wrap], [2, clamp], [6, T.surf.createView({ dimension: '2d-array' })], [7, T.soil_near.createView()], [8, T.soil_normal.createView()], [9, T.soil_far.createView()]]); group('ringLit', 'lit', [[0, { buffer: this.ringFrame }], [1, wrap], [2, clamp], [3, T.sky.createView()], [4, this.shadow.createView({ dimension: '2d-array' })], [5, cmp], ...this.air.views.map((r, i): [number, GPUBindingResource] => [10 + i, r]), [16, T.clear.createView()], [17, T.clouds.createView()]]);
    layout('last', [{ binding: 0, visibility: FR, texture: tex2d }, { binding: 1, visibility: FR, texture: raw }, { binding: 2, visibility: FR, texture: tex2d }, { binding: 3, visibility: FR, texture: { sampleType: 'depth' } }, { binding: 4, visibility: FR, buffer: {} }, ...[5, 6, 7].map((binding) => ({ binding, visibility: FR, texture: raw }))]);
    const light = device.createShaderModule({ code: lightShader }), lamp = (last: string, entryPoint: string, targets: GPUColorTargetState[]) => device.createRenderPipeline({ layout: device.createPipelineLayout({ bindGroupLayouts: [this.layouts.lit, this.layouts[last]] }), vertex: { module: light }, fragment: { module: light, entryPoint, targets } }); this.lightPipe = lamp('last', 'fs', [{ format: HDR }, { format: HDR }]); this.slicePipes = [lamp('kept', 'slice', [{ format: this.ring.light.format }, { format: 'r16float' }]), lamp('kept', 'slice', [{ format: this.ring.light.format, blend: LAID }, { format: 'r16float', blend: FURTHEST }])];
  }

  private pipe(module: GPUShaderModule, layouts: string[], fs: boolean, constants?: Record<string, number>, buffers?: GPUVertexBufferLayout[], vs = fs ? 'vs' : 'depth'): GPURenderPipeline {
    return this.device.createRenderPipeline({
      layout: this.device.createPipelineLayout({ bindGroupLayouts: layouts.map((l) => this.layouts[l]) }), vertex: { module, entryPoint: vs, buffers, constants }, fragment: fs ? { module, entryPoint: 'fs', constants, targets: [...KEPT.map((format): GPUColorTargetState => ({ format })), ...(vs === 'tile' ? [] : [{ format: IDS, writeMask: 0 }])] } : undefined,
      primitive: { topology: 'triangle-list', cullMode: 'none' }, depthStencil: fs ? { format: DEPTH, depthCompare: 'greater', depthWriteEnabled: true } : { format: DEPTH, depthCompare: 'less', depthWriteEnabled: true, depthBias: 1, depthBiasSlopeScale: 1.5 },
    });
  }

  private buildPlants(pairs: Uint32Array<ArrayBuffer>) {
    const { device, pack: { plants } } = this;
    const add = (points: number, tri: number[][], elements: number, blade: boolean, code: string) => {
      const ix = new Uint32Array(elements * tri.length * 3); let o = 0; for (let e = 0; e < elements; e++) for (const t of tri) for (const v of t) ix[o++] = e * points + v;
      const index = device.createBuffer({ size: ix.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST }); device.queue.writeBuffer(index, 0, ix); const module = device.createShaderModule({ code });
      this.topo.push({ points, tris: tri.length, index, blade, elements, pipes: { kept: this.pipe(module, ['frame', 'plants'], true), tile: this.pipe(module, ['frame', 'plants'], true, undefined, undefined, 'tile'), depth: this.pipe(module, ['frame', 'plants', 'view'], false) } }); return this.topo.length - 1;
    };
    const known = new Map<string, number>(), topology = (tri: V3[], points: number) => { const key = JSON.stringify([points, tri]); if (!known.has(key)) known.set(key, add(points, tri, 128, false, cardShader(points))); return known.get(key)!; }, plain = topology([[0, 1, 2], [0, 2, 3]], 4), least = topology([[0, 1, 2]], 3);
    const shapes = plants.shapes.map((s): [number, number, number] => [topology(s.tri, s.v.length), s.v.length > 4 ? plain : topology(s.tri, s.v.length), least]), firstBlade = this.topo.length;
    for (const [rows, across, wide] of [[5, 3, 1], [4, 2, 1.04], [3, 2, 1.09], [2, 2, 1.22], [1, 2, 1.18]]) {
      const own = device.createShaderModule({ code: nearShader(rows, across, wide, this.nearPipes.length) }); this.nearPipes.push(device.createRenderPipeline({ layout: device.createPipelineLayout({ bindGroupLayouts: [this.layouts.frame, this.layouts.near] }), vertex: { module: own, entryPoint: 'vs' }, fragment: { module: own, entryPoint: 'told', targets: [...KEPT, IDS].map((format) => ({ format })) }, primitive: { topology: 'triangle-list' }, depthStencil: { format: DEPTH, depthCompare: 'greater', depthWriteEnabled: true } }));
      const t: number[][] = [], tip = rows * across; for (let r = 0; r < rows - 1; r++) for (let k = 0; k < across - 1; k++) { const a = r * across + k, b = a + across; t.push([a, a + 1, b + 1], [a, b + 1, b]); } for (let k = 0; k < across - 1; k++) { const a = (rows - 1) * across + k; t.push([a, a + 1, tip]); } add(tip + 1, t, 800, true, bladeShader(rows, across, wide));
    }
    this.grass = new Grass(device, pairs.length); this.cull = new Cull(device, { instances: this.bufs.instances, clusters: this.bufs.clusters, kinds: this.bufs.kinds, state: this.standIns.state, near: this.grass.near }, pairs, this.topo, shapes, firstBlade); this.main = this.cull.make(); this.freshSeen = this.cull.make(); this.ringSeen = this.cull.make();
    this.nearGroup = device.createBindGroup({ layout: this.layouts.near, entries: ([[0, this.grass.near], [1, this.bufs.instances], [2, this.bufs.clusters], [4, this.bufs.blades], [5, this.grass.list], [6, this.grass.counts]] as const).map(([binding, buffer]) => ({ binding, resource: { buffer } })) });
    const bins = new Uint32Array(this.cull.count * 64); for (let i = 0; i < this.cull.count; i++) bins[i * 64] = i; this.bufs.bins = device.createBuffer({ size: bins.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); device.queue.writeBuffer(this.bufs.bins, 0, bins);
    this.slices = SIZE.map(() => ({ matrix: new Float32Array(16), deep: 1, seen: this.cull.make() }));
    for (const s of [this.main, this.freshSeen, this.ringSeen, ...this.slices.map((q) => q.seen)]) this.plantGroups.set(s, Object.fromEntries(['cards', 'blades'].map((list) => [list, device.createBindGroup({ layout: this.layouts.plants, entries: [s.seen, this.bufs.instances, this.bufs.clusters, this.bufs.assets, this.bufs[list], this.bufs.shapes, s.offsets].map((buffer, binding): GPUBindGroupEntry => ({ binding, resource: { buffer } })).concat([{ binding: 7, resource: { buffer: this.bufs.bins, size: 16 } }, { binding: 8, resource: { buffer: this.standIns.state } }, { binding: 9, resource: { buffer: this.standIns.tiles } }]) })])));
  }

  private buildMeshes() {
    const { device, pack } = this, V = GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST, module = device.createShaderModule({ code: meshShader }), at = (shaderLocation: number, offset: number, format: GPUVertexFormat) => ({ shaderLocation, offset, format }), buffers: GPUVertexBufferLayout[] = [{ arrayStride: 20, attributes: [at(0, 0, 'unorm16x4'), at(1, 8, 'snorm8x4'), at(2, 12, 'unorm8x4'), at(3, 16, 'unorm8x4')] }];
    const places = new Map<string, number[][]>(); for (const o of pack.plants.objects) { if (!places.has(o.mesh)) places.set(o.mesh, []); places.get(o.mesh)!.push(o.m); }
    const all: number[] = [];
    for (const part of pack.parts) {
      const at = part.mesh.startsWith('wood_') ? places.get(part.mesh.slice(5)) : places.get(part.mesh); if (!at) continue;
      const key = `${part.mesh}:${part.kind}`; for (const { lo, hi, lods } of part.chunks) { const c: V3 = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2]; const radius = Math.hypot(...sub(hi, c)), items = at.map((m): Far => { const s = Math.hypot(m[0], m[4], m[8]), y = m[4] * c[0] + m[5] * c[1] + m[6] * c[2] + m[7]; return { centre: [m[0] * c[0] + m[1] * c[1] + m[2] * c[2] + m[3], y, m[8] * c[0] + m[9] * c[1] + m[10] * c[2] + m[11]], reach: radius * s, high: part.kind === 'soil' ? 1e9 : y + (hi[1] - lo[1]) / 2 * s, far: false, mask: 0, need: 0, always: part.kind === 'range' }; }); this.things.push({ items, part, key, lods, first: all.length / 16, n: at.length, centre: c, radius, metres: at.flat() }); }
      for (const m of at) all.push(...m, ...part.lo, part.mesh.startsWith('wood_') ? -part.ext : part.ext);   // what is negative sways as a tree
      const points = device.createBuffer({ size: part.points.byteLength, usage: V }), idx = device.createBuffer({ size: part.index.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
      device.queue.writeBuffer(points, 0, part.points as Uint8Array<ArrayBuffer>); device.queue.writeBuffer(idx, 0, part.index as Uint32Array<ArrayBuffer>); this.bufs[key] = points; this.bufs[`${key}:idx`] = idx;
    }
    const d = new Float32Array(all); this.bufs.things = device.createBuffer({ size: d.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }); device.queue.writeBuffer(this.bufs.things, 0, d);
    this.groups.things = device.createBindGroup({ layout: this.layouts.things, entries: [{ binding: 0, resource: { buffer: this.bufs.things } }] });
    MESH_KINDS.forEach((k, i) => { this.meshPipes[k] = this.pipe(module, ['things0', 'things'], true, { KIND: i }, buffers); });
    this.meshPipes.depth = this.pipe(module, ['frame', 'things', 'view'], false, undefined, [{ arrayStride: 20, attributes: [at(0, 0, 'unorm16x4')] }]);
  }

  private buildStrands() {
    const { device, pack: { plants } } = this, find = (mesh: string) => plants.objects.find((o) => o.mesh === mesh)!.m;
    for (const [name, kind, mesh] of [['fur', 0, 'fur body'], ['moss', 1, 'giant_moss'], ['hang', 1, 'giant_hanging']] as const) {
      const a = plants.arrays[`strand_${name}`], k = a.k!, n = a.shape[0]; const hairs = this.pack.data[`strand_${name}`] as Uint8Array<ArrayBuffer>, buf = device.createBuffer({ size: hairs.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }); device.queue.writeBuffer(buf, 0, hairs);
      // far off a hair needs fewer bends: the same points, some of them passed over
      const bends = [...new Set([k - 1, Math.ceil((k - 1) / 2), Math.ceil((k - 1) / 3)])].map((segs) => {
        const at = Array.from({ length: segs + 1 }, (_, j) => Math.round(j * (k - 1) / segs)), ix = new Uint32Array(n * segs * 6); let o = 0; for (let s = 0; s < n; s++) for (let j = 0; j < segs; j++) { const v = (s * k + at[j]) * 2, w = (s * k + at[j + 1]) * 2; ix[o++] = v; ix[o++] = v + 1; ix[o++] = w + 1; ix[o++] = v; ix[o++] = w + 1; ix[o++] = w; }
        const index = device.createBuffer({ size: ix.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST }); device.queue.writeBuffer(index, 0, ix); return { segs, index };
      });
      // how long they are, from a few hundred of them
      const u = new Uint32Array(hairs.buffer, hairs.byteOffset, hairs.byteLength / 4), stride = k * 2 + 2, point = (s: number, j: number) => { const w = s * stride + j * 2; return [u[w] & 65535, u[w] >>> 16, u[w + 1] & 65535].map((q) => q / 65535 * a.ext!); }; let long = 0; for (let q = 0; q < 300; q++) { const s = Math.floor(q * n / 300); long += Math.hypot(...sub(point(s, k - 1) as V3, point(s, 0) as V3)) / 300; }
      const data = new Float32Array(20); data.set(find(mesh)); data.set([...a.lo!, a.ext!, 1, kind, 1, 0], 12);
      const uni = device.createBuffer({ size: 80, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); const module = device.createShaderModule({ code: strandShader(k) });
      const m = find(mesh), c = [0, 1, 2].map((i) => a.lo![i] + a.ext! / 2), centre: V3 = [0, 4, 8].map((r) => m[r] * c[0] + m[r + 1] * c[1] + m[r + 2] * c[2] + m[r + 3]) as V3; this.strands.push({ name, k, n, tiers: a.tiers!, long, r: kind === 0 ? 0.0011 : 0.0014, centre, bends, uni, data, group: device.createBindGroup({ layout: this.layouts.strands, entries: [{ binding: 0, resource: { buffer: buf } }, { binding: 1, resource: { buffer: uni } }] }), pipe: this.pipe(module, ['frame', 'strands'], true), depth: this.pipe(module, ['frame', 'strands', 'view'], false) });
    }
  }

  private drawPlants(pass: GPURenderPassEncoder, from: Seen, which: 'kept' | 'tile' | 'depth') {
    const groups = this.plantGroups.get(from)!; this.topo.forEach((t, i) => { if (t.blade && from === this.main && this.set.grass) return; pass.setPipeline(t.pipes[which]); pass.setIndexBuffer(t.index, 'uint32'); for (let p = 0; p < PARTS.length; p++) { const b = i * PARTS.length + p; pass.setBindGroup(1, t.blade ? groups.blades : groups.cards, [b * 256]); pass.drawIndexedIndirect(from.args, b * 20); } });
  }
  /** The grass that is near, blade by blade. */
  private drawNear(pass: GPURenderPassEncoder) { const blades = this.topo.filter((t) => t.blade); pass.setBindGroup(1, this.nearGroup); this.nearPipes.forEach((p, i) => { pass.setPipeline(p); pass.setIndexBuffer(blades[i].index, 'uint32'); pass.drawIndexedIndirect(this.grass.args, 16 + i * 20); }); }
  private drawThings(pass: GPURenderPassEncoder, look: Look, which: 'kept' | 'depth', slice = -1) {
    pass.setBindGroup(1, this.groups.things); let tris = 0, bound = ''; const wrong = which === 'kept' ? this.set.meshPx : this.set.meshPx * 2;
    for (const t of this.things) {
      if (which === 'depth' && (t.part.kind === 'range' || t.part.kind === 'soil')) continue; const { key } = t;
      for (let i = 0; i < t.n; i++) {
        const item = t.items[i]; if (which === 'kept' && this.set.ring && (slice < 0 ? this.ring.has(item) : !(item.need & (1 << slice)))) continue;
        const m = t.metres, o = i * 12, [cx, cy, cz] = t.centre, x = m[o] * cx + m[o + 1] * cy + m[o + 2] * cz + m[o + 3], y = m[o + 4] * cx + m[o + 5] * cy + m[o + 6] * cz + m[o + 7], z = m[o + 8] * cx + m[o + 9] * cy + m[o + 10] * cz + m[o + 11], scale = Math.hypot(m[o], m[o + 4], m[o + 8]), r = t.radius * scale; let out = false;
        for (const p of look.planes) if (p[0] * x + p[1] * y + p[2] * z + p[3] < -r) { out = true; break; }
        if (out) continue; const d = look.ortho ? 1 : Math.max(Math.hypot(x - look.eye[0], y - look.eye[1], z - look.eye[2]) - r, 0.1), px = look.pxPerMetre / d; if (r * px < 1.5) continue;
        // the coarsest version whose points are nowhere further off than that
        let lod = t.lods[0]; for (const l of t.lods) if (l.error * scale * px < wrong) lod = l;
        if (bound !== key) { pass.setPipeline(which === 'kept' ? this.meshPipes[t.part.kind] : this.meshPipes.depth); pass.setVertexBuffer(0, this.bufs[key]); pass.setIndexBuffer(this.bufs[`${key}:idx`], 'uint32'); bound = key; }
        pass.drawIndexed(lod.n, 1, lod.first, 0, t.first + i); tris += lod.n / 3;
      }
    }
    if (which === 'kept' && slice < 0) this.stats.meshTris = tris; if (slice >= 0) this.stats.ringTris = tris;
  }
  /** Far off, a share of the hairs stands for all of them, each as much wider. */
  private hairs(look: Look, s: Vista['strands'][number]): number { const d = look.ortho ? 1 : Math.max(Math.hypot(...sub(s.centre, look.eye as V3)) - 0.8, 0.3); const want = 2 * s.r * look.pxPerMetre / d / (look.ortho ? 2 : 1.1) * s.n; return (s.tiers.find((n) => n >= want) ?? s.n) / s.n; }
  private drawStrands(pass: GPURenderPassEncoder, look: Look, which: 'pipe' | 'depth') { let tris = 0; for (const s of this.strands) { const n = Math.round(s.n * this.hairs(look, s)); pass.setPipeline(s[which]); pass.setBindGroup(1, s.group); const d = look.ortho ? 1 : Math.max(Math.hypot(...sub(s.centre, look.eye as V3)) - 0.8, 0.3), px = s.long * look.pxPerMetre / d, bend = s.bends.findLast((b) => b.segs * this.set.hairPx >= px) ?? s.bends[0]; pass.setIndexBuffer(bend.index, 'uint32'); pass.drawIndexed(n * bend.segs * 6); tris += n * bend.segs * 2; } if (which === 'pipe') this.stats.hairTris = tris; }

  /** How many triangles of leaf and grass the last frame drew, by their number of points: slow, for the workshop. */
  async leaves(fresh = false): Promise<Record<string, number>> {
    const { args } = fresh ? this.freshSeen : this.main, b = this.device.createBuffer({ size: args.size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), e = this.device.createCommandEncoder(); e.copyBufferToBuffer(args, 0, b, 0, args.size); this.device.queue.submit([e.finish()]); await b.mapAsync(GPUMapMode.READ);
    const a = new Uint32Array(b.getMappedRange()), out: Record<string, number> = {}; if (!fresh && this.set.grass) { const g = this.device.createBuffer({ size: 116, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), q = this.device.createCommandEncoder(); q.copyBufferToBuffer(this.grass.args, 0, g, 0, 116); this.device.queue.submit([q.finish()]); await g.mapAsync(GPUMapMode.READ); const v = new Uint32Array(g.getMappedRange()); out.near = [0, 1, 2, 3, 4].reduce((sum, i) => sum + v[4 + i * 5] * v[5 + i * 5] / 3, 0); out.nearBlades = [0, 1, 2, 3, 4].reduce((sum, i) => sum + v[5 + i * 5] * GROUP, 0); out.tufts = v[0]; g.destroy(); }
    this.topo.forEach((t, i) => { let n = 0; for (let p = 0; p < PARTS.length; p++) { const o = (i * PARTS.length + p) * 5; n += a[o] * a[o + 1] / 3; } out[`${t.blade ? 'blade' : 'leaf'}${t.points}`] = Math.round(n); }); b.destroy(); return out;
  }

  /** How far each point has come across the picture since the frame before. */
  get went(): GPUTexture { return this.kept[3]; }

  /** One slice of the ring: what is far off that way, drawn, lit, and filed with how far off it is. */
  private drawSlice(enc: GPUCommandEncoder, slice: number, stamp: Stamp) {
    const { device, ring } = this, { w, h } = ring, U = GPUTextureUsage; if (this.ringKept[0]?.width !== w || this.ringKept[0].height !== h) {
      for (const t of this.ringKept) t.destroy(); this.ringKept = [...KEPT, IDS, DEPTH].map((format) => device.createTexture({ size: [w, h], format, usage: U.RENDER_ATTACHMENT | U.TEXTURE_BINDING }));
      this.groups.ringKept = device.createBindGroup({ layout: this.layouts.kept, entries: [0, 1, 2, KEPT.length + 1].map((k, binding) => ({ binding, resource: this.ringKept[k].createView() })) });
    }
    const store = (t: GPUTexture) => ({ view: t.createView(), loadOp: 'clear' as const, storeOp: 'store' as const }), look = this.ringLook; if (!this.skip.has('plants')) this.cull.run(enc, look, this.ringSeen, stamp);
    const p = enc.beginRenderPass({ timestampWrites: stamp('ring'), colorAttachments: this.ringKept.slice(0, KEPT.length + 1).map(store), depthStencilAttachment: { view: this.ringKept[KEPT.length + 1].createView(), depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' } });
    p.setBindGroup(0, this.groups.ringThings); if (!this.skip.has('things')) this.drawThings(p, look, 'kept', slice); p.setBindGroup(0, this.groups.ringFrame); if (!this.skip.has('plants')) this.drawPlants(p, this.ringSeen, 'kept'); p.end();
    // straight to its place in the ring: the first look as it is, later ones laid over it
    const n = ring.looks[slice], [x, y] = ring.place(slice), l = enc.beginRenderPass({ timestampWrites: stamp('ring'), colorAttachments: [ring.light, ring.off].map((t) => ({ view: t.createView(), loadOp: 'load', storeOp: 'store' })) }); l.setViewport(x, y, w, h, 0, 1); l.setScissorRect(x, y, w, h); l.setBlendConstant([1 / n, 1 / n, 1 / n, 1 / n]); l.setPipeline(this.slicePipes[n > 1 ? 1 : 0]); l.setBindGroup(0, this.groups.ringLit); l.setBindGroup(1, this.groups.ringKept); l.draw(3); l.end();
  }

  /** What turns a place in the world into one in the picture, seen from there. */
  seen(view: View, aspect: number): M4 { return mul(filmed(view, aspect), viewMatrix([...view.eye], norm(sub(view.eye, view.at)))); }

  /** Draws one view's light into colour, and how far it is into depth, in one go. */
  render(enc: GPUCommandEncoder, view: View, colour: GPUTextureView, flow: GPUTextureView, depth: GPUTextureView, width: number, height: number, stamp: Stamp = () => undefined) { for (const step of this.steps(view, colour, flow, depth, width, height, true)) step(enc, stamp); }
  /** The same as steps, which may be spread over several frames: light and shadow, stand-ins and what is solid, leaves and grass, the light on it all. */
  steps(view: View, colour: GPUTextureView, flow: GPUTextureView, depth: GPUTextureView, width: number, height: number, whole = false): ((enc: GPUCommandEncoder, stamp: Stamp) => void)[] {
    const { device, pack: { plants, sh }, skip } = this, env = plants.env as Record<string, number & number[]>, d = this.frameData, back = norm(sub(view.eye, view.at)), P = filmed(view, width / height), eye = [...view.eye] as V3;
    let V = viewMatrix(eye, back);
    if (view.lens && view.focus) { const x: V3 = [V[0], V[4], V[8]], y: V3 = [V[1], V[5], V[9]]; for (let k = 0; k < 3; k++) eye[k] += x[k] * view.lens[0] + y[k] * view.lens[1]; V = viewMatrix(eye, back); P[8] -= view.lens[0] / view.focus * P[0]; P[9] -= view.lens[1] / view.focus * P[5]; }
    const still = mul(P, V), slid = [P[8], P[9]]; if (view.jitter) { P[8] += view.jitter[0] * 2 / width; P[9] += view.jitter[1] * 2 / height; }
    const VP = mul(P, V), sun = norm([plants.sun.dir[0], plants.sun.dir[2], -plants.sun.dir[1]]), row = (M: M4, r: number, k: number): number[] => { const p = [k * M[r] + M[3], k * M[4 + r] + M[7], k * M[8 + r] + M[11], k * M[12 + r] + M[15]], l = Math.hypot(p[0], p[1], p[2]); return p.map((q) => q / l); }, planes = (M: M4) => [row(M, 0, 1), row(M, 0, -1), row(M, 1, 1), row(M, 1, -1)];
    d.set(VP, 0); d.set(invert(VP), 16); d.set(this.prevViewProj, 32); this.taken = { eye, x: [V[0], V[4], V[8]].map((q) => q / P[0]), y: [V[1], V[5], V[9]].map((q) => q / P[5]), f: [0, 1, 2].map((k) => -back[k] + slid[0] * V[k * 4] / P[0] + slid[1] * V[k * 4 + 1] / P[5]), now: still, was: this.prevViewProj, time: this.time, before: this.before, onward: -dot(back, sub(eye, this.lastEye)) }; this.prevViewProj = still; d.set(still, 200); d.set([...eye, this.time], 48); d.set([...sun, Math.tan(plants.sun.angle * Math.PI / 360)], 52); d.set([...plants.sun.colour.map((c) => c * plants.sun.energy), 1], 56); d.set([width, height, 1 / width, 1 / height], 60);
    d.set([env.clear, env.fog, env.fogtop, env.fogmax], 64); d.set([...env.haze, 1], 68); d.set([...env.haze_near, 1], 72); d.set([...env.hazesun, 1], 76); sh.forEach((s, i) => d.set([...s, 0], 80 + i * 4)); d[116] = this.set.fill;
    // The sun's four slices, each a square round a point ahead of the eye. A slice is drawn again only when the eye has gone an eighth of its width, one of the far ones a frame.
    const fwd: V3 = [-back[0], -back[1], -back[2]], sv = viewMatrix([0, 0, 0], sun, Math.abs(sun[1]) > 0.99 ? [1, 0, 0] : [0, 1, 0]), stale: number[] = [];
    this.slices.forEach((q, i) => {
      const s = SIZE[i], c: V3 = [eye[0] + fwd[0] * AHEAD[i], eye[1] + Math.min(0.5, fwd[1]) * AHEAD[i] * 0.4, eye[2] + fwd[2] * AHEAD[i]];
      if (q.at && !this.redraw.includes(i) && (Math.hypot(...sub(q.at, c)) < s / 8 || (i > 1 && stale.some((k) => k > 1)))) return; q.at = c; stale.push(i);
      const step = s / SHADOW, lx = Math.round((sv[0] * c[0] + sv[4] * c[1] + sv[8] * c[2]) / step) * step, ly = Math.round((sv[1] * c[0] + sv[5] * c[1] + sv[9] * c[2]) / step) * step, lz = sv[2] * c[0] + sv[6] * c[1] + sv[10] * c[2]; q.deep = Math.max(s * 1.6, 60); const top = lz + q.deep * 0.6;
      q.matrix = mul(new Float32Array([2 / s, 0, 0, 0, 0, 2 / s, 0, 0, 0, 0, -1 / q.deep, 0, -2 * lx / s, -2 * ly / s, top / q.deep, 1]), sv); q.look = { planes: planes(q.matrix), eye, pxPerMetre: SHADOW / s, ortho: true, minPx: this.set.shadowPx, bladePx: 1, far: 1e9 }; device.queue.writeBuffer(this.depthViews, i * 256, q.matrix as Float32Array<ArrayBuffer>);
    });
    this.slices.forEach((q, i) => { d.set(q.matrix, 120 + i * 16); d[184 + i] = SIZE[i]; d[188 + i] = q.deep; }); d.set([0.84, 0.54, this.set.wind, this.before], 192); this.before = this.time; d.set([this.frameNo % 64, 2 * Math.tan(view.fov / 2) / height, 0, 0], 196); d.set([...env.cloudsun, 0], 216); d.set([...env.cloudsky, 0], 220); d.set([env.band, env.bandmix], 224); d.set(this.lamps, 228); device.queue.writeBuffer(this.frame, 0, d);
    const look: Look = { planes: planes(VP), eye, pxPerMetre: height / (2 * Math.tan(view.fov / 2)), ortho: false, minPx: this.set.minPx, bladePx: this.set.bladePx, far: 1e9 }; for (const s of this.strands) { s.data[16] = 1 / this.hairs(look, s); device.queue.writeBuffer(s.uni, 0, s.data as Float32Array<ArrayBuffer>); }
    const si = this.standIns, { ring } = this; let slice = -1; if (this.air.done !== this.lit && [4, 16, 64].includes(this.air.done)) { si.changed(); ring.changed(); } this.lit = this.air.done;
    if (this.set.ring) {
      slice = ring.plan(eye, look.pxPerMetre, Math.atan2(-back[0], back[2]), 2 * Math.atan(Math.tan(view.fov / 2) * width / height * (1 + 2 * Math.abs(view.shift?.[0] ?? 0))));
      if (slice >= 0) {
        const q = ring.take(slice, eye), [jx, jy] = JITTER[(ring.looks[slice] > 1 ? ring.looks[slice] - 1 : this.frameNo) % JITTER.length], e = this.ringData, V2 = new Float32Array([q.x[0], q.y[0], q.back[0], 0, q.x[1], q.y[1], q.back[1], 0, q.x[2], q.y[2], q.back[2], 0, -dot(q.x, eye), -dot(q.y, eye), -dot(q.back, eye), 1]), P2 = new Float32Array([2 / (q.r - q.l), 0, 0, 0, 0, 2 / (q.t - q.b), 0, 0, (q.r + q.l) / (q.r - q.l) + 2 * jx / ring.w, (q.t + q.b) / (q.t - q.b) + 2 * jy / ring.h, 0, -1, 0, 0, 0.05, 0]), M = mul(P2, V2);
        e.set(d); e.set(M, 0); e.set(invert(M), 16); e.set(M, 32); e.set(M, 200); e.set([ring.w, ring.h, 1 / ring.w, 1 / ring.h], 60); e[194] = 0; device.queue.writeBuffer(this.ringFrame, 0, e); this.ringLook = { ...look, planes: planes(M), slice: true };
      }
      ring.write(this.lastEye);
    } else ring.clear();
    this.lastEye = [...eye];
    const made = this.set.standIns && !skip.has('plants') ? si.plan(look, this.set.ring ? ring : undefined, slice) : (this.set.standIns || si.clear(), false); this.stats.slices = stale.length; Object.assign(this.stats, si.stats, ring.stats); this.frameNo++;
    if (this.kept[0]?.width !== width || this.kept[0].height !== height || this.keptDepth !== depth || this.keptRing !== ring.light) {
      if (this.kept[0]?.width !== width || this.kept[0].height !== height) { for (const t of this.kept) t.destroy(); this.kept = [...KEPT, IDS].map((format) => device.createTexture({ size: [width, height], format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING })); } this.keptDepth = depth; this.keptRing = ring.light;
      this.keptGroup = device.createBindGroup({ layout: this.layouts.last, entries: [...this.kept.slice(0, 3).map((t) => t.createView()), depth, { buffer: ring.box }, ring.light.createView(), ring.off.createView(), this.kept[3].createView()].map((resource, binding) => ({ binding, resource })) });
    }
    const kept = this.kept, open = (enc: GPUCommandEncoder, stamp: Stamp, how: GPULoadOp) => { const p = enc.beginRenderPass({ timestampWrites: stamp('things'), colorAttachments: kept.map((t) => ({ view: t.createView(), loadOp: how, storeOp: 'store' })), depthStencilAttachment: { view: depth, depthClearValue: 0, depthLoadOp: how, depthStoreOp: 'store' } }); return p; };
    const solid = (pass: GPURenderPassEncoder) => { if (!skip.has('things')) { pass.setBindGroup(0, this.groups.things0); this.drawThings(pass, look, 'kept'); } pass.setBindGroup(0, this.groups.frame); if (!skip.has('strands')) this.drawStrands(pass, look, 'pipe'); }, leafy = (pass: GPURenderPassEncoder) => { pass.setBindGroup(0, this.groups.frame); if (!skip.has('plants')) { this.drawPlants(pass, this.main, 'kept'); if (this.set.grass) this.drawNear(pass); if (this.set.standIns) si.show(pass); } };
    return [(enc, stamp) => {
    if (this.air.done < 64) for (let k = 0; k < this.set.airSteps; k++) this.air.step(enc, stamp);
    for (const i of skip.has('shadows') ? [] : stale) {
      const q = this.slices[i]; this.cull.run(enc, q.look!, q.seen, stamp);
      const pass = enc.beginRenderPass({ timestampWrites: stamp('shadow'), colorAttachments: [], depthStencilAttachment: { view: this.shadow.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 }), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } });
      pass.setBindGroup(0, this.groups.frame); pass.setBindGroup(2, this.groups.view, [i * 256]); this.drawPlants(pass, q.seen, 'depth'); this.drawThings(pass, q.look!, 'depth'); if (i < 2) this.drawStrands(pass, q.look!, 'depth'); pass.end();
    }
    }, (enc, stamp) => {
      if (made) {
        this.cull.run(enc, { ...look, fresh: true, pxPerMetre: look.pxPerMetre * si.set.fine }, this.freshSeen, stamp); const p = enc.beginRenderPass({ timestampWrites: stamp('stand-ins'), colorAttachments: si.gbuffer.map((t) => ({ view: t.createView(), loadOp: 'clear', storeOp: 'store' })), depthStencilAttachment: { view: si.depth.createView(), depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' } });
        p.setBindGroup(0, this.groups.frame); this.drawPlants(p, this.freshSeen, 'tile'); p.end(); si.light(enc, this.groups.lit);
      }
      if (slice >= 0) this.drawSlice(enc, slice, stamp);
      if (!skip.has('plants')) { const { grass } = this; if (this.set.grass) grass.begin(enc); this.cull.run(enc, { ...look, blades: this.set.grass }, this.main, stamp); if (this.set.grass) grass.expand(enc, width, stamp); } const p = open(enc, stamp, 'clear'); solid(p); if (whole) leafy(p); p.end();
    }, (enc, stamp) => { if (whole) return; const p = open(enc, stamp, 'load'); leafy(p); p.end(); }, (enc, stamp) => {
      if (this.set.grass && !skip.has('plants')) this.grass.mark(enc, kept[KEPT.length], stamp); if (skip.has('light')) return; for (let n = again.light ?? 1; n > 0; n--) { const lit = enc.beginRenderPass({ timestampWrites: stamp('light'), colorAttachments: [colour, flow].map((view) => ({ view, loadOp: 'clear', storeOp: 'store' })) }); lit.setPipeline(this.lightPipe); lit.setBindGroup(0, this.groups.lit); lit.setBindGroup(1, this.keptGroup); lit.draw(3); lit.end(); }
    }];
  }
}
