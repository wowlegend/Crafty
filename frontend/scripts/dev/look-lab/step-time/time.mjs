// How long the step that puts each picture together takes on this machine's card, old form and new in turn, with no browser: Dawn as a Node module.
//   node time.mjs <folder that holds node_modules/webgpu>
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const webgpu = await import(pathToFileURL(createRequire(join(resolve(process.argv[2]), 'x.js')).resolve('webgpu')).href);
Object.assign(globalThis, webgpu.globals);
const gpu = webgpu.create([]); // held by name: let go of, it takes the card with it
const adapter = await gpu.requestAdapter({ powerPreference: 'high-performance' });
const device = await adapter.requestDevice({ requiredFeatures: [...adapter.features] });
console.log(adapter.info?.vendor, adapter.info?.architecture, adapter.info?.description, adapter.features.has('shader-f16') ? 'has short numbers' : 'no short numbers');
const ROUNDS = Number(process.argv[3] ?? 15);
const WAYS = ['before', 'now', 'now-held-short', 'now-short'];
const renderer = { backend: { device, get: (o) => ({ texture: o.gpu }) } };
/** A picture of soft shapes with fine noise, bright specks, or depths with edges. */
function made(width, height, format, body) {
  const gpu = device.createTexture({ size: [width, height], format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | (format === 'rgba16float' ? GPUTextureUsage.STORAGE_BINDING : 0) });
  const deep = format === 'depth32float', module = device.createShaderModule({ code: `fn r(p: vec2f) -> f32 { return fract(sin(dot(p, vec2f(12.9898, 78.233))) * 43758.5453); }
    @vertex fn v(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32(i & 1u) * 4 - 1, f32(i >> 1u) * 4 - 1, 0, 1); }
    @fragment fn f(@builtin(position) at: vec4f) -> ${deep ? '@builtin(frag_depth) f32' : '@location(0) vec4f'} { let p = at.xy; ${body} }` });
  const pipe = device.createRenderPipeline({ layout: 'auto', vertex: { module }, fragment: { module, targets: deep ? [] : [{ format }] }, ...(deep && { depthStencil: { format, depthWriteEnabled: true, depthCompare: 'always' } }) });
  const work = device.createCommandEncoder(), view = gpu.createView();
  const pass = work.beginRenderPass({ colorAttachments: deep ? [] : [{ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }], ...(deep && { depthStencilAttachment: { view, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } }) });
  pass.setPipeline(pipe); pass.draw(3); pass.end(); device.queue.submit([work.finish()]);
  return { gpu };
}
const STONE = 'return 0.97 + 0.02 * sin(p.x / 31) - select(0.0, 0.05, sin(p.x / 13) * sin(p.y / 17) > 0.5) + r(p) * 0.0002;';
const middle = (a) => a.sort((x, y) => x - y)[a.length >> 1];
for (const [name, W, H, w, h, times] of [['a phone', 1912, 880, 1434, 660, 24], ['a laptop', 3456, 2234, 1980, 1280, 8]]) {
  const s = {
    picture: made(w, h, 'rgba16float', 'let s = 0.3 + 0.3 * sin(p.x / 9) * cos(p.y / 7); let n = r(p) * 0.3 + select(0.0, 60.0, r(p + 7) < 0.004); return vec4f(s + n, s * 0.8 + n, s * 0.5 + n * 0.7, 1);'),
    depth: made(w, h, 'depth32float', STONE), depthBefore: made(w, h, 'depth32float', STONE), motion: made(w, h, 'rgba16float', 'return vec4f(0.004 * sin(p.y / 20), 0.003 * cos(p.x / 30), 0, 0);'),
    history: made(W, H, 'rgba16float', 'let s = 0.35 + 0.3 * sin(p.x / 13) * cos(p.y / 11); return vec4f(s, s * 0.8, s * 0.5, 1);'), into: made(W, H, 'rgba16float', 'return vec4f(0);'),
    jitter: { x: 0.21, y: -0.37 }, edge: 0.001, gone: 0.0005, weight: 0.05, longest: 128, fresh: false, again: { toArray: (a, o) => { for (let i = 0; i < 16; i++) a[o + i] = i % 5 === 0 ? 1 : 0; } },
  };
  const steps = {}, took = {};
  for (const way of WAYS) {
    if (way.includes('short') && !adapter.features.has('shader-f16')) continue;
    const { TaauTiles } = await import(`./${way}.ts`), step = new TaauTiles(1.2, 0.6);
    for (let i = 0; i < 500 && !step.ready(renderer); i++) await new Promise((r) => { setTimeout(r, 20); });
    steps[way] = step; took[way] = [];
  }
  for (let round = 0; round < ROUNDS; round++) for (const way of Object.keys(steps)) {
    steps[way].run(renderer, s); await device.queue.onSubmittedWorkDone();
    const from = performance.now();
    for (let i = 0; i < times; i++) steps[way].run(renderer, s);
    await device.queue.onSubmittedWorkDone();
    took[way].push((performance.now() - from) / times);
  }
  for (const [way, all] of Object.entries(took)) console.log(`${name}: ${way} ${middle(all).toFixed(2)} ms (${all[ROUNDS >> 3].toFixed(2)} to ${all[ROUNDS - 1 - (ROUNDS >> 3)].toFixed(2)})`);
}
if (gpu) process.exit(0);
