// The grass round the eye, blade by blade. Tufts that grew in Blender, some hundreds of blades each, stand on the land where
// the cover map says grass grows. The card itself chooses them: which tufts are in view, how many blades each needs at its
// distance, and of those only the blades that the last pictures showed, with an eighth of the hidden ones in turn. So a square
// metre may hold ten thousand blades, and what is drawn is what is seen. They are drawn into two small pictures of their
// own, colour and lie, before the world is; the world's own pass then lights them once a pixel (swardMaterial.ts).
import * as THREE from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { coverMap } from '../coverMap.js';
import { wind } from '../wind.ts';
import { CELL, CHOOSE, EXPAND, FRAME_FLOATS, LODS, MOST, ROOM, SIDE, SLOTS, WORDS, drawShader } from './swardShaders.ts';
import tuftsUrl from './tufts.bin?url';

const _m = new THREE.Matrix4(), _frustum = new THREE.Frustum(), _size = new THREE.Vector2();
type Backend = { device: GPUDevice; get(t: object): { texture: GPUTexture } };
const S = 0x80, D = 0x8, U = 0x40, INDIRECT = 0x100, SRC = 0x4, INDEX = 0x10; // GPUBufferUsage, which a page without WebGPU does not have

export class Sward {
  /** Colour and how much sun a blade lets through; its lie, how high up the tuft and how tall that is; and how far off. */
  readonly target = Object.assign(new THREE.RenderTarget(4, 4, { count: 2, format: THREE.RGBAFormat, type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false, depthTexture: new THREE.DepthTexture(4, 4, THREE.FloatType) }), { name: 'sward' });
  /** Who presses the grass (render/GroundCover.jsx). */
  bodies: THREE.Vector4[] = [];
  /** Where it ends, metres; the least a blade may cover, in points; and whether every blade is drawn, seen or not. */
  set = { reach: 21, least: 1, all: false };
  private table: Uint32Array<ArrayBuffer> | null = null;
  private kit: ReturnType<Sward['make']> | null = null;
  private data = new Float32Array(FRAME_FLOATS);
  private whole = new Int32Array(this.data.buffer);
  private frame = 100;
  private ids: GPUTexture | null = null;
  private marks: { key: GPUTexture; group: GPUBindGroup } | null = null;
  private maps: { key: GPUTexture; group: GPUBindGroup } | null = null;
  /** The tufts are here and it draws. */
  ready = false;

  async load() { this.table = new Uint32Array(await (await fetch(tuftsUrl)).arrayBuffer()); }

  private make(device: GPUDevice, table: Uint32Array<ArrayBuffer>) {
    const buffer = (label: string, size: number, usage = S | D) => device.createBuffer({ label, size, usage }), shader = (code: string) => device.createShaderModule({ code });
    const b = { frame: buffer('sward frame', FRAME_FLOATS * 4, U | D), near: buffer('tufts in sight', 16 + MOST * 64), tufts: buffer('tufts', table.byteLength), now: buffer('blades seen', SLOTS * WORDS * 4, S | D | SRC), past: buffer('blades seen before', SLOTS * WORDS * 4), last: buffer('when each tuft was drawn', SLOTS * 4), list: buffer('blades', LODS.length * ROOM * 4), counts: buffer('how many blades', 32), args: buffer('sward draws', 16 + LODS.length * 20, S | INDIRECT | SRC), go: buffer('how many tufts', 16, INDIRECT | D) };
    device.queue.writeBuffer(b.tufts, 0, table);
    const C = 4, V = 1, FR = 2, kinds = (types: GPUBufferBindingType[], visibility: number) => types.map((type, binding) => ({ binding, visibility, buffer: { type } }));
    const layouts = { choose: device.createBindGroupLayout({ entries: [...kinds(['uniform', 'storage', 'read-only-storage'], C), ...(['unfilterable-float', 'float', 'float', 'float'] as const).map((sampleType, i) => ({ binding: 3 + i, visibility: C, texture: { sampleType } })), { binding: 7, visibility: C, sampler: {} }] }), blades: device.createBindGroupLayout({ entries: kinds(['uniform', 'storage', 'storage', 'read-only-storage', 'storage', 'storage', 'storage', 'storage'], C) }), marks: device.createBindGroupLayout({ entries: (['uint', 'depth', 'depth'] as const).map((sampleType, binding) => ({ binding, visibility: C, texture: { sampleType } })) }), draw: device.createBindGroupLayout({ entries: kinds(['uniform', 'read-only-storage', 'read-only-storage', 'read-only-storage', 'read-only-storage'], V | FR) }) };
    const layout = (...bindGroupLayouts: GPUBindGroupLayout[]) => device.createPipelineLayout({ bindGroupLayouts }), expand = shader(EXPAND), step = (entryPoint: string, ...l: GPUBindGroupLayout[]) => device.createComputePipeline({ layout: layout(...l), compute: { module: expand, entryPoint } });
    const draws = LODS.map(([rows, across], lod) => {
      const module = shader(drawShader(lod)), tip = rows * across, one: number[] = []; for (let r = 0; r < rows - 1; r++) for (let k = 0; k < across - 1; k++) { const a = r * across + k, c = a + across; one.push(a, a + 1, c + 1, a, c + 1, c); } for (let k = 0; k < across - 1; k++) { const a = (rows - 1) * across + k; one.push(a, a + 1, tip); }
      const index = new Uint16Array(one.length * 256); for (let i = 0; i < 256; i++) for (let j = 0; j < one.length; j++) index[i * one.length + j] = i * (tip + 1) + one[j]; const indices = buffer('blades of a draw', Math.ceil(index.byteLength / 4) * 4, INDEX | D); device.queue.writeBuffer(indices, 0, index, 0, index.length & ~1);
      return { indices, pipe: device.createRenderPipeline({ layout: layout(layouts.draw), vertex: { module, entryPoint: 'vs' }, fragment: { module, entryPoint: 'told', targets: [{ format: 'rgba8unorm' }, { format: 'rgba8unorm' }, { format: 'r32uint' }] }, primitive: { topology: 'triangle-list', cullMode: 'none' }, depthStencil: { format: 'depth32float', depthCompare: 'less', depthWriteEnabled: true } }) };
    });
    const bind = (l: GPUBindGroupLayout, ...r: GPUBuffer[]) => device.createBindGroup({ layout: l, entries: r.map((q, binding) => ({ binding, resource: { buffer: q } })) });
    return { device, b, layouts, draws, smooth: device.createSampler({ addressModeU: 'repeat', addressModeV: 'repeat', magFilter: 'linear', minFilter: 'linear' }), choose: device.createComputePipeline({ layout: layout(layouts.choose), compute: { module: shader(CHOOSE) } }), count: step('count', layouts.blades), expand: step('expand', layouts.blades), finish: step('finish', layouts.blades), mark: step('mark', layouts.blades, layouts.marks), blades: bind(layouts.blades, b.frame, b.near, b.now, b.past, b.last, b.list, b.counts, b.args), draw: bind(layouts.draw, b.frame, b.near, b.tufts, b.list, b.counts) };
  }

  /** One picture of it, as `camera` sees it, at the size of `world`: the target that the world is about to be drawn to, which still holds the last one. */
  update(renderer: WebGPURenderer, camera: THREE.PerspectiveCamera, world: THREE.RenderTarget | null) {
    if (!this.table) return; const backend = renderer.backend as unknown as Backend, { device } = backend, kit = this.kit ??= this.make(device, this.table), { b } = kit, { data, whole, set } = this;
    if (world) _size.set(world.width, world.height); else renderer.getDrawingBufferSize(_size); const w = _size.x, h = _size.y;
    if (!this.ids || this.target.width !== w || this.target.height !== h) { this.target.setSize(w, h); renderer.initRenderTarget(this.target); this.ids?.destroy(); this.ids = device.createTexture({ label: 'which blade', size: [w, h], format: 'r32uint', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING }); this.marks = null; }
    const [colour, lie] = this.target.textures.map((t) => backend.get(t).texture), depth = backend.get(this.target.depthTexture!).texture, eye = camera.matrixWorld.elements;
    _m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).toArray(data, 0); _frustum.setFromProjectionMatrix(_m, camera.coordinateSystem, camera.reversedDepth);
    data.set([eye[12], eye[13], eye[14], h / 2 * camera.projectionMatrix.elements[5]], 16); for (let i = 0; i < 4; i++) { const p = _frustum.planes[i]; data.set([p.normal.x, p.normal.y, p.normal.z, p.constant], 20 + i * 4); }
    data.set([set.least, set.reach, wind.time, wind.strength, w, h, 0, 0], 36); whole.set([Math.floor(eye[12] / CELL) - SIDE / 2, Math.floor(eye[14] / CELL) - SIDE / 2, ++this.frame, set.all ? 1 : 0], 44); this.bodies.forEach((q, i) => q.toArray(data, 52 + i * 4)); device.queue.writeBuffer(b.frame, 0, data);
    const enc = device.createCommandEncoder({ label: 'sward' }), run = (pipe: GPUComputePipeline, x: number, y = 1, z = 1, ...g: GPUBindGroup[]) => { const p = enc.beginComputePass(); p.setPipeline(pipe); g.forEach((q, i) => p.setBindGroup(i, q)); p.dispatchWorkgroups(x, y, z); p.end(); };
    // what the last picture showed of it, while that picture is still there
    const before = world?.depthTexture && backend.get(world.depthTexture).texture;
    if (before && this.ready) { if (this.marks?.key !== before) this.marks = { key: before, group: device.createBindGroup({ layout: kit.layouts.marks, entries: [this.ids.createView(), depth.createView(), before.createView({ aspect: 'depth-only' })].map((resource, binding) => ({ binding, resource })) }) }; run(kit.mark, Math.ceil(w / 16), Math.ceil(h / 8), 1, kit.blades, this.marks.group); }
    if (this.frame % 6 === 0) { enc.copyBufferToBuffer(b.now, 0, b.past, 0, b.now.size); enc.clearBuffer(b.now); }
    enc.clearBuffer(b.near, 0, 16); const maps = (['height', 'shape', 'tip', 'root'] as const).map((k) => { const t = (coverMap.textures as Record<string, THREE.Texture>)[k]; renderer.initTexture(t); return backend.get(t).texture; });
    if (this.maps?.key !== maps[0]) this.maps = { key: maps[0], group: device.createBindGroup({ layout: kit.layouts.choose, entries: [{ buffer: b.frame }, { buffer: b.near }, { buffer: b.tufts }, ...maps.map((t) => t.createView()), kit.smooth].map((resource, binding) => ({ binding, resource })) }) };
    run(kit.choose, SIDE / 8, SIDE / 8, 1, this.maps.group); run(kit.count, 1, 1, 1, kit.blades); enc.copyBufferToBuffer(b.args, 0, b.go, 0, 12); { const p = enc.beginComputePass(); p.setPipeline(kit.expand); p.setBindGroup(0, kit.blades); p.dispatchWorkgroupsIndirect(b.go, 0); p.end(); } run(kit.finish, 1, 1, 1, kit.blades);
    const pass = enc.beginRenderPass({ label: 'sward', colorAttachments: [colour, lie, this.ids].map((t) => ({ view: t.createView(), clearValue: [0, 0, 0, 0], loadOp: 'clear' as const, storeOp: 'store' as const })), depthStencilAttachment: { view: depth.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } });
    pass.setBindGroup(0, kit.draw); kit.draws.forEach(({ pipe, indices }, i) => { pass.setPipeline(pipe); pass.setIndexBuffer(indices, 'uint16'); pass.drawIndexedIndirect(b.args, 16 + i * 20); }); pass.end(); device.queue.submit([enc.finish()]); this.ready = true;
  }

  dispose() { if (this.kit) for (const q of [...Object.values(this.kit.b), ...this.kit.draws.map((d) => d.indices)]) q.destroy(); this.ids?.destroy(); this.target.dispose(); this.kit = null; this.ids = null; this.marks = this.maps = null; this.ready = false; }
}
