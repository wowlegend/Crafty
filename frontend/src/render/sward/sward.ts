// The grass round the eye, blade by blade. Tufts that grew in Blender, some hundreds of blades each, stand on the land where
// the cover map says grass grows. The card itself chooses them: which tufts are in view, how many blades each needs at its
// distance, and of those only the blades that the last pictures showed, with an eighth of the hidden ones in turn. So a square
// metre may hold ten thousand blades, and what is drawn is what is seen. They are drawn into two small pictures of their
// own, colour and lie, before the world is; the world's own pass then lights them once a pixel (swardMaterial.ts).
import * as THREE from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { coverMap } from '../coverMap.ts';
import { wind } from '../wind.ts';
import { carriedTrees } from '../trees/carriedTrees.ts';
import { crowns, TWIG_ROOM } from './crowns.ts';
import { firstTime } from './firstTime.ts';
import { lawLook } from '../lawLook.ts';
import { LEAVES, TREES, TREE_WORDS, TWIGS, TWIGS_SHADER, leafShader } from './leafShaders.ts';
import { TWIG_WORDS } from './twigs.ts';
import { BLAST, CARRIED_WENT, HERO, CELL, CHOOSE, FRAME_FLOATS, GRASS, PAST, SIDE, TREAD, WAS, drawShader, expandShader, markShader, type Kind } from './swardShaders.ts';
import { SMALL } from '../small.ts';
import { skyFrameRef } from '../mood.ts';
import { askAgain } from '../../utils/askAgain.ts';
import { turn } from '../../utils/turns.ts';
import { sightline } from '../seeThrough.ts';
import tuftsUrl from './tufts.bin?url';

const _m = new THREE.Matrix4(), _frustum = new THREE.Frustum(), _size = new THREE.Vector2(), _hero = new THREE.Vector3();
type Backend = { device: GPUDevice; get(t: object): { texture: GPUTexture } };
const S = 0x80, D = 0x8, U = 0x40, INDIRECT = 0x100, INDEX = 0x10; // GPUBufferUsage, which a page without WebGPU does not have

/** How far the tufts stand close, how far the wider ones reach beyond, the least points a blade covers, by tier (quality.ts), and how much of the sky gets in among the blades and leaves: where no pass darkens the
 *  hollows (ambientLight.ts) a meadow was a quarter brighter than on a laptop, and at noon a neon yellow. */
export const SWARD_TIERS = { low: { reach: 11, end: 30, least: 1.9, open: 0.72 }, med: { reach: 16, end: 44, least: 1.45, open: 0.72 }, high: { ...(SMALL ? { reach: 16, end: 44 } : { reach: 21, end: 62 }), least: 1.35, open: 1 } };

/** Which fields a draw takes: all, or for the price of a part of it only the leaves, none, or all with no point of theirs filled in. */
const DRAWS: Record<'draw' | 'empty' | 'points' | 'leaves', [number, number]> = { draw: [0, 2], empty: [0, 0], points: [0, 2], leaves: [1, 2] };

/** The pictures it is watched for: the first has no last one to look at, and what reads that comes with the second. One more at every new size of the screen. */
export const FIRST = 3;

export class Sward {
  /** Colour and how much sun a blade lets through; its lie, how high up the tuft and how tall that is; how far it went on the screen since the last picture;
   *  and how far off. */
  readonly target = new THREE.RenderTarget(4, 4, { count: 3, format: THREE.RGBAFormat, type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false, depthTexture: new THREE.DepthTexture(4, 4, THREE.FloatType) });
  constructor() { this.target.textures[2].format = THREE.RGFormat; }
  /** Who presses the grass (render/GroundCover.tsx). */
  bodies: THREE.Vector4[] = [];
  /** Where its fields end, metres; the least a blade may cover, in points; and whether every blade is drawn, seen or not. */
  set = { ...SWARD_TIERS.high, all: false };
  /** scripts/perf/play-perf.mjs does a part many times over, to price it. */
  times = { choose: 1, draw: 1, mark: 1, empty: 1, points: 1, leaves: 1 };
  private kit: Awaited<ReturnType<Sward['make']>> | null = null;
  /** Counts what was asked for and what was given up: an answer to an older question is thrown away. */
  private turn = 0;
  private data = new Float32Array(FRAME_FLOATS);
  private whole = new Int32Array(this.data.buffer);
  private frame = 100;
  private book = 0;
  private past = new Float32Array(16);
  private none: GPUTexture | null = null;
  private depths: { key: GPUTexture; group: GPUBindGroup } | null = null;
  private told = false;
  private ids: GPUTexture | null = null;
  private marks: { key: GPUTexture; group: GPUBindGroup } | null = null;
  private maps: { key: GPUTexture; group: GPUBindGroup } | null = null;
  /** The tufts are here and it draws. */
  ready = false;
  /** Its first pictures the card drew without complaint. Until then nobody takes the plain grass away, and at a complaint it stops for good and says so to `broke`. */
  clean = 0;
  broke: (() => void) | null = null;
  private watched = 0;

  /** Everything it draws with, off the page: a frame of play never waits for it. */
  async load(device: GPUDevice) {
    const turn = ++this.turn;
    firstTime.begins(); // the lists and programs are the most that is asked of the card at once
    void device.lost.then(() => firstTime.lost()); // whatever the reason given: Safari says `destroyed` of one it took back
    const table = new Uint32Array(await askAgain(async () => {
      const answer = await fetch(tuftsUrl);
      if (!answer.ok) throw new Error(`the tufts: ${answer.status}`);
      return answer.arrayBuffer();
    }));
    const made: GPUBuffer[] = [];
    try {
      const kit = await this.make(device, table, made);
      if (turn !== this.turn) this.drop(kit); else this.kit = kit;
    } catch (e) { this.drop({ made }); if (turn === this.turn) firstTime.lost(); throw e; } // it will not build them the next time either
  }

  private async make(device: GPUDevice, table: Uint32Array<ArrayBuffer>, made: GPUBuffer[]) {
    const buffer = (label: string, size: number, usage = S | D) => { const b = device.createBuffer({ label, size, usage }); made.push(b); return b; }, shader = (code: string) => device.createShaderModule({ code });
    const frame = buffer('sward frame', FRAME_FLOATS * 4, U | D), tufts = buffer('tufts', table.byteLength), twigs = buffer('twigs', TWIG_ROOM * TWIG_WORDS * 4), trees = buffer('trees near', TREES * TREE_WORDS * 4);
    device.queue.writeBuffer(tufts, 0, table);
    const C = 4, V = 1, FR = 2, kinds = (types: (GPUBufferBindingType | null)[], visibility: number) => types.flatMap((type, binding) => (type ? [{ binding, visibility, buffer: { type } }] : []));
    const layouts = { choose: device.createBindGroupLayout({ entries: [...kinds(['uniform', 'storage', 'read-only-storage'], C), ...(['unfilterable-float', 'float', 'float', 'float', 'float'] as const).map((sampleType, i) => ({ binding: 3 + i, visibility: C, texture: { sampleType } })), { binding: 8, visibility: C, sampler: {} }] }), trees: device.createBindGroupLayout({ entries: kinds(['uniform', 'storage', 'read-only-storage', 'read-only-storage'], C) }), count: device.createBindGroupLayout({ entries: kinds([null, 'storage', null, null, null, null, 'storage', null, null, 'storage'], C) }), pieces: device.createBindGroupLayout({ entries: kinds(['uniform', 'storage', 'storage', 'read-only-storage', 'storage', 'storage', 'storage', null, 'read-only-storage'], C) }), finish: device.createBindGroupLayout({ entries: kinds(['uniform', 'storage', null, null, 'storage', null, 'storage', 'storage'], C) }), before: device.createBindGroupLayout({ entries: [{ binding: 0, visibility: C, texture: { sampleType: 'depth' } }] }), marks: device.createBindGroupLayout({ entries: (['uint', 'depth', 'depth'] as const).map((sampleType, binding) => ({ binding, visibility: C, texture: { sampleType } })) }), seen: device.createBindGroupLayout({ entries: kinds(['uniform', 'read-only-storage', 'storage', 'read-only-storage', 'storage'], C) }), draw: device.createBindGroupLayout({ entries: kinds(['uniform', 'read-only-storage', 'read-only-storage', 'read-only-storage', 'read-only-storage'], V | FR) }) };
    const layout = (...bindGroupLayouts: GPUBindGroupLayout[]) => device.createPipelineLayout({ bindGroupLayouts }), bind = (l: GPUBindGroupLayout, ...r: (GPUBuffer | null)[]) => device.createBindGroup({ layout: l, entries: r.flatMap((q, binding) => (q ? [{ binding, resource: { buffer: q } }] : [])) });
    /** All that one kind of piece is chosen, remembered and drawn with. */
    const field = async (name: string, kind: Kind, table: GPUBuffer, code: (lod: number) => string) => {
      const { most, slots, words, room, lods } = kind, b = { near: buffer(`${name} in sight`, 16 + most * 80), seen: [0, 1].map((i) => buffer(`${name} seen ${i}`, slots * words * 4)), last: buffer(`${name} last drawn`, slots * 4), list: buffer(`${name} pieces`, lods.length * room * 4), counts: buffer(`${name} counts`, 32), args: buffer(`${name} draws`, lods.length * 20, S | INDIRECT), go: buffer(`${name} bunches`, 32, S | INDIRECT) };
      const expand = shader(expandShader(kind)), step = (entryPoint: string, ...l: GPUBindGroupLayout[]) => device.createComputePipelineAsync({ layout: layout(...l), compute: { module: expand, entryPoint } });
      const draw = async ([rows, across]: (typeof lods)[number], lod: number) => {
        const module = shader(code(lod)), tip = rows * across, one: number[] = []; for (let r = 0; r < rows - 1; r++) for (let k = 0; k < across - 1; k++) { const a = r * across + k, c = a + across; one.push(a, a + 1, c + 1, a, c + 1, c); } for (let k = 0; k < across - 1; k++) { const a = (rows - 1) * across + k; one.push(a, a + 1, tip); }
        const index = new Uint16Array(one.length * 256); for (let i = 0; i < 256; i++) for (let j = 0; j < one.length; j++) index[i * one.length + j] = i * (tip + 1) + one[j]; const indices = buffer(`${name} of a draw`, Math.ceil(index.byteLength / 4) * 4, INDEX | D); device.queue.writeBuffer(indices, 0, index, 0, index.length & ~1);
        return { indices, pipe: await device.createRenderPipelineAsync({ layout: layout(layouts.draw), vertex: { module, entryPoint: 'vs' }, fragment: { module, entryPoint: 'told', targets: [{ format: 'rgba8unorm' }, { format: 'rgba8unorm' }, { format: 'r32uint' }, { format: 'rg8unorm' }] }, primitive: { topology: 'triangle-list', cullMode: 'none' }, depthStencil: { format: 'depth32float', depthCompare: 'less', depthWriteEnabled: true } }) };
      };
      const [count, expandAll, finish] = await Promise.all([step('count', layouts.count), step('expand', layouts.pieces, layouts.before), step('finish', layouts.finish)]);
      const drawn: Awaited<ReturnType<typeof draw>>[] = [];
      for (const [lod, shape] of lods.entries()) drawn.push(await draw(shape, lod)); // all at once they left the people's own program no core
      return { b, draws: drawn, count, expand: expandAll, finish, counting: bind(layouts.count, null, b.near, null, null, null, null, b.counts, null, null, b.go), pieces: [0, 1].map((i) => bind(layouts.pieces, frame, b.near, b.seen[i], b.seen[1 - i], b.last, b.list, b.counts, null, table)), finishing: bind(layouts.finish, frame, b.near, null, null, b.last, null, b.counts, b.args), draw: bind(layouts.draw, frame, b.near, table, b.list, b.counts) };
    };
    const compute = (code: string, ...l: GPUBindGroupLayout[]) => device.createComputePipelineAsync({ layout: layout(...l), compute: { module: shader(code) } });
    // One lot after the other: a phone's card builds these beside the pictures of a game that has just begun.
    const grass = await field('blades', GRASS, tufts, drawShader);
    await turn();
    const leaves = await field('leaves', LEAVES, twigs, leafShader);
    await turn();
    const [choose, chooseTwigs, mark] = await Promise.all([compute(CHOOSE, layouts.choose), compute(TWIGS_SHADER, layouts.trees), compute(markShader(GRASS, LEAVES), layouts.seen, layouts.marks)]);
    return { made, device, frame, tufts, twigs, trees, layouts, grass, leaves, fields: [grass, leaves], smooth: device.createSampler({ addressModeU: 'repeat', addressModeV: 'repeat', magFilter: 'linear', minFilter: 'linear' }), choose, chooseTwigs, mark, near: bind(layouts.trees, frame, leaves.b.near, twigs, trees), seen: [0, 1].map((i) => bind(layouts.seen, frame, grass.b.near, grass.b.seen[i], leaves.b.near, leaves.b.seen[i])) };
  }

  /** The last picture's depths, for what could not be seen in it. */
  private last(kit: Awaited<ReturnType<Sward['make']>>, before: GPUTexture | null | undefined) {
    const key = before ?? (this.none ??= kit.device.createTexture({ size: [1, 1], format: 'depth32float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT }));
    if (this.depths?.key !== key) this.depths = { key, group: kit.device.createBindGroup({ layout: kit.layouts.before, entries: [{ binding: 0, resource: key.createView({ aspect: 'depth-only' }) }] }) };
    return this.depths.group;
  }

  /** One picture of it, as `camera` sees it, at the size of `world`: the target that the world is about to be drawn to, which still holds the last one. */
  update(renderer: WebGPURenderer, camera: THREE.PerspectiveCamera, world: THREE.RenderTarget | null) {
    const { kit } = this, backend = renderer.backend as unknown as Backend, { device } = backend; if (kit?.device !== device) return; const { grass, fields } = kit, { data, whole, set, times } = this;
    if (world) _size.set(world.width, world.height); else renderer.getDrawingBufferSize(_size); const w = _size.x, h = _size.y;
    if (!this.ids || this.target.width !== w || this.target.height !== h) { this.target.setSize(w, h); renderer.initRenderTarget(this.target); this.ids?.destroy(); this.ids = device.createTexture({ label: 'which blade', size: [w, h], format: 'r32uint', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING }); this.marks = null; this.watched = Math.min(this.watched, FIRST - 1); }
    const [colour, lie, went] = this.target.textures.map((t) => backend.get(t).texture), depth = backend.get(this.target.depthTexture!).texture, eye = camera.matrixWorld.elements;
    _m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).toArray(data, 0); _frustum.setFromProjectionMatrix(_m, camera.coordinateSystem, camera.reversedDepth);
    data.set([eye[12], eye[13], eye[14], h / 2 * camera.projectionMatrix.elements[5]], 16); for (let i = 0; i < 4; i++) { const p = _frustum.planes[i]; data.set([p.normal.x, p.normal.y, p.normal.z, p.constant], 20 + i * 4); }
    // what the last picture showed of it, while that picture is still there
    const before = world?.depthTexture && backend.get(world.depthTexture).texture, { elements: lens } = camera.projectionMatrix, last = this.last(kit, before);
    data.set(this.past, PAST); this.past.set(data.subarray(0, 16)); data.set([lens[10], lens[14], before && this.ready ? 1 : 0, 0], PAST + 16);
    carriedTrees.went.toArray(data, CARRIED_WENT);
    // what blew and trod then, so that the picture knows how far each blade has gone since
    data.copyWithin(WAS + 4, TREAD, PAST - 4); data[WAS] = this.ready ? data[38] : wind.time; data[WAS + 1] = this.ready ? data[39] : wind.strength;
    data.set([set.least * Math.max(1, h / 1000), set.reach, wind.time, wind.strength, w, h, set.end, sightline.value.w], 36); whole.set([Math.floor(eye[12] / CELL) - SIDE / 2, Math.floor(eye[14] / CELL) - SIDE / 2, ++this.frame, set.all ? 1 : 0], 44); this.bodies.forEach((q, i) => q.toArray(data, 52 + i * 4)); const { leaf } = skyFrameRef.current; data.set([leaf.r, leaf.g, leaf.b, lawLook.bloom.value || lawLook.deep.value * 2.9 || lawLook.gold.value * 1.92], 48); wind.blasts.forEach((b, i) => data.set(b, BLAST + i * 4)); { const { x, y, z, w: off } = sightline.value; _hero.set(x, y, z).applyMatrix4(camera.matrixWorld).toArray(data, HERO); data[HERO + 3] = off; } device.queue.writeBuffer(kit.frame, 0, data);
    crowns.least = data[36] / data[19];
    if (!this.told) crowns.forget(); this.told = true; crowns.send((at, words, from, n) => device.queue.writeBuffer(kit.twigs, at * 4, words as Uint32Array<ArrayBuffer>, from, n)); const fresh = crowns.count && crowns.fresh(); if (fresh) device.queue.writeBuffer(kit.trees, 0, crowns.data, 0, fresh);
    const watched = this.watched < FIRST; if (watched) { this.watched++; device.pushErrorScope('validation'); }
    const enc = device.createCommandEncoder({ label: 'sward' });
    // what was seen is kept for six pictures and then six more, in two books that take turns
    if (this.frame % 6 === 0) { this.book = 1 - this.book; for (const { b } of fields) enc.clearBuffer(b.seen[this.book]); }
    for (const { b } of fields) enc.clearBuffer(b.near, 0, 16);
    // and what was seen in a tree's place says nothing of the next one there
    for (const place of crowns.handed) enc.clearBuffer(kit.leaves.b.last, place * TWIGS * 4, TWIGS * 4); crowns.handed.length = 0;
    const maps = (['height', 'shape', 'tip', 'root', 'bloom'] as const).map((k) => { const t = (coverMap.textures as Record<string, THREE.Texture>)[k]; renderer.initTexture(t); return backend.get(t).texture; });
    if (this.maps?.key !== maps[0]) this.maps = { key: maps[0], group: device.createBindGroup({ layout: kit.layouts.choose, entries: [{ buffer: kit.frame }, { buffer: grass.b.near }, { buffer: kit.tufts }, ...maps.map((t) => t.createView()), kit.smooth].map((resource, binding) => ({ binding, resource })) }) };
    const work = enc.beginComputePass({ label: 'sward' }), run = (pipe: GPUComputePipeline, x: number, y: number, z: number, ...g: GPUBindGroup[]) => { work.setPipeline(pipe); g.forEach((q, i) => work.setBindGroup(i, q)); work.dispatchWorkgroups(x, y, z); };
    if (before && this.ready) { if (this.marks?.key !== before) this.marks = { key: before, group: device.createBindGroup({ layout: kit.layouts.marks, entries: [this.ids.createView(), depth.createView(), before.createView({ aspect: 'depth-only' })].map((resource, binding) => ({ binding, resource })) }) }; for (let i = 0; i < times.mark; i++) run(kit.mark, Math.ceil(w / 32), Math.ceil(h / 16), 1, kit.seen[this.book], this.marks.group); }
    for (let i = 0; i < times.choose; i++) {
      if (i === 0) run(kit.choose, SIDE / 8, SIDE / 8, 1, this.maps.group); if (i === 0 && crowns.count) run(kit.chooseTwigs, TWIGS / 64, crowns.count, 1, kit.near);
      for (const f of fields) { run(f.count, 1, 1, 1, f.counting); work.setPipeline(f.expand); work.setBindGroup(0, f.pieces[this.book]); work.setBindGroup(1, last); work.dispatchWorkgroupsIndirect(f.b.go, 0); work.setPipeline(f.finish); work.setBindGroup(0, f.finishing); work.dispatchWorkgroupsIndirect(f.b.go, 16); }
    }
    work.end();
    const kinds = Object.entries(times).flatMap(([k, n]) => k in DRAWS ? Array<keyof typeof DRAWS>(n - 1).fill(k as keyof typeof DRAWS) : []); kinds.push('draw');
    for (const kind of kinds) {
    const pass = enc.beginRenderPass({ label: 'sward', colorAttachments: [colour, lie, this.ids, went].map((t) => ({ view: t.createView(), clearValue: [0, 0, 0, 0], loadOp: 'clear' as const, storeOp: 'store' as const })), depthStencilAttachment: { view: depth.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } });
    if (kind === 'points') pass.setScissorRect(0, 0, 1, 1); for (const f of fields.slice(...DRAWS[kind])) { pass.setBindGroup(0, f.draw); f.draws.forEach(({ pipe, indices }, i) => { pass.setPipeline(pipe); pass.setIndexBuffer(indices, 'uint16'); pass.drawIndexedIndirect(f.b.args, i * 20); }); } pass.end(); } device.queue.submit([enc.finish()]); this.ready = true;
    if (watched) void device.popErrorScope().then((error) => { if (this.kit !== kit) return; if (!error) { this.clean = Math.min(FIRST, this.clean + 1); return; } console.warn('The card cannot draw the thick grass; the plain grass stays.', error.message); this.kit = null; this.drop(kit); this.broke?.(); }, () => {});
  }

  private drop({ made }: { made: readonly GPUBuffer[] }) { for (const b of made) b.destroy(); }

  dispose() { this.turn++; this.told = false; this.watched = this.clean = 0; if (this.kit) this.drop(this.kit); this.ids?.destroy(); this.none?.destroy(); this.target.dispose(); this.none = this.depths = null; this.kit = null; this.ids = null; this.marks = this.maps = null; this.ready = false; }
}
