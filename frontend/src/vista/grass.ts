import type { Stamp } from './clock.ts';

/**
 * Of the grass near the eye six blades in seven stand behind others. Each blade that is drawn leaves its number in the picture, and only those that
 * could be seen in the last few pictures are drawn in the next, with an eighth of the rest in turn, to find what has come into sight.
 */
export const WORDS = 25, GROUP = 256, ROOM = 1 << 17;          // 32 blades to a word, blades to an instance, most blades of one kind of detail
const LODS = 5;
/** What the choice of plants (cull.ts) hands over: which pair of plant and cluster, how many of its blades, in what detail. */
export const NEAR = /* wgsl */ `struct Near { pair: u32, own: u32, many: f32, lod: u32 };`;

const CODE = /* wgsl */ `
${NEAR}
struct Nears { n: u32, a: u32, b: u32, c: u32, at: array<Near> };
struct Now { frame: u32, all: u32, wide: u32, one: u32 };
@group(0) @binding(0) var<uniform> N: Now;
@group(0) @binding(1) var<storage, read_write> near: Nears;
@group(0) @binding(2) var<storage, read_write> bitsNow: array<atomic<u32>>;
@group(0) @binding(3) var<storage, read> bitsPast: array<u32>;
@group(0) @binding(4) var<storage, read_write> last: array<u32>;      // when each was drawn last
@group(0) @binding(5) var<storage, read_write> list: array<u32>;
@group(0) @binding(6) var<storage, read_write> counts: array<atomic<u32>, ${LODS}>;
@group(0) @binding(7) var<storage, read_write> args: array<u32>;       // how many to expand, then the draws
const TRIS = array<u32, ${LODS}>(18u, 7u, 5u, 3u, 1u);
@compute @workgroup_size(1) fn count() { args[0] = min(near.n, 4095u); args[1] = 1u; args[2] = 1u; for (var i = 0; i < ${LODS}; i++) { atomicStore(&counts[i], 0u); } }
@compute @workgroup_size(${WORDS}) fn expand(@builtin(workgroup_id) g: vec3u, @builtin(local_invocation_index) w: u32) {
  let me = near.at[g.x]; let k = me.own * ${WORDS}u + w; let from_ = w * 32u; let most = u32(ceil(me.many)); if (from_ >= most) { return; }
  var mask = select((1u << ((most - from_) & 31u)) - 1u, 0xffffffffu, most - from_ >= 32u); let known = N.frame - last[me.own] < 16u;
  if (known && N.all == 0u) { mask &= atomicLoad(&bitsNow[k]) | bitsPast[k] | (0x01010101u << ((N.frame + me.own + w * 3u) & 7u)); }
  let n = countOneBits(mask); if (n == 0u) { return; } var at = atomicAdd(&counts[me.lod], n); let lane = me.lod * ${ROOM}u;
  for (; mask != 0u; mask &= mask - 1u) { if (at < ${ROOM}u) { list[lane + at] = (g.x << 10u) | (from_ + firstTrailingBit(mask)); } at++; }
}
@compute @workgroup_size(1) fn finish() {
  for (var i = 0u; i < min(near.n, 4095u); i++) { last[near.at[i].own] = N.frame; }
  for (var i = 0u; i < ${LODS}u; i++) { let n = min(atomicLoad(&counts[i]), ${ROOM}u); let o = 4u + i * 5u; args[o] = ${GROUP}u * TRIS[i] * 3u; args[o + 1u] = (n + ${GROUP - 1}u) / ${GROUP}u; args[o + 2u] = 0u; args[o + 3u] = 0u; args[o + 4u] = 0u; }
}
@group(1) @binding(0) var ids: texture_2d<u32>;
/** Every other point of the picture, the rest the next time. */
@compute @workgroup_size(8, 8) fn mark(@builtin(global_invocation_id) g: vec3u) {
  let at = vec2u(g.x * 2u + ((g.y + N.frame) & 1u), g.y); if (at.x >= N.wide) { return; } let id = textureLoad(ids, at, 0).r; if (id == 0u) { return; } let i = id - 1u; let k = i & 1023u; let w = near.at[i >> 10u].own * ${WORDS}u + (k >> 5u); let bit = 1u << (k & 31u);
  if ((atomicLoad(&bitsNow[w]) & bit) == 0u) { atomicOr(&bitsNow[w], bit); }
}
`;

export class Grass {
  private device: GPUDevice; near: GPUBuffer; list: GPUBuffer; counts: GPUBuffer; args: GPUBuffer; private bits: [GPUBuffer, GPUBuffer]; private uni: GPUBuffer; private group: GPUBindGroup; private pipes: Record<string, GPUComputePipeline> = {}; private go: GPUBuffer; private frame = 100; private ids?: GPUTexture; private idGroup?: GPUBindGroup; private idLayout: GPUBindGroupLayout;
  /** Draw every blade, seen or not. */
  all = false;
  constructor(device: GPUDevice, pairs: number) {
    this.device = device; const S = GPUBufferUsage.STORAGE, D = GPUBufferUsage.COPY_DST, make = (size: number, usage = S | D) => device.createBuffer({ size, usage });
    this.near = make(16 + 4096 * 16); this.list = make(LODS * ROOM * 4); this.counts = make(32); this.args = make(16 + LODS * 20, S | GPUBufferUsage.INDIRECT | GPUBufferUsage.COPY_SRC); this.bits = [make(pairs * WORDS * 4, S | D | GPUBufferUsage.COPY_SRC), make(pairs * WORDS * 4)]; this.uni = make(16, GPUBufferUsage.UNIFORM | D); const last = make(pairs * 4); this.go = make(16, GPUBufferUsage.INDIRECT | D);
    const C = GPUShaderStage.COMPUTE, layout = device.createBindGroupLayout({ entries: ['uniform', 'storage', 'storage', 'read-only-storage', 'storage', 'storage', 'storage', 'storage'].map((type, binding) => ({ binding, visibility: C, buffer: { type: type as GPUBufferBindingType } })) }); this.idLayout = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: C, texture: { sampleType: 'uint' } }] });
    this.group = device.createBindGroup({ layout, entries: [this.uni, this.near, this.bits[0], this.bits[1], last, this.list, this.counts, this.args].map((buffer, binding) => ({ binding, resource: { buffer } })) }); const module = device.createShaderModule({ code: CODE });
    for (const entryPoint of ['count', 'expand', 'finish', 'mark']) this.pipes[entryPoint] = device.createComputePipeline({ layout: device.createPipelineLayout({ bindGroupLayouts: entryPoint === 'mark' ? [layout, this.idLayout] : [layout] }), compute: { module, entryPoint } });
  }
  /** Before the choice of plants, which fills the list of what is near. */
  begin(enc: GPUCommandEncoder) { enc.clearBuffer(this.near, 0, 16); }
  /** After it: which blades of those to draw. */
  expand(enc: GPUCommandEncoder, width: number, stamp: Stamp) {
    this.frame++; this.device.queue.writeBuffer(this.uni, 0, new Uint32Array([this.frame, this.all ? 1 : 0, width, 0])); if (this.frame % 6 === 0) { enc.copyBufferToBuffer(this.bits[0], 0, this.bits[1], 0, this.bits[0].size); enc.clearBuffer(this.bits[0]); }
    const run = (name: string, go: (p: GPUComputePassEncoder) => void) => { const p = enc.beginComputePass({ timestampWrites: stamp('grass') }); p.setPipeline(this.pipes[name]); p.setBindGroup(0, this.group); go(p); p.end(); }; run('count', (p) => p.dispatchWorkgroups(1)); enc.copyBufferToBuffer(this.args, 0, this.go, 0, 12); run('expand', (p) => p.dispatchWorkgroupsIndirect(this.go, 0)); run('finish', (p) => p.dispatchWorkgroups(1));
  }
  /** After the picture: which of them it shows. */
  mark(enc: GPUCommandEncoder, ids: GPUTexture, stamp: Stamp) {
    if (this.ids !== ids) { this.ids = ids; this.idGroup = this.device.createBindGroup({ layout: this.idLayout, entries: [{ binding: 0, resource: ids.createView() }] }); }
    const p = enc.beginComputePass({ timestampWrites: stamp('grass') }); p.setPipeline(this.pipes.mark); p.setBindGroup(0, this.group); p.setBindGroup(1, this.idGroup!); p.dispatchWorkgroups(Math.ceil(ids.width / 16), Math.ceil(ids.height / 8)); p.end();
  }
}
