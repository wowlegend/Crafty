#!/usr/bin/env node
/**
 * `npm run draw`: a picture of a piece of the game in a few seconds, with no browser and no graphics card, by the game's own
 * WebGPU renderer (render/webgpuRenderer.js), its materials, its photographed surfaces, its models and its scenes.
 *
 *   npm run draw -- scene.tsx [--out pic.png] [--size 960x540] [--time 2] [--drawn 12] [--film 4 [--fps 30]] [--finish] [--wgsl]
 *
 * scene.tsx is one file, anywhere. It default-exports a function of { THREE, scene, camera, renderer, model, day, world }, which
 * fills the scene and may return a React element that is mounted in it. It imports the game by '/src/...':
 *
 *   import { Rock } from '/src/missions/pieces.tsx';
 *   export default ({ day, model, scene }) => {
 *     day();                                       // a noon sun with shadows, sky light and grass
 *     return <Rock look={{ kind: 'rock', color: '#8a8f98' }} />;
 *   };
 *
 * The land itself, with its village, trees, sky and sea, from (x, z) or from `eye`, at an hour of the day, in 15 seconds:
 *
 *   export default ({ world }) => world({ x: 0, z: 40, look: [0, 50, 0], hour: 9 });
 *
 * A film of it: --film 4 --fps 30 --out clip.mp4 draws four seconds, frame by frame, with the game's clocks held to the film's
 * (needs ffmpeg; about two frames a second). The scene moves what it likes in a useFrame, the camera too, and may wait for
 * globalThis.__filming, which is true once the film rolls.
 *
 * `await model('hub-smith')` is src/render/models/hub-smith.glb. --time runs that many seconds of frames first, and --drawn draws so many
 * of them: only then are the leaves and blades that others hide left out, without which a dense wood stands half bare. --finish adds
 * the game's own last step (render/nodePostFx.jsx: bloom, grade, anti-aliasing, vignette). --wgsl writes every mesh's
 * shader beside the picture. DRAW_SEARCH='grass=small' before the command is what the page's address asks for. A shader that does not compile says so and exits 1.
 * A scene may also export `after`, a function of { THREE, renderer, scene, camera, width, height, frame }, run once the picture is taken: `frame()` is
 * another picture of the same moment, as RGBA bytes. What it answers with, { name: { data, width, height, channels } }, lies beside the picture as pic-name.png, and anything else as
 * pic-name.json.
 * It draws on the processor where there is no card, so how long a frame takes says nothing about the game.
 */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { resolveObjectURL } from 'node:buffer';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
/** Chrome's own WebGPU as a Node module, a picture decoder and a canvas to write on. 180 MB, so they are fetched on the first use and kept out of
 *  package.json, which every machine installs. */
const TOOLS = join(APP, 'node_modules/.cache/crafty-draw');
const SCENE = 'virtual:scene', SCENE_FILE = join(APP, 'src/draw-scene.tsx');
const NEEDS = ['webgpu@0.6.2', 'sharp@0.35.1', '@napi-rs/canvas@1.2.1'];

/** Fetch what is missing, beside its place and moved there whole: two drawings that start together never read half of it. */
export function fetchTools() {
  const whole = () => NEEDS.every((n) => existsSync(join(TOOLS, 'node_modules', n.replace(/@[^@]*$/, ''))));
  if (whole()) return;
  console.error(`draw: fetching ${NEEDS.join(' and ')}, once`);
  const own = `${TOOLS}-${process.pid}`;
  execFileSync('npm', ['install', '--prefix', own, '--no-audit', '--no-fund', '--silent', ...NEEDS], { stdio: 'inherit' });
  if (!whole()) {
    rmSync(TOOLS, { recursive: true, force: true });
    try { renameSync(own, TOOLS); return; } catch { /* another put its own there in between */ }
  }
  rmSync(own, { recursive: true, force: true });
}

async function tools() {
  fetchTools();
  const from = createRequire(join(TOOLS, 'x.js'));
  const [webgpu, sharp, paper] = await Promise.all(['webgpu', 'sharp', '@napi-rs/canvas'].map((n) => import(pathToFileURL(from.resolve(n)).href)));
  return { webgpu, sharp: sharp.default, paper: paper.default ?? paper };
}

/** The parts of a page the game's modules and three look for. */
async function page({ webgpu, sharp, paper }, width, height) {
  const { JSDOM } = await import('jsdom');
  const { window } = new JSDOM('<!doctype html><canvas></canvas>', { url: `http://localhost/?${process.env.DRAW_SEARCH ?? ''}`, pretendToBeVisual: true });
  // Node keeps its own URL, Blob and fetch.
  for (const k of Object.getOwnPropertyNames(window)) if (!(k in globalThis)) Object.defineProperty(globalThis, k, { value: window[k], configurable: true, writable: true });
  Object.assign(globalThis, webgpu.globals, { window, self: globalThis, addEventListener: window.addEventListener.bind(window), removeEventListener: window.removeEventListener.bind(window), dispatchEvent: window.dispatchEvent.bind(window) });
  const gpu = webgpu.create([]);
  Object.defineProperty(window.navigator, 'gpu', { value: gpu, configurable: true });
  Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true });
  globalThis.matchMedia = window.matchMedia = (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} });
  window.__craftySkyAtOnce = true; // the clouds whole in the first frame, as local-eyes.mjs has them: a still has too few to gather them in

  // A picture or a model by its address on the site, or as a blob a model carries inside it.
  const onDisk = (url) => {
    const p = decodeURIComponent(new URL(url, 'http://localhost/').pathname);
    return [join(APP, 'public', p), join(APP, p), p.replace(/^\/@fs/, '')].find((f) => existsSync(f));
  };
  globalThis.Request = class extends Request { constructor(at, how) { super(typeof at === 'string' ? new URL(at, 'http://localhost/').href : at, how); } };
  const webFetch = globalThis.fetch;
  globalThis.fetch = window.fetch = awaited(async (input, init) => {
    const url = String(input?.url ?? input);
    if (/^(blob|data):/.test(url)) return webFetch(input, init);
    const file = onDisk(url);
    return file ? new Response(readFileSync(file)) : new Response(null, { status: 404 });
  });
  globalThis.createImageBitmap = window.createImageBitmap = awaited(async (blob) => {
    const { data, info } = await sharp(Buffer.from(await blob.arrayBuffer())).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    return { width: info.width, height: info.height, data, close() {} };
  });
  // A canvas the game writes a name or a rune on, and the one the ground's worker cuts its pictures with.
  const papers = new WeakMap();
  const paperOf = (el) => {
    let own = papers.get(el);
    if (!own || own.width !== el.width || own.height !== el.height) papers.set(el, own = paper.createCanvas(el.width, el.height));
    return own;
  };
  globalThis.Path2D = window.Path2D = paper.Path2D;
  // One pen for the life of a canvas, as in a browser: whoever keeps it writes on the sheet of the size it has now (render/paintedTexture.ts).
  const pens = new WeakMap(), penOf = (el) => {
    if (!pens.has(el)) pens.set(el, new Proxy({}, {
      get: (_, k) => { const pen = paperOf(el).getContext('2d'), v = pen[k]; return typeof v === 'function' ? v.bind(pen) : v; },
      set: (_, k, v) => { paperOf(el).getContext('2d')[k] = v; return true; },
    }));
    return pens.get(el);
  };
  window.HTMLCanvasElement.prototype.getContext = function getContext(kind) { return kind === '2d' ? penOf(this) : null; };
  for (const [name, file] of [['Grenze', 'grenze-600'], ['Alegreya Sans', 'alegreya-sans-700'], ['XiaoWei Core', 'xiaowei-core'], ['PuHuiTi Core', 'puhuiti-core']]) paper.GlobalFonts.registerFromPath(join(APP, `public/fonts/${file}.woff2`), name);
  // The workers' own (src/world/groundSheets.job.ts, render/trees/leafLayers.ts): a copy of a picture or a part, read back.
  globalThis.OffscreenCanvas = class {
    constructor(w, h) { Object.assign(this, { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }); }
    getContext() {
      const pen = paper.createCanvas(this.width, this.height).getContext('2d');
      let copied = false;
      const own = {
        drawImage: (from, x, y, w = from.width, h = from.height, tx = 0, ty = 0, tw = w, th = h) => {
          copied = true;
          if (tw === w && th === h) { for (let j = 0; j < h; j++) this.data.set(from.data.subarray(((y + j) * from.width + x) * 4, ((y + j) * from.width + x + w) * 4), ((ty + j) * this.width + tx) * 4); return; }
          const within = (v, n) => Math.min(n - 1, Math.max(0, v));
          for (let j = 0; j < th; j++) for (let i = 0; i < tw; i++) {
            const u = within((i + 0.5) * w / tw - 0.5, w), v = within((j + 0.5) * h / th - 0.5, h), i0 = Math.floor(u), j0 = Math.floor(v), fu = u - i0, fv = v - j0;
            const at = (a, b) => ((y + within(b, h)) * from.width + x + within(a, w)) * 4, o = ((ty + j) * this.width + tx + i) * 4, d = from.data;
            for (let c = 0; c < 4; c++) this.data[o + c] = (d[at(i0, j0) + c] * (1 - fu) + d[at(i0 + 1, j0) + c] * fu) * (1 - fv) + (d[at(i0, j0 + 1) + c] * (1 - fu) + d[at(i0 + 1, j0 + 1) + c] * fu) * fv;
          }
        },
        getImageData: (...at) => (copied ? { data: this.data } : pen.getImageData(...at)),
      };
      // What is drawn by hand there (missions/giant/giantSheet.ts) is drawn on paper.
      return new Proxy(pen, { get: (on, k) => own[k] ?? (typeof on[k] === 'function' ? on[k].bind(on) : on[k]), set: (on, k, v) => { on[k] = v; return true; } });
    }
  };
  // three hands a picture to the card by a call only a browser's own pictures can take.
  const queue = webgpu.globals.GPUQueue.prototype;
  queue.copyExternalImageToTexture = function copy({ source, flipY }, to, size) {
    const [w, h] = Array.isArray(size) ? size : [size.width, size.height];
    let data = source.data ?? papers.get(source)?.data();
    if (flipY) { const row = w * 4, up = new Uint8Array(data.length); for (let y = 0; y < h; y++) up.set(data.subarray(y * row, (y + 1) * row), (h - 1 - y) * row); data = up; }
    this.writeTexture({ texture: to.texture, mipLevel: to.mipLevel, origin: to.origin }, data, { bytesPerRow: w * 4, rowsPerImage: h }, [w, h]);
  };

  // The page's screen: a texture this can read back, so what is drawn takes the same way out as in a browser.
  const canvas = window.document.querySelector('canvas');
  Object.assign(canvas, { width, height });
  let screen = null, card = null;
  canvas.getContext = () => ({
    canvas,
    configure({ device, format }) {
      card = device;
      const use = webgpu.globals.GPUTextureUsage;
      screen ??= device.createTexture({ size: [width, height], format, usage: use.RENDER_ATTACHMENT | use.COPY_SRC | use.TEXTURE_BINDING });
    },
    unconfigure() {},
    getCurrentTexture: () => screen,
  });
  /** The screen's pixels, four bytes each, from the top. */
  const read = async () => {
    const row = Math.ceil(width * 4 / 256) * 256, use = webgpu.globals.GPUBufferUsage;
    const buffer = card.createBuffer({ size: row * height, usage: use.COPY_DST | use.MAP_READ });
    const go = card.createCommandEncoder();
    go.copyTextureToBuffer({ texture: screen }, { buffer, bytesPerRow: row }, [width, height]);
    card.queue.submit([go.finish()]);
    await buffer.mapAsync(webgpu.globals.GPUMapMode.READ);
    const raw = new Uint8Array(buffer.getMappedRange()), px = new Uint8Array(width * height * 4), swap = screen.format.startsWith('bgra');
    for (let y = 0; y < height; y++) px.set(raw.subarray(y * row, y * row + width * 4), y * width * 4);
    for (let k = 0; k < px.length; k += 4) { if (swap) [px[k], px[k + 2]] = [px[k + 2], px[k]]; px[k + 3] = 255; }
    buffer.unmap();
    return px;
  };
  return { canvas, read };
}

/** What the page has asked for and not yet got: files, and pictures being unpacked. A slow machine's last two monsters were once missing from the cast. */
const coming = new Set();
const awaited = (ask) => (...a) => { const got = ask(...a), done = () => coming.delete(got); coming.add(got); got.then(done, done); return got; };
const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });

export async function draw(file, { width = 960, height = 540, time = 0, drawn = 0, wgsl = false, finish = false, film = null, parts = [], packed = false } = {}) {
  const kit = await tools();
  const { canvas, read } = await page(kit, width, height);
  const { createServer } = await import('vite');
  const workers = new Map(), busy = new Set();
  let modules = 0; // modules read so far: a part of the game that comes by itself later is still on its way while this grows
  globalThis.__workerSelf = (f) => workers.get(f);
  const server = await createServer({
    root: APP, configFile: false, logLevel: 'error', appType: 'custom', oxc: { jsx: { runtime: 'automatic' } },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true },
    // The scene is read as if it lay in src/, so it finds the game and its packages from wherever it is.
    plugins: [{ name: 'draw:scene', enforce: 'pre', resolveId: (id) => (id === SCENE ? SCENE_FILE : null), load: (id) => (id === SCENE_FILE ? readFileSync(file, 'utf8') : null),
      transform: (code, id) => {
        modules += 1;
        if (id.endsWith('/render/stagedDraws.ts')) return code.replace(/BUILD_MS = \d+/, 'BUILD_MS = Infinity'); // a picture waits for all of it
        const own = /[?&]w=(\d+)$/.exec(id);
        return own ? `const self = globalThis.__workerSelf(${own[1]});${code}` : null;
      } }],
  });
  try {
    /** By the file's own name, ending found: a file moves to TypeScript and is still here, and is never loaded twice. */
    const load = (id) => server.ssrLoadModule(id + (['.tsx', '.ts', '.jsx', '.js'].find((end) => existsSync(join(APP, id + end))) ?? ''));
    // The game's workers, run here between its own steps: each hears its messages in order and answers the same way.
    globalThis.Worker = class {
      constructor(at) {
        // One written on the spot (the models' decoder) is a blob, gone as soon as it has started.
        const spot = /^blob:/.test(String(at)) && resolveObjectURL(String(at));
        const file = new URL(at, 'http://localhost/').pathname.replace(/^\/@fs/, ''), n = workers.size; // each its own copy of the file, as in a page
        const own = { location: { href: String(at) }, onmessage: null, postMessage: (data) => setImmediate(() => { this.onmessage?.({ data }); for (const fn of this.heard) fn({ data }); }), addEventListener: (_, fn) => { own.onmessage = fn; } };
        this.heard = new Set();
        workers.set(n, own);
        this.done = spot ? spot.text().then((code) => { new Function('self', code)(own); }) : load(`${file}?w=${n}`);
        this.postMessage = (data) => { this.done = this.done.then(() => own.onmessage?.({ data })).catch((e) => console.error(e)); };
        busy.add(this);
      }
      addEventListener(type, fn) { if (type === 'message') this.heard.add(fn); }
      removeEventListener(_, fn) { this.heard.delete(fn); }
      terminate() { busy.delete(this); }
    };
    const THREE = await import('three/webgpu');
    THREE.ImageLoader.prototype.load = function loadPicture(url, done, _progress, failed) {
      const img = {};
      fetch(this.manager.resolveURL(this.path ? this.path + url : url)).then(async (r) => {
        if (!r.ok) throw new Error(`draw: no picture at ${url}`);
        Object.assign(img, await createImageBitmap(await r.blob()));
        done?.(img);
      }).catch((e) => { console.error(e.message); failed?.(e); });
      return img;
    };
    await (await load('/src/world/blockTexels')).loadBlockTexels();
    const { createWebGPURenderer } = await load('/src/render/webgpuRenderer');
    const renderer = await createWebGPURenderer({ canvas, antialias: !finish, depth: !finish });
    // The models' pictures stay plain unless asked: a processor takes seconds to pack one model's, and the picture is the same.
    (await load('/src/render/packer')).packWith(packed ? renderer : {});
    renderer.setSize(width, height, false);
    renderer.shadowMap.enabled = true;
    renderer.toneMapping = THREE.NeutralToneMapping; // render/createdRenderer.js
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(45, width / height, 0.05, 2000);
    camera.position.set(2.4, 1.8, 3.6);
    camera.lookAt(0, 0.5, 0);

    let loading = 0;
    THREE.DefaultLoadingManager.onStart = () => { loading = 1; };
    THREE.DefaultLoadingManager.onLoad = () => { loading = 0; };
    /** Until nothing has been on its way, nor mounted, for a few looks in a row. */
    const settle = async () => {
      for (let still = 0, was = -1; still < 5;) {
        await wait(16);
        await Promise.allSettled([...coming]);
        await Promise.all([...busy].map((w) => w.done));
        let n = modules;
        scene.traverse(() => { n++; });
        still = loading || coming.size || n !== was ? 0 : still + 1;
        was = n;
      }
    };
    const model = async (name) => (await (await load('/src/render/modelLoader')).loadModel(`/src/render/models/${name}.glb`)).scene;
    const day = () => {
      scene.background = new THREE.Color('#9cc7e8');
      const sun = Object.assign(new THREE.DirectionalLight('#fff2d8', 3.4), { castShadow: true });
      sun.position.set(4, 6, 5);
      sun.shadow.mapSize.set(2048, 2048);
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#7fae5a', roughness: 1 }));
      ground.receiveShadow = true;
      scene.add(sun, new THREE.HemisphereLight('#bfe0ff', '#7a6a50', 1.4), ground);
    };

    // three tells of a shader that will not compile and carries on without the thing it drew.
    const broken = new Set(), told = console.error, warned = console.warn;
    console.warn = (...a) => { if (a[0] instanceof Error || /did not load/.test(String(a[0]))) broken.add(a.map(String).join(' ')); warned(...a); };
    console.error = (...a) => { const line = a.map(String).join(' '); if (a.some((x) => x instanceof Error) || /WebGPU \w*Error|TSL:|THREE\.\w+: .*(?:rror|ailed)/.test(line)) { if (broken.has(line)) return; broken.add(line); } told(...a); };

    const world = async ({ x = 0, z = 40, eye = null, look = [0, 50, 0], hour = 10, tier = 'high', store = {} } = {}) => {
      const at = ['/src/world/Terrain', '/src/render/Atmosphere', '/src/render/lightPool', '/src/render/sunCascades', '/src/render/WaterSurface', '/src/world/FarFieldSlot', '/src/store/useGameStore', '/src/audio/SoundManager', '/src/world/climate', '/src/render/WeatherSystem', '/src/render/quality', '/src/render/heldLook', '/src/render/mood'];
      const [{ MinecraftWorld }, { Atmosphere }, { PointLightPool }, { CASCADE_SPLITS }, { WaterSurface }, { FarFieldSlot }, { useGameStore }, { SoundProvider }, { surfaceBlockAt }, { WeatherSystem }, { TIERS }, { paintHeldSky }, { skyFrameRef }] = await Promise.all(at.map(load));
      const [{ createElement: h, Suspense }, { Physics }, { useFrame }] = await Promise.all([import('react'), import('@react-three/rapier'), import('@react-three/fiber')]);
      const Mirrored = () => { useFrame(() => { paintHeldSky(skyFrameRef.current); }); return null; }; // the hands paint it in the game (render/ViewmodelLayer.tsx)
      (await load('/src/world/groundLook')).fetchGround();
      const from = eye ?? [x, surfaceBlockAt(x, z).groundY + 1.7, z], e = (TIERS[tier].renderDistance + 0.5) * 16, size = TIERS[tier].shadowMapSize;
      useGameStore.setState({ playerPosition: { x: from[0], y: from[1], z: from[2] }, gameStarted: true, qualityTier: tier, ...store });
      useGameStore.getState().setTimeOfDay(hour / 24);
      Object.assign(camera, { fov: +(process.env.FOV ?? 70), far: 3000 });
      camera.updateProjectionMatrix();
      camera.position.set(...from);
      camera.lookAt(...look);
      return h(Suspense, { fallback: null },
        h(Atmosphere, { cascadeSplits: CASCADE_SPLITS[tier] ?? null, shadowConfig: { mapSize: [size, size], extent: e, camera: { left: -e, right: e, top: e, bottom: -e, near: 0.1, far: 400 } } }),
        h(PointLightPool), h(Mirrored), h(WeatherSystem), h(WaterSurface), h(FarFieldSlot, { renderDistance: TIERS[tier].renderDistance }),
        h(SoundProvider, null, h(Physics, { paused: true }, h(MinecraftWorld))));
    };

    const { default: fill, after } = await load(SCENE);
    let element = await fill({ THREE, scene, camera, renderer, model, day, world });
    if (typeof element !== 'object') element = null;
    // Frames before the last run the scene and are not drawn: a frame costs the processor a tenth of a second.
    const onScreen = renderer.render;
    // The pictures the game paints for itself on the way (the clouds, the far trees) are drawn all the same: they are painted once.
    renderer.render = (what, ...how) => { if (what !== scene && renderer.getRenderTarget()) onScreen.call(renderer, what, ...how); };
    let step = () => {};
    let shoot = () => renderer.render(scene, camera);
    if (element || finish) {
      const [{ createRoot, extend }, React] = await Promise.all([import('@react-three/fiber'), import('react')]);
      const Finish = finish ? (await load('/src/render/nodePostFx')).NodePostFX : null;
      (await load('/src/store/useGameStore')).useGameStore.setState({ gameStarted: true, worldDrawn: true }); // no title to build behind
      const { TIERS: ROWS } = await load('/src/render/quality'), { useGameStore: S } = await load('/src/store/useGameStore');
      const Finishing = () => { const tier = S((s) => s.qualityTier); return React.createElement(Finish, { withAmbient: ROWS[tier].ambient }); };
      extend(THREE);
      const root = createRoot(canvas);
      await root.configure({ gl: renderer, scene, camera, shadows: 'percentage', frameloop: 'never', size: { width, height, top: 0, left: 0 }, dpr: 1 });
      renderer.toneMapping = THREE.NeutralToneMapping;
      const store = root.render(React.createElement(React.Fragment, null, element, Finish && React.createElement(Finishing)));
      step = shoot = (t) => store.getState().advance(t);
    }
    await settle();
    let t = 0;
    // As in a browser: three writes a program by the pictures that are there when a thing is first drawn, and there most are still on their way. Every cloud had steps
    // on the page for weeks, and was smooth here.
    if (finish) { const only = renderer.render; renderer.render = onScreen; for (let k = 0; k < 2; k++) { shoot(t); await wait(0); } renderer.render = only; }
    // What comes asks for more once a frame has seen it (the land, piece by piece): until thirty frames bring nothing new, for the far trees are
    // looked after only every twelfth. Answers how many things there are.
    const allHere = async () => {
      let things = 0;
      for (let k = 0, was = -1, same = 0; k < 160 && same < 30; k++) { await settle(); step(t); let n = things = 0; scene.traverse((o) => { things++; n += 1 + (o.visible ? 1 + (Number.isFinite(o.geometry?.instanceCount) ? o.geometry.instanceCount : 0) : 0); }); same = n === was ? same + 1 : 0; was = n; }
      await settle();
      return things;
    };
    // The seconds asked for run once all is here, and anew for what comes in them: a monster whose body comes after them never rises out of the
    // ground (render/MobModel.tsx), and on a slow disk the picture of the cast was without its zombie and its skeleton.
    for (let things = await allHere(), had = -1, runs = 0; time && things > had && runs < 3; runs++) {
      for (const end = t + time; t < end; t += 1 / 60) { step(t); if (Math.round(t * 60) % 15 === 0) await wait(0); }
      had = things;
      things = await allHere();
    }
    if (drawn) {
      renderer.render = onScreen;
      for (let k = 0; k < drawn; k++) { t += 1 / 30; shoot(t); await wait(0); }
    }
    if (film) {
      const from = performance.now(), begun = t;
      const clip = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${width}x${height}`, '-r', String(film.fps), '-i', '-', '-c:v', 'libx264', '-crf', '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', film.out], { stdio: ['pipe', 'inherit', 'inherit'] });
      const closed = new Promise((done, failed) => { clip.on('close', (code) => (code === 0 ? done() : failed(new Error(`draw: ffmpeg ${code}`)))); clip.on('error', failed); });
      performance.now = () => from + (t - begun) * 1000;
      renderer.render = onScreen; // every step is drawn: what the world builds as it goes is only there once it has been
      globalThis.__filming = true;
      for (let k = 0; k < film.seconds * film.fps; k++) {
        t += 1 / film.fps;
        shoot(t);
        await wait(0);
        if (!clip.stdin.write(await read())) await new Promise((r) => { clip.stdin.once('drain', r); });
      }
      clip.stdin.end();
      await closed;
    }
    renderer.render = onScreen;
    // Twice: what looks at the last frame has one to look at.
    for (let k = 0; k < (finish ? 8 : 2); k++) { shoot(t); t += 1 / 60; await wait(0); }
    const px = await read();
    // Which of `parts` the picture holds: `share` of its pixels change when what bears that name is not drawn (its shadow
    // aside), beyond what changes by itself between two frames, `light` is how bright those are, and `dark` how many of them
    // are as good as black. The clock is held meanwhile, or a creature's own breath would count.
    const held = performance.now(), clock = performance.now;
    if (parts.length) performance.now = () => held;
    const frame = async () => { shoot(t); await wait(0); return read(); };
    const later = async () => { for (let i = 0; i < 3 && finish; i++) { shoot(t); await wait(0); } return frame(); };
    const apart = (a, b) => {
      let n = 0, light = 0, dark = 0;
      for (let k = 0; k < a.length; k += 4) if (Math.abs(a[k] - b[k]) + Math.abs(a[k + 1] - b[k + 1]) + Math.abs(a[k + 2] - b[k + 2]) > 36) { n++; light += a[k] + a[k + 1] + a[k + 2]; if (Math.max(a[k], a[k + 1], a[k + 2]) < 28) dark++; }
      return { share: n / (width * height), light: n ? light / n / 765 : 0, dark: n ? dark / n : 0 };
    };
    const seen = {};
    for (const part of parts) {
      // A body is drawn with the others of its kind, by a mesh that is none of its own (render/crowd.ts): it goes when what it stands on is out of sight.
      const its = [], bodies = [];
      scene.traverse((o) => { if (o.name === part || o.name.startsWith(`${part}-`)) o.traverse((c) => { if (!c.name.includes('shadow')) its.push([c, c.layers.mask]); if (c.name === 'character-body' && c.visible) bodies.push(c); }); });
      // What answers with next to nothing is asked again, and its best answer counts: now and then a frame comes out as the one before
      // it, and flowers and trunks may drown in the shimmer of a finished picture. What is not drawn at all never answers.
      for (let k = 0; k < 3 && !(seen[part]?.share > (finish ? 0.01 : 0)); k++) {
        // What changes by itself is asked anew for each, once the last one's coming back has died down: at first it is as much as
        // the trunks of a wood. Four frames apart, as a thing taken away fades out of a finished picture over a few.
        if (finish) await later();
        const last = await later(), before = await later(), itself = apart(last, before).share;
        for (const [o] of its) o.layers.mask = 0;
        for (const o of bodies) o.visible = false;
        const without = await later();
        for (const [o, mask] of its) o.layers.mask = mask;
        for (const o of bodies) o.visible = true;
        const by = apart(before, without);
        const share = its.length ? Math.max(0, by.share - itself) : 0;
        if (!(seen[part]?.share >= share)) seen[part] = { share, light: by.light, dark: by.dark, there: its.length > 0 };
      }
    }
    performance.now = () => held;
    const beside = after ? await after({ THREE, renderer, scene, camera, width, height, frame }) : {};
    performance.now = clock;
    const shaders = [];
    if (wgsl) {
      const meshes = [];
      scene.traverseVisible((o) => { if (o.isMesh) meshes.push(o); });
      for (const m of meshes) { const s = await renderer.debug.getShaderAsync(scene, camera, m); shaders.push(`// ${m.name || m.type} ${m.material.type}\n${s.vertexShader}\n${s.fragmentShader}`); }
    }
    return { px, width, height, scene, shaders, seen, beside, broken: [...broken], png: (of = { data: px, width, height, channels: 4 }) => kit.sharp(of.data, { raw: { width: of.width, height: of.height, channels: of.channels } }).png().toBuffer() };
  } finally {
    await server.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.noDeprecation = true;
  const args = process.argv.slice(2);
  const opt = (name, otherwise) => { const i = args.indexOf(`--${name}`); return i < 0 ? otherwise : args.splice(i, 2)[1]; };
  const flag = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 && !!args.splice(i, 1); };
  const wgsl = flag('wgsl'), finish = flag('finish');
  const [width, height] = opt('size', '960x540').split('x').map(Number);
  const seconds = Number(opt('film', 0)), fps = Number(opt('fps', 30));
  const out = opt('out', seconds ? 'draw.mp4' : 'draw.png'), time = Number(opt('time', 0)), drawn = Number(opt('drawn', 0));
  if (!args[0]) { console.error('usage: node scripts/dev/draw.mjs scene.tsx [--out pic.png] [--size 960x540] [--time 2] [--drawn 12] [--film 4 [--fps 30]] [--finish] [--wgsl]'); process.exit(2); }
  const pic = await draw(args[0], { width, height, time, drawn, wgsl, finish, film: seconds ? { seconds, fps, out } : null });
  if (!seconds) {
    writeFileSync(out, await pic.png());
    for (const [name, of] of Object.entries(pic.beside)) writeFileSync(out.replace(/\.png$/, `-${name}.${of.data ? 'png' : 'json'}`), of.data ? await pic.png(of) : JSON.stringify(of));
  }
  if (wgsl) writeFileSync(`${out}.wgsl`, pic.shaders.join('\n\n'));
  console.log(`draw: ${out}${pic.broken.length ? `, but ${pic.broken.length} thing(s) went wrong on the way` : ''}`);
  process.exit(pic.broken.length ? 1 : 0); // the card's own threads would keep Node up
}
