import type { Stamp } from './clock.ts';
import { NEAR } from './grass.ts';

/** What a camera, or the sun, sees: four planes, the eye and its points a metre, and how small a leaf may get before fewer, larger ones stand for it. */
export type Look = { planes: number[][]; eye: number[]; pxPerMetre: number; ortho: boolean; fresh?: boolean; slice?: boolean; blades?: boolean; minPx: number; bladePx: number; far: number };
/** Leaves with the same number of points are drawn together, in draws of so many. */
export type Topology = { elements: number; tris: number };
export const PARTS = [1, 0.75, 0.5, 0.375, 0.25, 0.1875, 0.125, 0.0625, 0.03125, 0.015625];

const CODE = /* wgsl */ `
struct Look { planes: array<vec4f, 4>, eye: vec4f, least: vec4f, more: vec4f };     // eye and points a metre | 1 flat, 2 only what gets a new stand-in, 3 only what is in the slice of the ring being drawn | least points, least points across a blade, how far
struct Lists { topo: array<vec4u, 32>, shape: array<vec4u, 64>, n: vec4u };   // elements tris | its points, when small, when tiny | pairs, topologies, first blade topology
struct Instance { r0: vec4f, r1: vec4f, r2: vec4f, info: vec4f };
struct Cluster { a: vec4f, b: vec4f, c: vec4f };
@group(0) @binding(0) var<uniform> L: Look;
@group(0) @binding(1) var<uniform> Q: Lists;
@group(0) @binding(2) var<storage, read> instances: array<Instance>;
@group(0) @binding(3) var<storage, read> clusters: array<Cluster>;
@group(0) @binding(4) var<storage, read> kinds: array<vec4f>;        // for each asset: reach, size of its leaves, which coarser versions it has
@group(0) @binding(5) var<storage, read> pairs: array<u32>;          // instance | cluster << 16
@group(0) @binding(6) var<storage, read_write> picked: array<vec2u>; // bin + 1 and what flag, how many
@group(0) @binding(7) var<storage, read_write> bins: array<atomic<u32>>;
@group(0) @binding(8) var<storage, read> state: array<u32>;          // of each plant: 1 when a stand-in is there for it, and which one if that is drawn now (standins.ts); top bit: in the slice of the ring being drawn
${NEAR}
struct Nears { n: atomic<u32>, a: u32, b: u32, c: u32, at: array<Near> };
@group(0) @binding(9) var<storage, read_write> near: Nears;        // the grass that is chosen blade by blade (grass.ts)
const PARTS = ${PARTS.length}u;
const PART = array<f32, PARTS>(${PARTS.join(', ')});
fn outside(p: vec3f, r: f32) -> bool { for (var i = 0; i < 4; i++) { if (dot(L.planes[i].xyz, p) + L.planes[i].w < -r) { return true; } } return false; }
@compute @workgroup_size(64) fn pick(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= Q.n.x) { return; } picked[g.x] = vec2u(0u); let pair = pairs[g.x]; let I = instances[pair & 0xffffu]; let k = kinds[u32(I.info.x)]; let at = vec3f(I.r0.w, I.r1.w, I.r2.w); let scale = length(vec3f(I.r0.x, I.r1.x, I.r2.x)); let reach = k.x * scale * 1.1; let flat_ = L.least.x == 1.; let fresh = L.least.x == 2.; let sliced = L.least.x == 3.; let st = state[pair & 0xffffu];
  if (sliced) { if ((st >> 31u) == 0u) { return; } } else if (!flat_ && select((st & 1u) != 0u, (st & 0x7fffffffu) < 2u, fresh)) { return; }
  if (!fresh && outside(at, reach)) { return; } let d0 = select(max(length(at - L.eye.xyz) - reach, .3), 1., flat_); if (d0 > L.least.w) { return; }
  // the whole plant is drawn in one of its versions
  let c = clusters[pair >> 16u]; let s = k.y * scale * L.eye.w / d0 / L.least.y; var level = 0.; if (s * s < 1. / 64. && k.w > 0.) { level = 2.; } else if (s * s < 1. / 8. && k.z > 0.) { level = 1.; } if (c.c.z != level) { return; }
  let q = vec4f(c.a.w, c.b.xy, 1.); let p = vec3f(dot(I.r0, q), dot(I.r1, q), dot(I.r2, q)); let r = c.b.z * scale * 1.05; if (!fresh && outside(p, r)) { return; }
  let d = select(max(length(p - L.eye.xyz) - r * .5, .25), 1., flat_); let px = c.b.w * scale * L.eye.w / d; let count = c.a.z; var keep: f32; var topo: u32; var small = 0u;
  if (c.a.x == 1.) { keep = min(1., .0045 * scale * L.eye.w / d / L.least.z); topo = Q.n.z + select(select(select(select(4u, 3u, px > 7.), 2u, px > 20.), 1u, px > 44.), 0u, px > 90.); }
  else { let w = px / (2. * L.least.y); keep = min(1., w * w); let h = Q.shape[u32(c.c.y)]; small = select(select(0u, 1u, px < 13. && h.x != h.y), 2u, px < 5. && h.x != h.z); topo = h[small]; }
  let m = max(min(count, 3.), count * keep); if (c.a.x == 1. && L.more.x > .5) { let at = atomicAdd(&near.n, 1u); if (at < 4095u) { near.at[at] = Near(pair, g.x, m, topo - Q.n.z); } return; } var part = 0u; while (part < PARTS - 1u && m <= floor(f32(Q.topo[topo].x) * PART[part + 1u])) { part++; }
  let bin = topo * PARTS + part; picked[g.x] = vec2u((bin + 1u) | (small << 16u), bitcast<u32>(m)); atomicAdd(&bins[bin], 1u);
}
@group(1) @binding(0) var<storage, read_write> offsets: array<u32>;
@group(1) @binding(1) var<storage, read_write> args: array<u32>;
@compute @workgroup_size(1) fn lay() {
  var sum = 0u; for (var t = 0u; t < Q.n.y; t++) { for (var p = 0u; p < PARTS; p++) { let b = t * PARTS + p; let n = atomicLoad(&bins[b]); offsets[b] = sum; args[b * 5u] = u32(floor(f32(Q.topo[t].x) * PART[p])) * Q.topo[t].y * 3u; args[b * 5u + 1u] = n; args[b * 5u + 2u] = 0u; args[b * 5u + 3u] = 0u; args[b * 5u + 4u] = 0u; sum += n; atomicStore(&bins[b], 0u); } }
}
@group(1) @binding(2) var<storage, read_write> seen: array<vec2u>;
@compute @workgroup_size(64) fn file(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= Q.n.x) { return; } let k = picked[g.x]; if (k.x == 0u) { return; } let bin = (k.x & 0xffffu) - 1u; let at = offsets[bin] + atomicAdd(&bins[bin], 1u); seen[at] = vec2u(pairs[g.x] | ((k.x >> 16u) << 30u), k.y);
}
@compute @workgroup_size(64) fn wipe(@builtin(global_invocation_id) g: vec3u) { if (g.x < arrayLength(&bins)) { atomicStore(&bins[g.x], 0u); } }
`;

/** The lists one look ends in: what it sees by bin, where each bin starts, and the draws. */
export type Seen = { look: GPUBuffer; seen: GPUBuffer; offsets: GPUBuffer; args: GPUBuffer; back?: number[] };

export class Cull {
  private device: GPUDevice; private pipes: Record<string, GPUComputePipeline> = {}; private lists: GPUBuffer; private picked: GPUBuffer; private bins: GPUBuffer; private shared: Record<string, GPUBuffer>; private n: number; private groups = new Map<Seen, Record<string, GPUBindGroup>>(); count: number;
  constructor(device: GPUDevice, shared: { instances: GPUBuffer; clusters: GPUBuffer; kinds: GPUBuffer; state: GPUBuffer; near: GPUBuffer }, pairs: Uint32Array<ArrayBuffer>, topologies: Topology[], shapes: [number, number, number][], firstBlade: number) {
    this.device = device; this.n = pairs.length; this.count = topologies.length * PARTS.length; const S = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, make = (size: number, usage = S) => device.createBuffer({ size, usage });
    const p = make(pairs.byteLength); device.queue.writeBuffer(p, 0, pairs); this.shared = { ...shared, pairs: p }; this.picked = make(this.n * 8); this.bins = make(this.count * 4);
    const l = new Uint32Array(32 * 4 + 64 * 4 + 4); topologies.forEach((t, i) => l.set([t.elements, t.tris], i * 4)); shapes.forEach((s, i) => l.set(s, 128 + i * 4)); l.set([this.n, topologies.length, firstBlade], 384); this.lists = make(l.byteLength, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST); device.queue.writeBuffer(this.lists, 0, l);
    const module = device.createShaderModule({ code: CODE }); for (const entryPoint of ['pick', 'lay', 'file', 'wipe']) this.pipes[entryPoint] = device.createComputePipeline({ layout: 'auto', compute: { module, entryPoint } });
  }
  make(): Seen { const S = GPUBufferUsage.STORAGE, d = this.device; return { look: d.createBuffer({ size: 112, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }), seen: d.createBuffer({ size: this.n * 8, usage: S }), offsets: d.createBuffer({ size: this.count * 4, usage: S }), args: d.createBuffer({ size: this.count * 20, usage: S | GPUBufferUsage.INDIRECT | GPUBufferUsage.COPY_SRC }) }; }
  run(enc: GPUCommandEncoder, look: Look, into: Seen, stamp: Stamp = () => undefined) {
    this.device.queue.writeBuffer(into.look, 0, new Float32Array([...look.planes.flat(), ...look.eye.slice(0, 3), look.pxPerMetre, look.ortho ? 1 : look.fresh ? 2 : look.slice ? 3 : 0, look.minPx, look.bladePx, look.far, look.blades ? 1 : 0, 0, 0, 0]));
    let g = this.groups.get(into);
    if (!g) {
      const { instances, clusters, kinds, pairs, state, near } = this.shared, bind = (name: string, group: number, e: [number, GPUBuffer][]) => this.device.createBindGroup({ layout: this.pipes[name].getBindGroupLayout(group), entries: e.map(([binding, buffer]) => ({ binding, resource: { buffer } })) });
      g = { wipe: bind('wipe', 0, [[7, this.bins]]), pick: bind('pick', 0, [[0, into.look], [1, this.lists], [2, instances], [3, clusters], [4, kinds], [5, pairs], [6, this.picked], [7, this.bins], [8, state], [9, near]]), lay0: bind('lay', 0, [[1, this.lists], [7, this.bins]]), lay1: bind('lay', 1, [[0, into.offsets], [1, into.args]]), file0: bind('file', 0, [[1, this.lists], [5, pairs], [6, this.picked], [7, this.bins]]), file1: bind('file', 1, [[0, into.offsets], [2, into.seen]]) }; this.groups.set(into, g);
    }
    const pass = enc.beginComputePass({ timestampWrites: stamp('cull') }), go = (name: string, n: number, ...q: GPUBindGroup[]) => { pass.setPipeline(this.pipes[name]); q.forEach((b, i) => pass.setBindGroup(i, b)); pass.dispatchWorkgroups(n); }, many = Math.ceil(this.n / 64);
    go('wipe', Math.ceil(this.count / 64), g.wipe); go('pick', many, g.pick); go('lay', 1, g.lay0, g.lay1); go('file', many, g.file0, g.file1); pass.end();
  }
}
