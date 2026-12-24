#!/usr/bin/env node
/**
 * first-programs.mjs: what the game asks of the graphics card before its first picture, written down for the page to ask at once
 * (src/render/askAhead.ts). `npm run build` ends with it. It runs the whole game, from the title to the world, in Node: no browser and no card, but a
 * page that is only a tree of elements and a card that says yes to everything and keeps what it is asked. About ten seconds.
 *   node scripts/assets/first-programs.mjs [build]     writes build/first-programs.json
 * One tier in a process of its own, since the game is made to be started once. A tier that cannot be written is left out, and said: the game is then
 * as slow to start as it was, and no worse. tests/phone/first-visit.mjs says how many of them a real browser took up.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { resolveObjectURL } from 'node:buffer';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync } from 'node:zlib';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '../..'), HERE = fileURLToPath(import.meta.url);
/** Each tier, and how fast a phone's card is that opens on it (src/render/deviceTier.ts). */
const TIERS = { low: 0.1, med: 5, high: 1000 }, PATIENCE = 60_000;
/** src/render/askAhead.ts CANVAS. */
const CANVAS = 'the canvas';
/** An iPhone held sideways: what is asked is the same on any screen. */
const [WIDTH, HEIGHT] = [956, 440];

const alone = process.argv[2] === '--one' ? process.argv[3] : null;
if (alone) await one(alone);
else {
  const lists = await Promise.all(Object.keys(TIERS).map((tier) => new Promise((done) => {
    execFile(process.execPath, ['--no-warnings', HERE, '--one', tier], { cwd: APP, timeout: PATIENCE + 20_000, maxBuffer: 1e8 }, (e, said, errors) => {
      if (e) console.log(`first programs, ${tier}: NOT WRITTEN, a first visit waits longer for its world. ${(errors || e.message).trim().split('\n').slice(0, 12).join('\n')}`);
      done([tier, e ? [] : JSON.parse(said)]);
    });
  })));
  // The longest to build first: the picture waits for the last of them.
  const programs = [...new Set(lists.flatMap(([, list]) => list))].sort((a, b) => b.length - a.length);
  const at = Object.fromEntries(lists.map(([tier, list]) => [tier, list.map((p) => programs.indexOf(p)).sort((a, b) => a - b)]));
  const text = `{"programs":[${programs.join()}],"at":${JSON.stringify(at)}}`;
  writeFileSync(join(resolve(process.argv[2] ?? join(APP, 'build')), 'first-programs.json'), text);
  for (const [tier, list] of lists) if (list.length) console.log(`first programs, ${tier}: ${at[tier].map((i) => JSON.parse(programs[i])[1].label).join(', ')}`);
  console.log(`first programs: ${programs.length}, ${Math.round(brotliCompressSync(text).length / 1024)} KB on the line, ${(performance.now() / 1000).toFixed(1)} s`);
}

/** What answers to any name: a call gives another such thing. */
function anything(own = {}) {
  return new Proxy(own, { get: (o, k) => {
    if (k in o) return o[k];
    // `then` would make a promise of it, and three asks after the second whether it is there.
    if (typeof k === 'symbol' || k === 'then' || k === 'textureBindingViewDimension') return undefined;
    return (o[k] = () => anything());
  } });
}

/** A card that keeps what it is asked for, in `list`, while `counts` says so. */
function card(list, counts) {
  const from = new WeakMap();
  const written = (v) => {
    if (!v || typeof v !== 'object') return v;
    if (from.has(v)) return { $: from.get(v) };
    if (Array.isArray(v)) return v.map(written);
    return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, written(x)]));
  };
  const device = anything({
    lost: new Promise(() => {}),
    // What a phone's card has, and a laptop's: the programs do not differ by it, but which passes there are does.
    features: new Set(['core-features-and-limits', 'depth-clip-control', 'texture-compression-astc', 'texture-compression-etc2', 'timestamp-query', 'indirect-first-instance', 'shader-f16', 'rg11b10ufloat-renderable', 'bgra8unorm-storage', 'float32-filterable', 'float32-blendable']),
    limits: { maxTextureDimension1D: 16384, maxTextureDimension2D: 16384, maxTextureDimension3D: 2048, maxTextureArrayLayers: 2048, maxBindGroups: 4, maxBindingsPerBindGroup: 1000, maxSampledTexturesPerShaderStage: 48, maxSamplersPerShaderStage: 16, maxStorageBuffersPerShaderStage: 10, maxStorageTexturesPerShaderStage: 8, maxUniformBuffersPerShaderStage: 12, maxUniformBufferBindingSize: 65536, maxStorageBufferBindingSize: 2 ** 27, minUniformBufferOffsetAlignment: 256, minStorageBufferOffsetAlignment: 256, maxVertexBuffers: 8, maxBufferSize: 2 ** 28, maxVertexAttributes: 30, maxVertexBufferArrayStride: 2048, maxInterStageShaderVariables: 28, maxColorAttachments: 8, maxColorAttachmentBytesPerSample: 128, maxComputeWorkgroupStorageSize: 32768, maxComputeInvocationsPerWorkgroup: 1024, maxComputeWorkgroupSizeX: 1024, maxComputeWorkgroupSizeY: 1024, maxComputeWorkgroupSizeZ: 1024, maxComputeWorkgroupsPerDimension: 65535 },
    queue: anything({ onSubmittedWorkDone: async () => {} }),
    createBuffer: ({ size, usage, label }) => { const held = new ArrayBuffer(size); return anything({ size, usage, label, mapState: 'unmapped', getMappedRange: () => held, mapAsync: async () => {} }); },
    createTexture: ({ size, format, usage, label, mipLevelCount = 1, sampleCount = 1, dimension = '2d' }) => {
      const [width, height = 1, depthOrArrayLayers = 1] = Array.isArray(size) ? size : [size.width, size.height, size.depthOrArrayLayers];
      return anything({ width, height, depthOrArrayLayers, format, usage, label, mipLevelCount, sampleCount, dimension });
    },
    popErrorScope: async () => null,
  });
  for (const how of ['createShaderModule', 'createBindGroupLayout', 'createPipelineLayout']) device[how] = (what) => {
    const thing = anything({ label: what.label, getCompilationInfo: async () => ({ messages: [] }) });
    from.set(thing, [how, written(what)]);
    return thing;
  };
  for (const how of ['createRenderPipelineAsync', 'createComputePipelineAsync']) device[how] = async (what) => {
    if (counts() && what.label) list.push([how, written(what)]); // the speed test's own (render/deviceTest.ts) has no name
    return anything({ label: what.label });
  };
  const adapter = { features: device.features, limits: device.limits, info: { vendor: '', architecture: '', device: '', description: '', isFallbackAdapter: false }, isFallbackAdapter: false, requestDevice: async () => device };
  return { device, adapter };
}

/** The parts of a page the game looks for. */
async function page({ device, adapter }) {
  const { JSDOM } = await import('jsdom');
  const { window } = new JSDOM(readFileSync(join(APP, 'index.html'), 'utf8').replace(/<script[\s\S]*?<\/script>/g, ''), { url: 'http://localhost/', pretendToBeVisual: true });
  const give = (names) => { for (const [k, value] of Object.entries(names)) for (const at of [globalThis, window]) Object.defineProperty(at, k, { value, configurable: true, writable: true }); };
  // Node keeps its own URL, Blob and fetch.
  for (const k of Object.getOwnPropertyNames(window)) if (!(k in globalThis)) Object.defineProperty(globalThis, k, { value: window[k], configurable: true, writable: true });
  const { navigator, localStorage, sessionStorage, Event, CustomEvent, EventTarget } = window;
  Object.assign(globalThis, { window, self: globalThis, Event, CustomEvent, EventTarget });
  for (const k of ['addEventListener', 'removeEventListener', 'dispatchEvent']) globalThis[k] = window[k].bind(window);
  Object.defineProperty(navigator, 'gpu', { value: { requestAdapter: async () => adapter, getPreferredCanvasFormat: () => CANVAS, wgslLanguageFeatures: new Set() } });
  for (const [k, value] of Object.entries({ navigator, localStorage, sessionStorage })) Object.defineProperty(globalThis, k, { value, configurable: true });
  const class_ = (o) => class { constructor(...how) { o.begin?.call(this, ...how); } observe(el) { o.observe?.call(this, el); } unobserve() {} disconnect() {} };
  const bitmap = () => ({ width: 256, height: 256, data: new Uint8ClampedArray(256 * 256 * 4), close() {} });
  const pixels = (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) });
  const drawing = () => anything({ measureText: () => ({ width: 10 }), getImageData: (_x, _y, w, h) => pixels(w, h), createImageData: pixels });
  let screen;
  window.HTMLCanvasElement.prototype.getContext = function getContext(kind) {
    if (kind === '2d') return drawing();
    return kind === 'webgpu' ? { canvas: this, configure() {}, unconfigure() {}, getCurrentTexture: () => (screen ??= device.createTexture({ size: [WIDTH, HEIGHT], format: CANVAS })) } : null;
  };
  window.HTMLElement.prototype.getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, right: WIDTH, bottom: HEIGHT, width: WIDTH, height: HEIGHT });
  const file = (url) => { const p = decodeURIComponent(new URL(url, 'http://localhost/').pathname); return [join(APP, 'public', p), join(APP, p), p.replace(/^\/@fs/, '')].find((f) => !f.endsWith('/') && existsSync(f)); };
  const web = globalThis.fetch;
  give({
    innerWidth: WIDTH, innerHeight: HEIGHT, devicePixelRatio: 3,
    GPUBufferUsage: { MAP_READ: 1, MAP_WRITE: 2, COPY_SRC: 4, COPY_DST: 8, INDEX: 16, VERTEX: 32, UNIFORM: 64, STORAGE: 128, INDIRECT: 256, QUERY_RESOLVE: 512 },
    GPUTextureUsage: { COPY_SRC: 1, COPY_DST: 2, TEXTURE_BINDING: 4, STORAGE_BINDING: 8, RENDER_ATTACHMENT: 16 },
    GPUShaderStage: { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 }, GPUMapMode: { READ: 1, WRITE: 2 }, GPUColorWrite: { RED: 1, GREEN: 2, BLUE: 4, ALPHA: 8, ALL: 15 },
    ...Object.fromEntries(['GPURenderBundleEncoder', 'GPURenderPassEncoder', 'GPUDevice', 'GPUAdapter', 'GPUQueue', 'GPUTexture', 'GPUBuffer', 'GPUExternalTexture'].map((k) => [k, class {}])),
    __card: Promise.resolve(adapter), __device: Promise.resolve(device),
    matchMedia: (media) => ({ matches: /coarse/.test(media), media, addEventListener() {}, removeEventListener() {} }),
    IntersectionObserver: class_({}),
    ResizeObserver: class_({ begin(tell) { this.tell = tell; }, observe(target) { setImmediate(() => this.tell([{ target, contentRect: target.getBoundingClientRect() }], this)); } }),
    Request: class extends Request { constructor(at, how) { super(typeof at === 'string' ? new URL(at, 'http://localhost/').href : at, how); } },
    fetch: async (input, how) => {
      const url = String(input?.url ?? input);
      if (/^(blob|data):/.test(url)) return web(input, how);
      const found = file(url);
      return found ? new Response(readFileSync(found), { headers: { 'content-type': found.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream' } }) : new Response(null, { status: 404 });
    },
    // What is on a picture changes no program.
    createImageBitmap: async () => bitmap(),
    OffscreenCanvas: class { constructor(width, height) { Object.assign(this, { width, height }); } getContext(kind) { return kind === '2d' ? drawing() : null; } },
  });
  const THREE = await import('three/webgpu');
  THREE.ImageLoader.prototype.load = (_url, done) => { const img = bitmap(); setImmediate(() => done?.(img)); return img; };
}

/** The game's modules, as vite gives them to a browser, and its workers run here between its own steps. */
async function modules() {
  const { createServer } = await import('vite');
  const workers = new Map();
  globalThis.__workerSelf = (n) => workers.get(n);
  const server = await createServer({
    root: APP, configFile: false, mode: 'production', logLevel: 'error', appType: 'custom', oxc: { jsx: { runtime: 'automatic' } },
    define: { 'import.meta.env.DEV': 'false', 'import.meta.env.PROD': 'true', 'import.meta.env.SSR': 'false' },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true },
    plugins: [{ name: 'first-programs:workers', enforce: 'pre', transform: (code, id) => { const own = /[?&]w=(\d+)$/.exec(id); return own ? `const self = globalThis.__workerSelf(${own[1]});${code}` : null; } }],
  });
  const load = (id) => server.ssrLoadModule(id);
  globalThis.Worker = window.Worker = class {
    constructor(at) {
      // One written on the spot (the models' decoder) is a blob, gone as soon as it has started.
      const spot = /^blob:/.test(String(at)) && resolveObjectURL(String(at)), n = workers.size, hears = this.hears = new Set();
      const own = { onmessage: null, postMessage: (data) => setImmediate(() => { this.onmessage?.({ data }); for (const fn of hears) fn({ data }); }), addEventListener: (_, fn) => { own.onmessage = fn; } };
      workers.set(n, this.own = own);
      this.done = spot ? spot.text().then((code) => { new Function('self', code)(own); }) : load(`${new URL(at, 'http://localhost/').pathname.replace(/^\/@fs/, '')}?w=${n}`);
    }
    postMessage(data) { const own = this.own; this.done = this.done.then(() => own.onmessage?.({ data })); }
    addEventListener(type, fn) { if (type === 'message') this.hears.add(fn); }
    removeEventListener(_, fn) { this.hears.delete(fn); }
    terminate() {}
  };
  return load;
}

async function one(tier) {
  const list = [];
  let store = null;
  const drawn = () => { const s = store?.getState(); return !!s && s.worldDrawn && s.isSpawnChunkLoaded; };
  await page(card(list, () => !store?.getState().worldDrawn));
  const load = await modules();
  const said = new Set();
  for (const k of ['warn', 'error']) console[k] = (...a) => said.add(a.map((x) => x?.stack ?? String(x)).join(' ').slice(0, 400));
  process.on('unhandledRejection', (e) => said.add(String(e?.stack ?? e).slice(0, 400)));
  localStorage.setItem('crafty_device', JSON.stringify({ speed: TIERS[tier], at: Date.now() }));
  store = (await load('/src/store/useGameStore.tsx')).useGameStore;
  await load('/src/index.tsx');
  for (const end = Date.now() + PATIENCE; !drawn() && Date.now() < end;) {
    await new Promise((r) => { setTimeout(r, 30); });
    document.querySelector('[data-testid="title-start"]')?.click();
  }
  const at = store.getState().qualityTier;
  if (!drawn() || at !== tier || !list.length) { process.stderr.write(`drawn ${drawn()}, at ${at}, ${list.length} programs\n${[...said].join('\n')}\n`); process.exit(1); }
  // The count of materials made so far, which three writes after a name, is nobody's.
  const text = JSON.stringify(list.map(([how, what]) => JSON.stringify([how, { ...what, label: what.label.replace(/^renderPipeline_|_\d+$/g, '') }])).filter((p, i, all) => all.indexOf(p) === i));
  await new Promise((done) => { process.stdout.write(text, done); });
  process.exit(0);
}
