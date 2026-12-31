#!/usr/bin/env node
/**
 * first-programs.mjs: what the game asks of the graphics card before its first picture, written down for the page to ask at once
 * (src/render/askAhead.ts). `npm run build` ends with it. It runs the whole game, from the title to the world, in Node: no browser and no card, but a
 * page that is only a tree of elements and a card that says yes to everything and keeps what it is asked. Forty seconds.
 *   node scripts/assets/first-programs.mjs [build]     writes build/first-programs.bin and build/next-programs.bin
 * One tier in a process of its own, since the game is made to be started once. A tier that cannot be written is left out, and said: the game is then
 * as slow to start as it was, and no worse. tests/phone/first-visit.mjs says how many of them a real browser took up.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { resolveObjectURL } from 'node:buffer';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '../..'), HERE = fileURLToPath(import.meta.url);
/** Each tier, and how fast a card is that opens on it (src/render/deviceTier.ts). */
const TIERS = { low: 0.1, med: 5, high: 1000 }, PATIENCE = 60_000;
/** A list for each kind of player: a tier on a touch screen, and `med mouse`, `high mouse` on a laptop, whose land, meadow and trees are other programs
 *  (src/render/small.ts). The rare laptop on low takes the phone's. The longest first, `SIDE` at once: each holds more than a gigabyte. */
const KINDS = ['high mouse', 'high', 'med mouse', 'med', 'low'], SIDE = 3;
/** What has to be on the second list: the hero, a village's houses, its people, and what grows round it. */
const AWAITED = [/^hero/, /^place/, /^crowd/, /^grass|^sward/, /^trees/, /^cover/];
/** How long the game runs on after its first picture, ms: until those came and nothing new was asked for in `quiet`, `most` at most. A host's builder is
 *  slow: by the clock alone the list ended there before the first house, and a player waited for each of these on the spot. */
const ON = { quiet: 5000, most: process.env.GITHUB_WORKFLOW === 'CI' ? 0 : 150_000 }; // a landing does not wait for the second list
/** What a player misses most once the world shows, first to last; the great mountain and the clouds are what a first look is of. The rest follow as
 *  the game came to them, a cave's rock and a ship far off among them. */
const MISSED = [/picture$/, /^hero/, /^place/, /^far land/, /^far range|^crown falls|^sky /, /^crowd/, /^Glow/, /^grass|^sward|^trees|^cover/];
/** src/render/askAhead.ts CANVAS. */
const CANVAS = 'the canvas';
/** An iPhone held sideways: what is asked is the same on any screen. */
const [WIDTH, HEIGHT] = [956, 440];

const alone = process.argv[2] === '--one' ? process.argv[3] : null;
// The land's meshes hold half numbers where there are any, and theirs is another program: under an older Node no browser took up the heaviest of the list.
if (!globalThis.Float16Array) { console.error(`first programs: Node ${process.version} knows no Float16Array. package.json says which Node makes the game.`); process.exit(1); }
if (alone) await one(alone);
else {
  const lists = [], left = [...KINDS];
  const write = (tier) => new Promise((done) => {
    execFile(process.execPath, ['--no-warnings', HERE, '--one', tier], { cwd: APP, timeout: PATIENCE + ON.most + 20_000, maxBuffer: 1e8 }, (e, said, errors) => {
      if (e) console.log(`first programs, ${tier}: NOT WRITTEN, a first visit waits longer for its world. ${(errors || e.message).trim().split('\n').slice(0, 12).join('\n')}`);
      let list = { at: [], after: [], spot: [] };
      if (!e) try { list = JSON.parse(said); } catch { console.log(`first programs, ${tier}: NOT WRITTEN, something else was printed: ${said.slice(0, 300)}`); }
      if (list.never?.length) console.log(`first programs, ${tier}: never asked for ${list.never.join(' ')}, though it was waited for: a first visit waits for them, and every build ${ON.most / 1000} s for nothing`);
      done(lists[KINDS.indexOf(tier)] = [tier, list]);
    });
  });
  await Promise.all(Array.from({ length: SIDE }, async () => { while (left.length) await write(left.shift()); }));
  const label = (program) => JSON.parse(program)[1].label, longest = (a, b) => b.length - a.length;
  // What the card would have to build on the spot, with the page standing still, goes before all.
  const spot = new Set(lists.flatMap(([, list]) => list.spot)), held = (program) => (spot.has(program) ? 0 : 1);
  const missed = (program) => { const n = MISSED.findIndex((what) => what.test(label(program))); return n < 0 ? MISSED.length : n; };
  const met = new Map(); // when the game first came to it
  for (const [, list] of lists) list.after.forEach((program, i) => met.set(program, Math.min(met.get(program) ?? Infinity, i)));
  // The first picture waits for the last of its own, so the longest to build goes first.
  for (const [file, of, order] of [['first', 'at', (a, b) => held(a) - held(b) || longest(a, b)], ['next', 'after', (a, b) => held(a) - held(b) || missed(a) - missed(b) || (missed(a) < MISSED.length ? longest(a, b) : met.get(a) - met.get(b))]]) {
    const programs = [...new Set(lists.flatMap(([, list]) => list[of]))].sort(order);
    const at = Object.fromEntries(lists.map(([tier, list]) => [tier, programs.flatMap((p, i) => (list[of].includes(p) ? [i] : []))]));
    // Programs share most of their lines, too far apart for gzip to see: each line is written once, and a text as runs of them, [first, how many, ...].
    const lines = [], written = new Map();
    const runs = (code) => code.split('\n').reduce((out, line) => {
      let i = written.get(line);
      if (i === undefined) written.set(line, i = lines.push(line) - 1);
      if (out.length && out.at(-2) + out.at(-1) === i) out[out.length - 1] += 1; else out.push(i, 1);
      return out;
    }, []);
    const packed = gzipSync(JSON.stringify({ programs: programs.map((p) => JSON.parse(p, (k, v) => (k === 'code' ? runs(v) : v))), lines, at, soon: programs.filter((p) => !held(p) || missed(p) < MISSED.length).length }), { level: 9 });
    writeFileSync(join(resolve(process.argv[2] ?? join(APP, 'build')), `${file}-programs.bin`), packed);
    console.log(`${file} programs: ${lists.map(([tier]) => `${at[tier].length} at ${tier}`).join(', ')}, ${Math.round(packed.length / 1024)} KB on the line\n  ${[...new Set(programs.map(label))].join(', ')}`);
  }
  console.log(`  ${(performance.now() / 1000).toFixed(1)} s`);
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

/** A card that keeps what it is asked for: in the list that `where` gives at the time, and in `spot` too what it is to build on the spot. */
function card(where, spot) {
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
    if (what.label) where().push([how, written(what)]); // the speed test's own (render/deviceTest.ts) has no name
    return anything({ label: what.label });
  };
  device.createRenderPipeline = (what) => {
    if (what.label) { const one = ['createRenderPipelineAsync', written(what)]; where().push(one); spot.push(one); }
    return anything({ label: what.label });
  };
  const adapter = { features: device.features, limits: device.limits, info: { vendor: '', architecture: '', device: '', description: '', isFallbackAdapter: false }, isFallbackAdapter: false, requestDevice: async () => device };
  return { device, adapter };
}

/** A picture's width and height, from its own first bytes: AVIF, WebP, PNG or JPEG. */
function sizeOf(bytes) {
  const b = Buffer.from(bytes), ispe = b.indexOf('ispe'), kind = b.toString('latin1', 12, 16);
  if (ispe > 0) return [b.readUInt32BE(ispe + 8), b.readUInt32BE(ispe + 12)];
  if (b.toString('latin1', 1, 4) === 'PNG') return [b.readUInt32BE(16), b.readUInt32BE(20)];
  if (kind === 'VP8X') return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
  if (kind === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  if (kind === 'VP8L') { const n = b.readUInt32LE(21); return [(n & 0x3fff) + 1, ((n >> 14) & 0x3fff) + 1]; }
  for (let i = 2; b[0] === 0xff && i < b.length - 9; i += 2 + b.readUInt16BE(i + 2)) if (b[i + 1] >= 0xc0 && b[i + 1] <= 0xc3) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
  return [256, 256];
}

/** The parts of a page the game looks for. */
async function page({ device, adapter }, touch) {
  const { JSDOM } = await import('jsdom');
  const { window } = new JSDOM(readFileSync(join(APP, 'index.html'), 'utf8'), { url: 'http://localhost/', pretendToBeVisual: true });
  const give = (names) => { for (const [k, value] of Object.entries(names)) for (const at of [globalThis, window]) Object.defineProperty(at, k, { value, configurable: true, writable: true }); };
  // Node keeps its own URL, Blob and fetch.
  for (const k of Object.getOwnPropertyNames(window)) if (!(k in globalThis)) Object.defineProperty(globalThis, k, { value: window[k], configurable: true, writable: true });
  const { navigator, localStorage, sessionStorage, Event, CustomEvent, EventTarget } = window;
  Object.assign(globalThis, { window, self: globalThis, Event, CustomEvent, EventTarget });
  for (const k of ['addEventListener', 'removeEventListener', 'dispatchEvent']) globalThis[k] = window[k].bind(window);
  Object.defineProperty(navigator, 'gpu', { value: { requestAdapter: async () => adapter, getPreferredCanvasFormat: () => CANVAS, wgslLanguageFeatures: new Set() } });
  for (const [k, value] of Object.entries({ navigator, localStorage, sessionStorage })) Object.defineProperty(globalThis, k, { value, configurable: true });
  const class_ = (o) => class { constructor(...how) { o.begin?.call(this, ...how); } observe(el) { o.observe?.call(this, el); } unobserve() {} disconnect() {} };
  // What is on a picture changes no program.
  const bitmap = (bytes) => { const [width, height] = sizeOf(bytes); return { width, height, data: new Uint8ClampedArray(width * height * 4), close() {} }; };
  const pixels = (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) });
  const drawing = () => anything({ measureText: () => ({ width: 10 }), getImageData: (_x, _y, w, h) => pixels(w, h), createImageData: pixels });
  let screen;
  window.HTMLCanvasElement.prototype.getContext = function getContext(kind) {
    if (kind === '2d') return drawing();
    return kind === 'webgpu' ? { canvas: this, configure() {}, unconfigure() {}, getCurrentTexture: () => (screen ??= device.createTexture({ size: [WIDTH, HEIGHT], format: CANVAS })) } : null;
  };
  // A laptop's game stands still until it has the mouse and its window the focus.
  let holds = null;
  const doc = window.document, lock = (el) => { holds = el; doc.dispatchEvent(new Event('pointerlockchange')); };
  if (!touch) {
    Object.defineProperty(doc, 'pointerLockElement', { get: () => holds });
    Object.assign(doc, { hasFocus: () => true, exitPointerLock: () => lock(null) });
    window.HTMLElement.prototype.requestPointerLock = async function requestPointerLock() { lock(this); };
  }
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
    matchMedia: (media) => ({ matches: (touch ? /coarse/ : /pointer: fine/).test(media), media, addEventListener() {}, removeEventListener() {} }),
    IntersectionObserver: class_({}),
    ResizeObserver: class_({ begin(tell) { this.tell = tell; }, observe(target) { setImmediate(() => this.tell([{ target, contentRect: target.getBoundingClientRect() }], this)); } }),
    Request: class extends Request { constructor(at, how) { super(typeof at === 'string' ? new URL(at, 'http://localhost/').href : at, how); } },
    fetch: async (input, how) => {
      const url = String(input?.url ?? input);
      if (/^(blob|data):/.test(url)) return web(input, how);
      const found = file(url);
      return found ? new Response(readFileSync(found), { headers: { 'content-type': found.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream' } }) : new Response(null, { status: 404 });
    },
    createImageBitmap: async (blob) => bitmap(blob.arrayBuffer ? await blob.arrayBuffer() : []),
    Path2D: function Path2D() { return anything(); },
    ImageData: class { constructor(data, width, height) { Object.assign(this, { data, width, height }); } },
    OffscreenCanvas: class { constructor(width, height) { Object.assign(this, { width, height }); } getContext(kind) { return kind === '2d' ? drawing() : null; } },
  });
  const THREE = await import('three/webgpu');
  THREE.ImageLoader.prototype.load = (url, done) => { const found = file(url), img = bitmap(found ? readFileSync(found) : []); setImmediate(() => done?.(img)); return img; };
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
      const own = { location: { href: String(at) }, onmessage: null, postMessage: (data) => setImmediate(() => { this.onmessage?.({ data }); for (const fn of hears) fn({ data }); }), addEventListener: (_, fn) => { own.onmessage = fn; } };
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

async function one(kind) {
  const [tier, mouse] = kind.split(' ');
  const at = [], after = [], spot = [];
  let store = null;
  const drawn = () => { const s = store?.getState(); return !!s && s.worldDrawn && s.isSpawnChunkLoaded; };
  await page(card(() => (store?.getState().worldDrawn ? after : at), spot), !mouse);
  const load = await modules();
  const said = new Set();
  for (const k of ['log', 'info', 'warn', 'error']) console[k] = (...a) => said.add(a.map((x) => x?.stack ?? String(x)).join(' ').slice(0, 400));
  // What this page lacks, some corner of the game trips over, as it would in a poor browser: the rest goes on.
  for (const k of ['unhandledRejection', 'uncaughtException']) process.on(k, (e) => said.add(String(e?.stack ?? e).slice(0, 400)));
  localStorage.setItem('crafty_device', JSON.stringify({ speed: TIERS[tier], at: Date.now() }));
  store = (await load('/src/store/useGameStore.tsx')).useGameStore;
  // Held: a frame takes a tenth of a second here, so on a slow builder the game stepped down, and the list of the tier it had left was thrown away.
  store.setState({ qualityTier: tier, setQualityTier() {}, pictureHeld: true });
  await load('/src/index.tsx');
  for (const end = Date.now() + PATIENCE; !drawn() && Date.now() < end;) {
    await new Promise((r) => { setTimeout(r, 30); });
    document.querySelector('[data-testid="title-start"]')?.click();
  }
  const missing = () => AWAITED.filter((what) => !after.concat(at).some(([, { label }]) => what.test(label.replace('renderPipeline_', ''))));
  for (let n = 0, end = Date.now() + ON.most, last = Date.now(); drawn() && Date.now() < end && (Date.now() - last < ON.quiet || missing().length);) {
    await new Promise((r) => { setTimeout(r, 100); });
    if (after.length > n) [n, last] = [after.length, Date.now()];
  }
  const opened = store.getState().qualityTier;
  if (!drawn() || opened !== tier || !at.length) { process.stderr.write(`drawn ${drawn()}, at ${opened}, ${at.length} programs\n${[...said].join('\n')}\n`); process.exit(1); }
  // The count of materials made so far, which three writes after a name, is nobody's.
  const once = (list, but = []) => [...new Set(list.map(([how, what]) => JSON.stringify([how, { ...what, label: what.label.replace(/^renderPipeline_|_\d+$/g, '') }])))].filter((p) => !but.includes(p));
  const text = JSON.stringify({ at: once(at), after: once(after, once(at)), spot: once(spot), never: ON.most ? missing().map(String) : [] });
  await new Promise((done) => { process.stdout.write(text, done); });
  process.exit(0);
}
