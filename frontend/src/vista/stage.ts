import { HDR, Vista, type Pack, type View } from './engine.ts';
import { Finish } from './finish.ts';
import { Steady } from './steady.ts';
import { Warp, type Taken } from './warp.ts';
import type { Stamp } from './clock.ts';

/** What the vista asks of a graphics card. */
export function need(adapter: GPUAdapter): GPUDeviceDescriptor {
  const L = adapter.limits, want = { maxStorageBufferBindingSize: 256 << 20, maxBufferSize: 256 << 20 };
  return { requiredFeatures: (['timestamp-query', 'rg11b10ufloat-renderable', 'shader-f16'] as GPUFeatureName[]).filter((f) => adapter.features.has(f)), requiredLimits: { maxStorageBuffersPerShaderStage: Math.min(10, L.maxStorageBuffersPerShaderStage), maxStorageBufferBindingSize: Math.min(want.maxStorageBufferBindingSize, L.maxStorageBufferBindingSize), maxBufferSize: Math.min(want.maxBufferSize, L.maxBufferSize) } };
}
const halton = (i: number, b: number) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

/** One frame from start to end: the scene, the frames before it, the finish. */
export class Stage {
  vista: Vista; steady: Steady; finish: Finish; private warp: Warp; private device: GPUDevice; private colour?: GPUTexture; private depth?: GPUTexture; private flow?: GPUTexture; private n = 0;
  /** How big a frame is beside the picture it adds to. */
  scale = 1;
  /** How many frames a picture may take to draw. With more than one, each frame shows the last whole picture moved to where the eye is now (warp.ts). */
  parts = 1; private work?: { steps: ReturnType<Vista['steps']>; at: number; jitter: [number, number]; taken: Taken }; private shown?: { light: GPUTexture; taken: Taken }; private last?: View;
  /** What moves is softer than what stands still, so it gets this much more edge at the end. */
  crisp = 0.6; private edge = 0;
  constructor(device: GPUDevice, pack: Pack, format: GPUTextureFormat) { this.device = device; this.vista = new Vista(device, pack); this.steady = new Steady(device, this.vista.frame); this.finish = new Finish(device, format); this.warp = new Warp(device); }
  restart() { this.n = 0; this.steady.clear(); this.shown = undefined; this.work = undefined; }
  /** `still` says that nothing has moved since the frame before. Answers with the light, before the finish. */
  draw(enc: GPUCommandEncoder, view: View, w: number, h: number, out: GPUTextureView, still: boolean, stamp?: Stamp): GPUTexture {
    const sw = Math.max(8, Math.round(w * this.scale)), sh = Math.max(8, Math.round(h * this.scale)), { vista } = this;
    if (this.colour?.width !== sw || this.colour.height !== sh) {
      this.colour?.destroy(); this.depth?.destroy(); this.flow?.destroy(); const U = GPUTextureUsage; this.work = undefined; this.shown = undefined;
      this.colour = this.device.createTexture({ size: [sw, sh], format: HDR, usage: U.RENDER_ATTACHMENT | U.TEXTURE_BINDING }); this.flow = this.device.createTexture({ size: [sw, sh], format: HDR, usage: U.RENDER_ATTACHMENT | U.TEXTURE_BINDING }); this.depth = this.device.createTexture({ size: [sw, sh], format: 'depth32float', usage: U.RENDER_ATTACHMENT | U.TEXTURE_BINDING });
    }
    const jitter = (): [number, number] => { const i = (this.n++ % (still ? 1024 : Math.ceil(12 / (this.scale * this.scale)))) + 1; return [halton(i, 2) - 0.5, halton(i, 3) - 0.5]; }, colour = this.colour.createView(), depth = this.depth!.createView(), flow = this.flow!.createView(), add = (j: [number, number], taken: Taken) => this.steady.run(enc, this.colour!, this.flow!, taken.onward, w, h, j, still, stamp);
    this.edge += ((still ? 0 : this.crisp) - this.edge) * 0.2;
    if (this.parts < 2 || still) { this.work = undefined; const j = jitter(); vista.render(enc, { ...view, jitter: j }, colour, flow, depth, sw, sh, stamp); const light = add(j, vista.taken); this.shown = still ? undefined : { light, taken: vista.taken }; this.finish.run(enc, light, out, stamp, this.edge); return light; }
    // this frame's share of the next picture, which is drawn for where the eye will be by then
    const first = !this.shown; let fresh = false;
    if (!this.work) { const j = jitter(), steps = vista.steps({ ...this.ahead(view, first ? 0 : (this.parts - 1) / 2 + 0.5), jitter: j }, colour, flow, depth, sw, sh); this.work = { steps, at: 0, jitter: j, taken: vista.taken }; } this.last = view;
    const { work } = this, share = first ? [4] : SHARES[Math.min(this.parts, 3)]; for (let k = share[work.at++]; k > 0; k--) work.steps.shift()!(enc, stamp ?? (() => undefined)); if (!work.steps.length) { this.shown = { light: add(work.jitter, work.taken), taken: work.taken }; this.work = undefined; fresh = true; }
    const { light, taken } = this.shown!; this.finish.run(enc, light, out, stamp, this.edge, this.warp.run(enc, this.steady, taken, vista.seen(view, w / h), vista.time, stamp), fresh); return light;
  }
  /** Where the eye will be in so many frames, if it goes on as it does. */
  private ahead(v: View, frames: number): View { const b = this.last; if (!b || Math.hypot(...v.eye.map((q, k) => q - b.eye[k])) > 0.5) return v; const on = (p: [number, number, number], q: [number, number, number]) => p.map((x, k) => x + (x - q[k]) * frames) as [number, number, number]; return { ...v, eye: on(v.eye, b.eye), at: on(v.at, b.at) }; }
}
/** How the four steps of a picture are shared out over its frames. */
const SHARES: Record<number, number[]> = { 2: [2, 2], 3: [2, 1, 1] };
