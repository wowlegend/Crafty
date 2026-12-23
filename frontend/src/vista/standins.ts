import { FRAME, KEEP, LIGHT, LIT, MATHS, WIND } from './common.wgsl.ts';
import type { Look } from './cull.ts';
import type { Far, Ring } from './ring.ts';

/**
 * Stand-ins. A tree or a patch of meadow some way off is drawn once, leaf by leaf and lit, into its own small picture, and that picture stands in its
 * place until the eye has moved far enough to tell. Then it is drawn anew, a few a frame. Each point of the picture knows how far off it is, so what
 * stands before and behind stays right. What is near is always drawn leaf by leaf, and so is anything whose picture is not ready.
 */
type V3 = [number, number, number];
/** `n`: how many looks its picture is made of. */
type Clump = { n: number; tree: boolean; centre: V3; half: V3; reach: number; members: number[]; spot?: Spot; from?: V3; fine?: number; seen: number; state: number; wait: number; stale?: boolean; item: Far };
type Spot = { x: number; y: number; w: number; h: number };
type Rect = { l: number; r: number; b: number; t: number; x: V3; y: V3; z: V3; d: number };

/** Two pictures' worth of room: one where new ones are drawn, one where all are kept. */
const DRAW: [number, number] = [2048, 1024];
const MOST = 4096, ROOM = 4096, LOOKS = 8;
export const TILE_BYTES = 176;
/** A stand-in as the shaders know it: how to draw into it, where it lies, and how it was seen. */
export const TILE = /* wgsl */ `
struct Tile { vp: mat4x4f, rect: vec4f, eye: vec4f, x: vec4f, y: vec4f, z: vec4f, kept: vec4f, size: vec4f };   // clip | scale and place in the drawing | eye, depth of its middle | axis, left | axis, foot | forward, 1 for a tree | place where it is kept | right, top, height of its foot, _
`;
/** One look laid over those before it, by the share that the blend's constant says; and of how far off things are, the furthest. */
export const LAID: GPUBlendState = { color: { srcFactor: 'constant', dstFactor: 'one-minus-constant' }, alpha: { srcFactor: 'constant', dstFactor: 'one-minus-constant' } }, FURTHEST: GPUBlendState = { color: { operation: 'max', srcFactor: 'one', dstFactor: 'one' }, alpha: { operation: 'max', srcFactor: 'one', dstFactor: 'one' } };
/** Where in a point each look falls. */
export const JITTER: [number, number][] = [[0, 0], [0.25, -0.375], [-0.375, 0.125], [0.125, 0.375], [-0.125, -0.25], [0.4375, 0.0625], [-0.25, -0.4375], [-0.4375, 0.4375]];
/** Keeps a list of free room in the big picture: shelves of a few heights, each cut into lengths. */
class Shelves {
  private shelves: { y: number; h: number; free: [number, number][] }[] = []; private top = 0; private w: number; private h: number;
  get size() { return this.w * this.h; }
  constructor(w: number, h: number) { this.w = w; this.h = h; }
  take(w: number, h: number): Spot | null {
    const H = Math.max(32, Math.ceil(2 ** (Math.ceil(Math.log2(h) * 2) / 2) / 8) * 8), W = Math.ceil(w / 16) * 16; if (W > this.w) return null;
    const cut = (s: { y: number; free: [number, number][] }) => { for (const f of s.free) if (f[1] >= W) { const x = f[0]; f[0] += W; f[1] -= W; return { x, y: s.y, w: W, h: H }; } return null; };
    for (const s of this.shelves) if (s.h === H) { const got = cut(s); if (got) return got; }
    if (this.top + H <= this.h) { const s = { y: this.top, h: H, free: [[0, this.w]] as [number, number][] }; this.shelves.push(s); this.top += H; return cut(s); }
    for (const s of this.shelves) if (s.h > H && s.free.length === 1 && s.free[0][1] === this.w) return cut(s); return null; // an empty shelf that is too tall will do
  }
  give(p: Spot) { const f = this.shelves.find((s) => s.y === p.y)!.free; f.push([p.x, p.w]); for (let i = f.length - 1; i >= 0; i--) if (!f[i][1]) f.splice(i, 1); f.sort((a, b) => a[0] - b[0]); for (let i = f.length - 1; i > 0; i--) if (f[i - 1][0] + f[i - 1][1] === f[i][0]) { f[i - 1][1] += f[i][1]; f.splice(i, 1); } }
}

const LIGHT_TILES = FRAME + LIT + MATHS + KEEP + LIGHT + TILE + /* wgsl */ `
@group(1) @binding(0) var keptA: texture_2d<f32>;
@group(1) @binding(1) var keptB: texture_2d<f32>;
@group(1) @binding(2) var keptC: texture_2d<f32>;
@group(1) @binding(3) var depth: texture_depth_2d;
@group(2) @binding(0) var<storage, read> tiles: array<Tile>;
@group(2) @binding(1) var<storage, read> which: array<u32>;
struct V { @builtin(position) pos: vec4f, @location(0) at: vec2f, @location(1) @interpolate(flat) id: u32 };
@vertex fn vs(@builtin(vertex_index) i: u32, @builtin(instance_index) k: u32) -> V { let id = which[k]; let t = tiles[id]; let q = vec2f(f32(i & 1u), f32(i >> 1u)) * 2. - 1.; return V(vec4f(q * t.rect.xy + t.rect.zw, 0., 1.), mix(vec2f(t.x.w, t.y.w), t.size.xy, q * .5 + .5), id); }
struct Out { @location(0) light: vec4f, @location(1) off: f32 };
@fragment fn fs(i: V) -> Out {
  let at = vec2i(i.pos.xy); let z = textureLoad(depth, at, 0); if (z <= 0.) { return Out(vec4f(0.), -1000.); } let t = tiles[i.id]; let far = .05 / z; let P = t.eye.xyz + (t.z.xyz + t.x.xyz * i.at.x + t.y.xyz * i.at.y) * far;
  let s = kept(textureLoad(keptA, at, 0), textureLoad(keptB, at, 0), textureLoad(keptC, at, 0)); let nl = dot(s.n, F.sunDir.xyz); var sun = 0.; if (nl > 0. || s.trans > 0.) { sun = sunSeen(P, s.n * sign(nl), i.pos.xy, 0., 0.); }
  return Out(vec4f(tuck(shade(s, P, sun, airLit(P, s.n, s.off, ign(i.pos.xy + 7.3)))), 1.), far - t.eye.w);
}
`;
/** Files what was drawn: the first look at a thing as it is, each later one laid over those before it. */
const FILE = TILE + /* wgsl */ `
@group(0) @binding(0) var<storage, read> tiles: array<Tile>;
@group(0) @binding(1) var<storage, read> which: array<u32>;
@group(0) @binding(2) var lit: texture_2d<f32>;
@group(0) @binding(3) var litOff: texture_2d<f32>;
struct V { @builtin(position) pos: vec4f, @location(0) @interpolate(flat) by: vec2i };
@vertex fn vs(@builtin(vertex_index) i: u32, @builtin(instance_index) k: u32) -> V { let t = tiles[which[k]]; let q = mix(t.kept.xy, t.kept.zw, vec2f(f32(i & 1u), f32(i >> 1u))) / ${ROOM}. * 2. - 1.; let at = u32(t.size.w); return V(vec4f(q.x, -q.y, 0., 1.), vec2i(i32(at & 4095u), i32(at >> 12u)) - vec2i(t.kept.xy)); }
struct Out { @location(0) light: vec4f, @location(1) off: f32 };
@fragment fn fs(i: V) -> Out { let at = vec2i(i.pos.xy) + i.by; return Out(textureLoad(lit, at, 0), textureLoad(litOff, at, 0).r); }
`;
/** Puts the stand-ins among everything else: each a flat piece through its own middle, every point set to its true depth. */
const SHOW = FRAME + MATHS + KEEP + WIND + TILE + /* wgsl */ `
@group(1) @binding(0) var<storage, read> tiles: array<Tile>;
@group(1) @binding(1) var<storage, read> shown: array<u32>;
@group(1) @binding(2) var light: texture_2d<f32>;
@group(1) @binding(3) var off: texture_2d<f32>;
struct V { @builtin(position) pos: vec4f, @location(0) at: vec2f, @location(1) P: vec3f, @location(2) @interpolate(flat) id: u32 };
@vertex fn vs(@builtin(vertex_index) i: u32, @builtin(instance_index) k: u32) -> V {
  let id = shown[k]; let t = tiles[id]; let q = vec2f(f32(i & 1u), f32(i >> 1u)); let s = mix(vec2f(t.x.w, t.y.w), t.size.xy, q); let P = t.eye.xyz + (t.z.xyz + t.x.xyz * s.x + t.y.xyz * s.y) * t.eye.w; return V(F.viewProj * vec4f(P, 1.), mix(t.kept.xy, t.kept.zw, vec2f(q.x, 1. - q.y)), P, id);
}
struct Out { @location(0) a: vec4f, @location(1) b: vec4f, @location(2) c: vec4f, @location(3) go: vec2f, @builtin(frag_depth) z: f32 };
@fragment fn fs(i: V) -> Out {
  // the wind moves what is in the picture by asking for each point a little to the side, more the higher it stands
  let t = tiles[i.id]; let up = max(i.P.y - t.size.z, 0.); let tree = t.z.w > .5; var push: vec3f; var had: vec3f; if (tree) { push = swayTree(i.P, up, F.eye.w); had = swayTree(i.P, up, F.wind.w); } else { let k = up * min(up, 1.2) * 1.5; push = gust(i.P, F.eye.w) * k; had = gust(i.P, F.wind.w) * k; }
  let px = (t.kept.zw - t.kept.xy) / (t.size.xy - vec2f(t.x.w, t.y.w)) / t.eye.w; let at = i.at - vec2f(dot(push, t.x.xyz), -dot(push, t.y.xyz)) * px; if (any(at < t.kept.xy + .5) || any(at >= t.kept.zw - .5)) { discard; }
  // a throw of the dice for which of the points round here: over a few frames that is as smooth as a blend of them, with whole edges
  let q = vec2i(at + dice(i.pos.xy)); let far = textureLoad(off, q, 0).r; let got = textureLoad(light, q, 0); if (far < -900. || got.a < .03 + .94 * fract(ign(i.pos.xy + 17.1) + F.options.x * .618)) { discard; } let P = t.eye.xyz + (i.P - t.eye.xyz) * (1. + far / t.eye.w); let c = F.viewProj * vec4f(P, 1.); let now = F.stillViewProj * vec4f(P, 1.); let was = F.prevViewProj * vec4f(P - push + had, 1.);
  return Out(vec4f(0., 0., 0., 1.), vec4f(untuck(got), 1.), vec4f(0.), went(now.xyw, was.xyw), c.z / c.w);
}
`;

export class StandIns {
  private device: GPUDevice; private clumps: Clump[]; private shelves: Shelves; private tileData = new Float32Array(MOST * TILE_BYTES / 4); private stateData: Uint32Array<ArrayBuffer>; private dirty = new Set<number>();
  tiles: GPUBuffer; state: GPUBuffer; private which: GPUBuffer; private shown: GPUBuffer; private kept: GPUTexture; private keptOff: GPUTexture; private lit: GPUTexture; private litOff: GPUTexture; depth: GPUTexture; gbuffer: GPUTexture[];
  private lightPipe: GPURenderPipeline; private filePipes: GPURenderPipeline[]; private fileGroup: GPUBindGroup; private showPipe: GPURenderPipeline; private lightGroups: GPUBindGroup[]; private showGroup: GPUBindGroup; private frame = 0; private fresh: number[] = []; private seen = 0;
  /** Nearest a stand-in may be, how many points it may be wrong by, how much finer than the frame it is drawn, how many new ones a frame, how many points those may have in all, and how many of them second looks. */
  set = { near: 9, wrong: 0.9, fine: 1.25, most: 24, room: 6e5, more: 2.5e5 }; stats = { shown: 0, fresh: 0, leafy: 0, full: 0, held: 0, wants: 0, thin: 1 }; private thin = 1;
  constructor(device: GPUDevice, bounds: Float32Array, own: boolean[], keptFormats: GPUTextureFormat[], layouts: { lit: GPUBindGroupLayout; kept: GPUBindGroupLayout; frame: GPUBindGroupLayout }, room: [number, number] = [ROOM, ROOM], cell = 3) {
    this.device = device; this.shelves = new Shelves(...room); const n = bounds.length / 6; this.stateData = new Uint32Array(n);
    // a tree is a clump of its own, and what grows on the ground goes by the square it stands in
    const by = new Map<string, number[]>(); for (let i = 0; i < n; i++) { const o = i * 6, key = own[i] ? `t${i}` : `${Math.floor((bounds[o] + bounds[o + 3]) / 2 / cell)},${Math.floor((bounds[o + 2] + bounds[o + 5]) / 2 / cell)}`; if (!by.has(key)) by.set(key, []); by.get(key)!.push(i); }
    if (by.size > MOST) throw new Error(`${by.size} clumps`);
    this.clumps = [...by.values()].map((members) => {
      const lo: V3 = [1e9, 1e9, 1e9], hi: V3 = [-1e9, -1e9, -1e9]; for (const i of members) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], bounds[i * 6 + k]); hi[k] = Math.max(hi[k], bounds[i * 6 + 3 + k]); }
      const half = lo.map((v, k) => (hi[k] - v) / 2) as V3; return { n: 0, tree: own[members[0]], centre: lo.map((v, k) => (v + hi[k]) / 2) as V3, half, reach: Math.hypot(...half), members, seen: 0, state: 0, wait: 0, item: { centre: lo.map((v, k) => (v + hi[k]) / 2) as V3, reach: Math.hypot(half[0], half[2]), high: hi[1], far: false, mask: 0, need: 0 } };
    });
    const S = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, buf = (size: number) => device.createBuffer({ size, usage: S }), U = GPUTextureUsage, warm: GPUTextureFormat = 'rgba8unorm', tex = (size: number[], format: GPUTextureFormat, usage: number) => device.createTexture({ size, format, usage });
    this.tiles = buf(this.tileData.byteLength); this.state = buf(n * 4); this.which = buf(256); this.shown = buf(MOST * 4);
    this.kept = tex(room, warm, U.TEXTURE_BINDING | U.RENDER_ATTACHMENT); this.keptOff = tex(room, 'r16float', U.TEXTURE_BINDING | U.RENDER_ATTACHMENT); this.lit = tex(DRAW, warm, U.RENDER_ATTACHMENT | U.TEXTURE_BINDING); this.litOff = tex(DRAW, 'r16float', U.RENDER_ATTACHMENT | U.TEXTURE_BINDING); this.depth = tex(DRAW, 'depth32float', U.RENDER_ATTACHMENT | U.TEXTURE_BINDING); this.gbuffer = keptFormats.map((f) => tex(DRAW, f, U.RENDER_ATTACHMENT | U.TEXTURE_BINDING));
    const VX = GPUShaderStage.VERTEX, FR = GPUShaderStage.FRAGMENT, ro = (binding: number): GPUBindGroupLayoutEntry => ({ binding, visibility: VX | FR, buffer: { type: 'read-only-storage' } }), lists = device.createBindGroupLayout({ entries: [ro(0), ro(1)] }), show = device.createBindGroupLayout({ entries: [ro(0), ro(1), { binding: 2, visibility: FR, texture: { sampleType: 'unfilterable-float' } }, { binding: 3, visibility: FR, texture: { sampleType: 'unfilterable-float' } }] });
    const pipe = (code: string, l: GPUBindGroupLayout[], targets: GPUTextureFormat[], depthStencil?: GPUDepthStencilState, constants?: Record<string, number>) => { const module = device.createShaderModule({ code }); return device.createRenderPipeline({ layout: device.createPipelineLayout({ bindGroupLayouts: l }), vertex: { module }, fragment: { module, constants, targets: targets.map((format) => (format === 'r32uint' ? { format, writeMask: 0 } : { format })) }, primitive: { topology: 'triangle-strip' }, depthStencil }); };
    this.lightPipe = pipe(LIGHT_TILES, [layouts.lit, layouts.kept, lists], [warm, 'r16float'], undefined, { LOOKS: 10, TAPS: 16 }); this.showPipe = pipe(SHOW, [layouts.frame, show], [...keptFormats, 'r32uint'], { format: 'depth32float', depthCompare: 'greater', depthWriteEnabled: true });
    const file = device.createShaderModule({ code: FILE }); this.filePipes = [false, true].map((over) => device.createRenderPipeline({ layout: device.createPipelineLayout({ bindGroupLayouts: [show] }), vertex: { module: file }, fragment: { module: file, targets: [{ format: warm, ...(over ? { blend: LAID } : {}) }, { format: 'r16float', ...(over ? { blend: FURTHEST } : {}) }] }, primitive: { topology: 'triangle-strip' } }));
    this.fileGroup = device.createBindGroup({ layout: show, entries: [{ binding: 0, resource: { buffer: this.tiles } }, { binding: 1, resource: { buffer: this.which } }, { binding: 2, resource: this.lit.createView() }, { binding: 3, resource: this.litOff.createView() }] });
    this.lightGroups = [device.createBindGroup({ layout: layouts.kept, entries: [...this.gbuffer.slice(0, 3), this.depth].map((t, binding) => ({ binding, resource: t.createView() })) }), device.createBindGroup({ layout: lists, entries: [this.tiles, this.which].map((buffer, binding) => ({ binding, resource: { buffer } })) })];
    this.showGroup = device.createBindGroup({ layout: show, entries: [{ binding: 0, resource: { buffer: this.tiles } }, { binding: 1, resource: { buffer: this.shown } }, { binding: 2, resource: this.kept.createView() }, { binding: 3, resource: this.keptOff.createView() }] });
  }
  /** Everything leaf by leaf again. */
  clear() { this.seen = 0; this.fresh = []; if (this.clumps.every((c) => !c.state)) return; for (const c of this.clumps) c.state = 0; this.stateData.fill(0); this.device.queue.writeBuffer(this.state, 0, this.stateData); }
  /** The light has changed: every picture is out of date, and is drawn anew as its turn comes. */
  changed() { for (const c of this.clumps) if (c.from) { c.stale = true; c.n = LOOKS; } }
  /** What the ring (ring.ts) may take over. */
  get items(): Far[] { return this.clumps.map((c) => c.item); }

  private fit(c: Clump, eye: V3): Rect {
    const z = c.centre.map((v, k) => v - eye[k]) as V3, d = Math.hypot(...z); for (let k = 0; k < 3; k++) z[k] /= d; const xl = Math.hypot(z[0], z[2]) || 1, x: V3 = [-z[2] / xl, 0, z[0] / xl], y: V3 = [x[1] * z[2] - x[2] * z[1], x[2] * z[0] - x[0] * z[2], x[0] * z[1] - x[1] * z[0]]; let l = 1e9, r = -1e9, b = 1e9, t = -1e9;
    for (let k = 0; k < 8; k++) { const p = [0, 1, 2].map((a) => c.centre[a] + c.half[a] * ((k >> a) & 1 ? 1 : -1) - eye[a]), f = Math.max(p[0] * z[0] + p[1] * z[1] + p[2] * z[2], 0.1), u = (p[0] * x[0] + p[1] * x[1] + p[2] * x[2]) / f, v = (p[0] * y[0] + p[1] * y[1] + p[2] * y[2]) / f; l = Math.min(l, u); r = Math.max(r, u); b = Math.min(b, v); t = Math.max(t, v); }
    return { l, r, b, t, x, y, z, d };
  }
  /** Decides, for this eye, what is drawn leaf by leaf, what has a stand-in, and which are drawn anew. */
  plan(look: Look, ring?: Ring, slice = -1): boolean {
    this.frame++; const eye = look.eye as V3, { near, wrong, fine, most } = this.set, px = look.pxPerMetre * this.thin, wants: { i: number; worth: number }[] = [], shown: number[] = []; this.dirty.clear(); let leafy = 0;
    this.clumps.forEach((c, i) => {
      const dx = c.centre[0] - eye[0], dy = c.centre[1] - eye[1], dz = c.centre[2] - eye[2], d = Math.hypot(dx, dy, dz); let out = -1e9; for (const p of look.planes) out = Math.max(out, -(p[0] * c.centre[0] + p[1] * c.centre[1] + p[2] * c.centre[2] + p[3]) - c.reach); let state = 0; const sliced = slice >= 0 && c.item.need & (1 << slice) ? 0x80000000 : 0;
      if (ring?.has(c.item)) { if (c.spot) { this.shelves.give(c.spot); c.spot = undefined; c.from = undefined; } state = 1 + sliced; if (c.state !== state) { c.state = state; this.dirty.add(i); } return; }
      // how far to the box round it, and not to a ball: a tall tree is thin
      const away = Math.hypot(Math.max(0, Math.abs(dx) - c.half[0]), Math.max(0, Math.abs(dy) - c.half[1]), Math.max(0, Math.abs(dz) - c.half[2]));
      if (away > near) {
        if (c.from && c.spot) {
          const f = c.from, ax = c.centre[0] - f[0], ay = c.centre[1] - f[1], az = c.centre[2] - f[2], was = Math.hypot(ax, ay, az), turn = Math.sqrt(Math.max(0, 1 - ((ax * dx + ay * dy + az * dz) / (was * d)) ** 2)), thick = Math.min(c.reach, 0.5 * Math.hypot(c.half[0], c.half[2]) + 0.3);
          const off = turn * thick / d * look.pxPerMetre + Math.abs(Math.log(was / d)) * 5 + Math.abs(Math.log((c.fine || 0.2) / px)) * 5; if (off < wrong * 5) state = 1; if ((off > wrong || c.stale) && out < d * 0.15 && c.wait < this.frame) wants.push({ i, worth: off + (out < 0 ? 100 : 0) }); if (state && out < 0) shown.push(i);
        } else if (out < d * 0.15 && c.wait < this.frame) wants.push({ i, worth: (out < 0 ? 1000 : 50) + c.members.length / d });
        if (out < 0) c.seen = this.frame;
      }
      if (!state && out < 0) leafy++; state += sliced; if (c.state !== state) { c.state = state; this.dirty.add(i); }
    });
    let held = 0; for (const c of this.clumps) if (c.spot) held += c.spot.w * c.spot.h;
    // new ones go side by side into the drawing, tallest first, as many as fit
    wants.sort((a, b) => b.worth - a.worth); this.fresh = []; let full = 0, x = 0, y = 0, row = 0, room = this.set.room; const jobs: { i: number; c: Clump; q: Rect; w: number; h: number; more?: boolean }[] = [], k = px * fine; for (const { i } of wants) { if (jobs.length >= most) break; const c = this.clumps[i], q = this.fit(c, eye), A = (q.r - q.l) * (q.t - q.b) * k * k; if (A > 12e5) { c.wait = this.frame + 90; continue; } const w = Math.min(DRAW[0], Math.ceil((q.r - q.l) * k) + 2), h = Math.min(DRAW[1], Math.ceil((q.t - q.b) * k) + 2); room -= w * h; if (room < 0 && jobs.length) break; jobs.push({ i, c, q, w, h }); }
    // with what is left the ones in sight get another look each, a hair to the side: laid over each other that is as fine as many points for one
    let left = Math.min(room, this.set.more); if (left > 0 && jobs.length < most) { const now = new Set(jobs.map((j) => j.i)); for (const i of shown.filter((j) => !now.has(j) && this.clumps[j].n < LOOKS && !this.clumps[j].stale).sort((a, b) => this.clumps[a].n - this.clumps[b].n || a - b)) { const c = this.clumps[i], q = this.fit(c, c.from!), f = c.fine! * fine, w = Math.min(DRAW[0], Math.ceil((q.r - q.l) * f) + 2), h = Math.min(DRAW[1], Math.ceil((q.t - q.b) * f) + 2); left -= w * h; if (left < 0 || jobs.length >= most) break; jobs.push({ i, c, q, w, h, more: true }); } }
    jobs.sort((a, b) => b.h - a.h);
    for (const { i, c, q, w, h, more } of jobs) {
      if (x + w > DRAW[0]) { x = 0; y += row; row = 0; } if (y + h > DRAW[1]) continue;
      if (!more && (!c.spot || c.spot.w < w || c.spot.h < h || c.spot.w > w * 2 + 32)) { if (c.spot) { this.shelves.give(c.spot); c.spot = undefined; } c.spot = this.shelves.take(w, h) ?? this.makeRoom(w, h) ?? undefined; if (!c.spot) { full++; c.wait = this.frame + 20; c.from = undefined; if (c.state & 1) { c.state = c.state >= 0x80000000 ? 0x80000000 : 0; this.dirty.add(i); } continue; } }
      row = Math.max(row, h); c.seen = this.frame; if (more) c.n++; else { c.n = 1; c.from = [...eye]; c.fine = px; } c.stale = false; const from = c.from!, [jx, jy] = JITTER[(c.n - 1) % LOOKS]; if (!(c.state & 1) && !shown.includes(i)) shown.push(i); c.state = (c.state >= 0x80000000 ? 0x80000000 : 0) + 1 + (i + 1) * 2; this.dirty.add(i); this.fresh.push(i); 
      // the picture's own view: forward to the middle, cut to the clump's edges, from one to nothing in depth
      const { l, r, b, t, x: X, y: Y, z: Z, d } = q, sx = 2 / (r - l), sy = 2 / (t - b), ox = -(r + l) / (r - l), oy = -(t + b) / (t - b), e = [X, Y, Z].map((a) => -(a[0] * from[0] + a[1] * from[1] + a[2] * from[2])), T = this.tileData, o = i * TILE_BYTES / 4;
      for (let k = 0; k < 3; k++) { T[o + k * 4] = sx * X[k] + ox * Z[k]; T[o + k * 4 + 1] = sy * Y[k] + oy * Z[k]; T[o + k * 4 + 2] = 0; T[o + k * 4 + 3] = Z[k]; } T[o + 12] = sx * e[0] + ox * e[2]; T[o + 13] = sy * e[1] + oy * e[2]; T[o + 14] = 0.05; T[o + 15] = e[2];
      const spot = c.spot!; T.set([w / DRAW[0], h / DRAW[1], (2 * (x + jx) + w) / DRAW[0] - 1, 1 - (2 * (y + jy) + h) / DRAW[1], ...from, d, ...X, l, ...Y, b, ...Z, c.tree ? 1 : 0, spot.x, spot.y, spot.x + w, spot.y + h, r, t, c.centre[1] - c.half[1], x + y * 4096], o + 16); this.device.queue.writeBuffer(this.tiles, i * TILE_BYTES, T, o, TILE_BYTES / 4); x += w;
    }
    // when there is no more room every picture gets a little smaller, and grows again once there is
    if (full) this.thin = Math.max(0.5, this.thin * 0.94); else if (this.thin < 1 && this.frame % 60 === 0 && held < 0.6 * this.shelves.size) this.thin = Math.min(1, this.thin * 1.06);
    for (const i of this.dirty) for (const m of this.clumps[i].members) this.stateData[m] = this.clumps[i].state; if (this.dirty.size) this.device.queue.writeBuffer(this.state, 0, this.stateData);
    this.seen = shown.length; if (this.seen) this.device.queue.writeBuffer(this.shown, 0, new Uint32Array(shown)); if (this.fresh.length) this.device.queue.writeBuffer(this.which, 0, new Uint32Array(this.fresh)); this.stats = { shown: this.seen, fresh: this.fresh.length, leafy, full, held: Math.round(held / 1e4) / 100, wants: wants.length, thin: Math.round(this.thin * 100) / 100 }; return this.fresh.length > 0;
  }
  /** Lets go of the pictures nobody has looked at for longest. */
  private makeRoom(w: number, h: number): Spot | null {
    for (const c of this.clumps.filter((q) => q.spot && q.seen < this.frame - 2).sort((a, b) => a.seen - b.seen).slice(0, 48)) { this.shelves.give(c.spot!); c.spot = undefined; c.from = undefined; const s = this.shelves.take(w, h); if (s) return s; } return null;
  }
  /** Lights what was just drawn and files it. */
  light(enc: GPUCommandEncoder, lit: GPUBindGroup) {
    const p = enc.beginRenderPass({ colorAttachments: [this.lit, this.litOff].map((t) => ({ view: t.createView(), loadOp: 'clear', storeOp: 'store' })) }); p.setPipeline(this.lightPipe); p.setBindGroup(0, lit); p.setBindGroup(1, this.lightGroups[0]); p.setBindGroup(2, this.lightGroups[1]); p.draw(4, this.fresh.length); p.end();
    const f = enc.beginRenderPass({ colorAttachments: [this.kept, this.keptOff].map((t) => ({ view: t.createView(), loadOp: 'load', storeOp: 'store' })) }); f.setBindGroup(0, this.fileGroup); this.fresh.forEach((i, k) => { const { n } = this.clumps[i]; f.setPipeline(this.filePipes[n > 1 ? 1 : 0]); f.setBlendConstant([1 / n, 1 / n, 1 / n, 1 / n]); f.draw(4, 1, 0, k); }); f.end();
  }
  show(pass: GPURenderPassEncoder) { if (!this.seen) return; pass.setPipeline(this.showPipe); pass.setBindGroup(1, this.showGroup); pass.draw(4, this.seen); }
  destroy() { for (const t of [this.kept, this.keptOff, this.lit, this.litOff, this.depth, ...this.gbuffer]) t.destroy(); for (const b of [this.tiles, this.state, this.which, this.shown]) b.destroy(); }
}
