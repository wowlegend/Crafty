import { HDR, Vista, type Pack, type View } from './engine.ts';
import { Finish } from './finish.ts';
import { Steady } from './steady.ts';
import type { Stamp } from './clock.ts';

/** What the vista asks of a graphics card. */
export function need(adapter: GPUAdapter): GPUDeviceDescriptor {
  const L = adapter.limits, want = { maxStorageBufferBindingSize: 256 << 20, maxBufferSize: 256 << 20 };
  return { requiredFeatures: (['timestamp-query', 'rg11b10ufloat-renderable', 'shader-f16'] as GPUFeatureName[]).filter((f) => adapter.features.has(f)), requiredLimits: { maxStorageBuffersPerShaderStage: Math.min(10, L.maxStorageBuffersPerShaderStage), maxStorageBufferBindingSize: Math.min(want.maxStorageBufferBindingSize, L.maxStorageBufferBindingSize), maxBufferSize: Math.min(want.maxBufferSize, L.maxBufferSize) } };
}
const halton = (i: number, b: number) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

/** One frame from start to end: the scene, the frames before it, the finish. */
export class Stage {
  vista: Vista; steady: Steady; finish: Finish; private device: GPUDevice; private colour?: GPUTexture; private depth?: GPUTexture; private n = 0;
  constructor(device: GPUDevice, pack: Pack, format: GPUTextureFormat) { this.device = device; this.vista = new Vista(device, pack); this.steady = new Steady(device, this.vista.frame); this.finish = new Finish(device, format); }
  restart() { this.n = 0; this.steady = new Steady(this.device, this.vista.frame); }
  /** `still` says that nothing has moved since the frame before. Answers with the light, before the finish. */
  draw(enc: GPUCommandEncoder, view: View, w: number, h: number, out: GPUTextureView, still: boolean, stamp?: Stamp): GPUTexture {
    if (this.colour?.width !== w || this.colour.height !== h) {
      this.colour?.destroy(); this.depth?.destroy(); const U = GPUTextureUsage;
      this.colour = this.device.createTexture({ size: [w, h], format: HDR, usage: U.RENDER_ATTACHMENT | U.TEXTURE_BINDING }); this.depth = this.device.createTexture({ size: [w, h], format: 'depth32float', usage: U.RENDER_ATTACHMENT | U.TEXTURE_BINDING });
    }
    const i = (this.n++ % (still ? 1024 : 16)) + 1; this.vista.render(enc, { ...view, jitter: [halton(i, 2) - 0.5, halton(i, 3) - 0.5] }, this.colour.createView(), this.depth!.createView(), w, h, stamp);
    const light = this.steady.run(enc, this.colour, this.depth!, still, stamp); this.finish.run(enc, light, out, stamp); return light;
  }
}
