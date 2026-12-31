// A WebGPU device that draws nothing and counts what is made and destroyed.
export function fakeDevice() {
  const live = { buffers: new Set(), textures: new Set() };
  const G = (names) => Object.fromEntries(names.map((n, i) => [n, 1 << i]));
  globalThis.GPUBufferUsage = G(['MAP_READ', 'MAP_WRITE', 'COPY_SRC', 'COPY_DST', 'INDEX', 'VERTEX', 'UNIFORM', 'STORAGE', 'INDIRECT', 'QUERY_RESOLVE']);
  globalThis.GPUTextureUsage = G(['COPY_SRC', 'COPY_DST', 'TEXTURE_BINDING', 'STORAGE_BINDING', 'RENDER_ATTACHMENT']);
  globalThis.GPUShaderStage = G(['VERTEX', 'FRAGMENT', 'COMPUTE']);
  globalThis.GPUMapMode = { READ: 1, WRITE: 2 };
  const pass = () => new Proxy({}, { get: (_, k) => (k === 'then' ? undefined : () => {}) });
  const texture = (d) => { const t = { ...d, width: d.size?.width ?? d.size?.[0] ?? 1, height: d.size?.height ?? d.size?.[1] ?? 1, createView: () => ({}), destroy() { live.textures.delete(t); } }; live.textures.add(t); return t; };
  globalThis.GPURenderBundleEncoder ??= class {}; globalThis.GPUTexture ??= class {}; globalThis.GPUBuffer ??= class {};
  const device = {
    features: new Set(['core-features-and-limits', 'texture-compression-bc', 'float32-filterable']), limits: new Proxy({}, { get: () => 4096 * 16 }),
    lost: new Promise(() => {}), addEventListener() {}, removeEventListener() {}, destroy() {}, pushErrorScope() {}, popErrorScope: async () => null,
    createBuffer(d) { const map = d.mappedAtCreation ? new ArrayBuffer(d.size) : null; const b = { size: d.size, usage: d.usage, label: d.label, getMappedRange: () => map ?? new Uint8Array(d.size).fill(1).buffer, unmap() {}, mapAsync: async () => {}, destroy() { live.buffers.delete(b); } }; live.buffers.add(b); return b; },
    createTexture: texture, createSampler: () => ({}), createBindGroupLayout: (d) => d, createPipelineLayout: (d) => d, createBindGroup: () => ({}),
    createShaderModule: () => ({ getCompilationInfo: async () => ({ messages: [] }) }), createRenderPipeline: () => ({ getBindGroupLayout: () => ({}) }), createComputePipeline: () => ({ getBindGroupLayout: () => ({}) }),
    createRenderPipelineAsync: async () => ({ getBindGroupLayout: () => ({}) }), createComputePipelineAsync: async () => ({ getBindGroupLayout: () => ({}) }), createQuerySet: () => ({ destroy() {} }), createRenderBundleEncoder: () => pass(),
    createCommandEncoder: () => ({ beginRenderPass: pass, beginComputePass: pass, copyBufferToBuffer() {}, copyTextureToTexture() {}, copyBufferToTexture() {}, copyTextureToBuffer() {}, clearBuffer() {}, resolveQuerySet() {}, finish: () => ({}) }),
    queue: { submit() {}, writeBuffer() {}, writeTexture() {}, copyExternalImageToTexture() {}, onSubmittedWorkDone: async () => {} },
  };
  const canvas = { width: 800, height: 600, style: {}, setAttribute() {}, addEventListener() {}, removeEventListener() {}, getContext: () => ({ configure() {}, unconfigure() {}, getCurrentTexture: () => texture({ size: { width: 800, height: 600 }, format: 'bgra8unorm' }) }) };
  return { device, canvas, live };
}

/** IN THE PAGE, before its own scripts and as text, handed the function above: a browser that has no card, as Safari in a simulator, is lent this one.
 *  The game plays in it whole, with nothing drawn; its screens are the browser's own. Safari there may well have WebGPU, and answers that it has no card.
 *  `__takeCardBack()` takes it away in Safari's own words, and whoever asks then is lent another. */
export function lendFakeCard(make) {
  const own = navigator.gpu, ask = own?.requestAdapter.bind(own), real = HTMLCanvasElement.prototype.getContext;
  let lent = null;
  const lend = () => {
    if (lent) return lent;
    const { device, canvas } = make(), info = { description: 'lent, and draws nothing' };
    device.lost = new Promise((gone) => { window.__takeCardBack = () => { lent = null; gone({ reason: 'destroyed', message: '' }); }; });
    device.adapterInfo = info;
    device.features.delete('texture-compression-bc'); // nothing would come back of a picture sent to be packed
    HTMLCanvasElement.prototype.getContext = function getContext(kind, ...a) { return kind === 'webgpu' ? canvas.getContext() : real.call(this, kind, ...a); };
    const lentOut = Object.create(device); // its makers are its prototype's, as a browser's are: src/render/askAhead.ts lays its own over them, and takes those off again
    return (lent = { features: device.features, limits: device.limits, info, requestDevice: async () => lentOut });
  };
  if (!own) lend();
  const gpu = { requestAdapter: async (...a) => (!lent && await ask?.(...a).catch(() => null)) || lend(), getPreferredCanvasFormat: () => own?.getPreferredCanvasFormat() ?? 'bgra8unorm' };
  Object.defineProperty(navigator, 'gpu', { value: gpu, configurable: true });
}
