import type { Picture } from './engine.ts';

const COPY = /* wgsl */ `
@group(0) @binding(0) var t: texture_2d<f32>;
@group(0) @binding(1) var s: sampler;
struct V { @builtin(position) p: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> V { let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return V(vec4f(q.x * 2. - 1., 1. - q.y * 2., 0., 1.), q); }
@fragment fn fs(i: V) -> @location(0) vec4f { return textureSample(t, s, i.uv); }
`;

/** Puts the pictures on the card, each with its smaller copies, which the card makes. */
export function hang(device: GPUDevice, pictures: Record<string, Picture>): Record<string, GPUTexture> {
  const module = device.createShaderModule({ code: COPY }), sampler = device.createSampler({ minFilter: 'linear', magFilter: 'linear' }), pipes = new Map<GPUTextureFormat, GPURenderPipeline>(), out: Record<string, GPUTexture> = {}, done: GPUTexture[] = [];
  const pipe = (format: GPUTextureFormat) => { if (!pipes.has(format)) pipes.set(format, device.createRenderPipeline({ layout: 'auto', vertex: { module }, fragment: { module, targets: [{ format }] } })); return pipes.get(format)!; };
  const enc = device.createCommandEncoder(), U = GPUTextureUsage;
  const copy = (from: GPUTextureView, to: GPUTextureView, format: GPUTextureFormat) => {
    const p = pipe(format), pass = enc.beginRenderPass({ colorAttachments: [{ view: to, loadOp: 'clear', storeOp: 'store' }] });
    pass.setPipeline(p); pass.setBindGroup(0, device.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [{ binding: 0, resource: from }, { binding: 1, resource: sampler }] })); pass.draw(3); pass.end();
  };
  for (const [name, p] of Object.entries(pictures)) {
    // a packed light format can be read but not drawn into, so its smaller copies are made in half floats
    const packed = p.format === 'rgb9e5ufloat', format: GPUTextureFormat = packed ? 'rgba16float' : p.format, mipLevelCount = 1 + Math.floor(Math.log2(Math.max(p.w, p.h))), one = { dimension: '2d', mipLevelCount: 1, arrayLayerCount: 1 } as const;
    const tex = device.createTexture({ label: name, size: [p.w, p.h, p.layers], format, mipLevelCount, usage: U.TEXTURE_BINDING | U.COPY_DST | U.RENDER_ATTACHMENT }), into = packed ? device.createTexture({ size: [p.w, p.h], format: p.format, usage: U.TEXTURE_BINDING | U.COPY_DST }) : tex;
    device.queue.writeTexture({ texture: into }, p.data as Uint8Array<ArrayBuffer>, { bytesPerRow: p.w * 4, rowsPerImage: p.h }, [p.w, p.h, p.layers]);
    if (packed) { copy(into.createView(), tex.createView(one), format); done.push(into); }
    for (let layer = 0; layer < p.layers; layer++) for (let m = 1; m < mipLevelCount; m++) copy(tex.createView({ ...one, baseMipLevel: m - 1, baseArrayLayer: layer }), tex.createView({ ...one, baseMipLevel: m, baseArrayLayer: layer }), format);
    out[name] = tex;
  }
  device.queue.submit([enc.finish()]); for (const t of done) t.destroy();
  return out;
}
