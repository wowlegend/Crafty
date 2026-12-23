#!/usr/bin/env node
/**
 * `npm run draw`: draw a piece of the game to a PNG in a few seconds, with no browser and no graphics card, by the game's
 * own WebGPU renderer (render/webgpuRenderer.js), its materials, its photographed surfaces and its models.
 *
 *   node scripts/dev/draw.mjs scene.tsx [--out pic.png] [--size 960x540] [--time 2] [--wgsl]
 *
 * scene.tsx is any file, anywhere. It default-exports a function of { THREE, scene, camera, renderer, model, settle }, which
 * fills the scene or returns a React element for it (@react-three/fiber mounts that). Import the game by '/src/...':
 *
 *   import { Rock } from '/src/missions/pieces.tsx';
 *   export default ({ scene, THREE }) => {
 *     scene.add(new THREE.DirectionalLight('#fff', 3), new THREE.HemisphereLight('#bfe0ff', '#7a6a50', 1));
 *     return <Rock look={{ kind: 'rock', color: '#8a8f98' }} />;
 *   };
 *
 * `model('hand-left')` loads src/render/models/hand-left.glb. --time is the seconds of frames run before the picture.
 * It draws on the processor (Mesa's lavapipe, or the machine's own card where it has one), so a frame's time says nothing.
 * The post chain is not in it: no bloom, no grade.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
/** Chrome's own WebGPU as a Node module, and a picture decoder. 180 MB, so they are fetched on the first use and kept out of
 *  package.json, which every machine installs. */
const TOOLS = join(APP, 'node_modules/.cache/crafty-draw');
const SCENE = 'virtual:scene', SCENE_FILE = join(APP, 'src/draw-scene.tsx');
const NEEDS = ['webgpu@0.6.2', 'sharp@0.35.1'];

async function tools() {
  if (!existsSync(join(TOOLS, 'node_modules/webgpu'))) {
    console.error(`draw: fetching ${NEEDS.join(' and ')}, once`);
    execFileSync('npm', ['install', '--prefix', TOOLS, '--no-audit', '--no-fund', '--silent', ...NEEDS], { stdio: 'inherit' });
  }
  const from = createRequire(join(TOOLS, 'x.js'));
  const [webgpu, sharp] = await Promise.all(['webgpu', 'sharp'].map((n) => import(pathToFileURL(from.resolve(n)).href)));
  return { webgpu, sharp: sharp.default };
}

/** The parts of a page the game's modules and three look for. */
async function page({ webgpu, sharp }, width, height) {
  const { JSDOM } = await import('jsdom');
  const { window } = new JSDOM('<!doctype html><canvas></canvas>', { url: 'http://localhost/?renderer=webgpu', pretendToBeVisual: true });
  for (const k of ['window', 'document', 'localStorage', 'sessionStorage', 'location', 'HTMLElement', 'HTMLCanvasElement', 'Element', 'Node', 'requestAnimationFrame', 'cancelAnimationFrame']) {
    Object.defineProperty(globalThis, k, { value: k === 'window' ? window : window[k], configurable: true, writable: true });
  }
  Object.assign(globalThis, webgpu.globals, { self: globalThis, addEventListener: window.addEventListener.bind(window), removeEventListener: window.removeEventListener.bind(window), dispatchEvent: window.dispatchEvent.bind(window) });
  const gpu = webgpu.create([]);
  for (const nav of [window.navigator]) Object.defineProperty(nav, 'gpu', { value: gpu, configurable: true });
  Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true });
  globalThis.matchMedia = window.matchMedia = (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} });

  // A picture or a model by its address on the site, or as a blob a model carries inside it.
  const onDisk = (url) => {
    const p = decodeURIComponent(new URL(url, 'http://localhost/').pathname);
    return [join(APP, 'public', p), join(APP, p), p.replace(/^\/@fs/, '')].find((f) => existsSync(f));
  };
  const webFetch = globalThis.fetch;
  globalThis.fetch = window.fetch = async (input, init) => {
    const url = String(input?.url ?? input);
    if (/^(blob|data):/.test(url)) return webFetch(input, init);
    const file = onDisk(url);
    return file ? new Response(readFileSync(file)) : new Response(null, { status: 404 });
  };
  globalThis.createImageBitmap = window.createImageBitmap = async (blob) => {
    const { data, info } = await sharp(Buffer.from(await blob.arrayBuffer())).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    return { width: info.width, height: info.height, data, close() {} };
  };
  globalThis.Image = window.Image;
  // three hands a picture to the card by a call only a browser's own pictures can take.
  const queue = webgpu.globals.GPUQueue.prototype;
  queue.copyExternalImageToTexture = function copy({ source, flipY }, to, size) {
    const [w, h] = Array.isArray(size) ? size : [size.width, size.height];
    let { data } = source;
    if (flipY) { const row = w * 4, up = new Uint8Array(data.length); for (let y = 0; y < h; y++) up.set(data.subarray(y * row, (y + 1) * row), (h - 1 - y) * row); data = up; }
    this.writeTexture({ texture: to.texture, mipLevel: to.mipLevel, origin: to.origin }, data, { bytesPerRow: w * 4, rowsPerImage: h }, [w, h]);
  };

  const canvas = window.document.querySelector('canvas');
  Object.assign(canvas, { width, height });
  canvas.getContext = () => ({ configure() {}, unconfigure() {}, getCurrentTexture() { throw new Error('draw: there is no screen, only the target'); } });
  return canvas;
}

export async function draw(file, { width = 960, height = 540, time = 0, wgsl = false } = {}) {
  const kit = await tools();
  const canvas = await page(kit, width, height);
  const { createServer } = await import('vite');
  const server = await createServer({
    root: APP, configFile: false, logLevel: 'error', appType: 'custom', oxc: { jsx: { runtime: 'automatic' } },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null, fs: { strict: false } }, optimizeDeps: { noDiscovery: true },
    // The scene is read as if it lay in src/, so it finds the game and its packages from wherever it is.
    plugins: [{ name: 'draw:scene', enforce: 'pre', resolveId: (id) => (id === SCENE ? SCENE_FILE : null), load: (id) => (id === SCENE_FILE ? readFileSync(file, 'utf8') : null) }],
  });
  try {
    const load = (id) => server.ssrLoadModule(id);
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
    const { createWebGPURenderer } = await load('/src/render/webgpuRenderer.js');
    const renderer = await createWebGPURenderer({ canvas, antialias: false });
    renderer.setSize(width, height, false);
    renderer.shadowMap.enabled = true;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(45, width / height, 0.05, 2000);
    camera.position.set(2.4, 1.8, 3.6);
    camera.lookAt(0, 0.5, 0);
    const pending = [];
    THREE.DefaultLoadingManager.onStart = () => pending.push(new Promise((ok) => { THREE.DefaultLoadingManager.onLoad = ok; }));
    const settle = async () => { for (let n = -1; n !== pending.length;) { n = pending.length; await Promise.all(pending); await new Promise((r) => { setTimeout(r, 20); }); } };
    const model = async (name) => {
      const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
      return (await new GLTFLoader().loadAsync(`/src/render/models/${name}.glb`)).scene;
    };
    const { default: fill } = await load(SCENE);
    const element = await fill({ THREE, scene, camera, renderer, model, settle });
    let step = () => {};
    if (element && typeof element === 'object') {
      const { createRoot, extend, act } = await import('@react-three/fiber');
      extend(THREE);
      globalThis.IS_REACT_ACT_ENVIRONMENT = true;
      const root = createRoot(canvas);
      const held = Object.assign(Object.create(renderer), { render() {} });
      await root.configure({ gl: held, scene, camera, frameloop: 'never', size: { width, height, top: 0, left: 0 }, dpr: 1 });
      let store;
      await act(async () => { store = root.render(element); });
      step = (t) => store.getState().advance(t);
    }
    await settle();
    for (let t = 0; t <= time; t += 1 / 60) step(t);
    await settle();

    const target = new THREE.RenderTarget(width, height, { samples: 4, type: THREE.HalfFloatType });
    const shown = new THREE.RenderTarget(width, height, { type: THREE.UnsignedByteType, colorSpace: THREE.SRGBColorSpace });
    renderer.setRenderTarget(target);
    await renderer.compileAsync(scene, camera);
    renderer.render(scene, camera);
    // To the screen's own colours, by the same tone curve the page has.
    const quad = new THREE.QuadMesh(new THREE.NodeMaterial());
    const { texture, renderOutput } = await import('three/tsl');
    quad.material.fragmentNode = renderOutput(texture(target.texture), renderer.toneMapping, THREE.SRGBColorSpace);
    renderer.setRenderTarget(shown);
    quad.render(renderer);
    const px = new Uint8Array(await renderer.readRenderTargetPixelsAsync(shown, 0, 0, width, height));
    const shaders = [];
    if (wgsl) {
      const meshes = [];
      scene.traverseVisible((o) => { if (o.isMesh) meshes.push(o); });
      for (const m of meshes) { const s = await renderer.debug.getShaderAsync(scene, camera, m); shaders.push(`// ${m.name || m.type} ${m.material.type}\n${s.vertexShader}\n${s.fragmentShader}`); }
    }
    return { px, width, height, shaders, png: () => kit.sharp(px, { raw: { width, height, channels: 4 } }).flatten({ background: '#000' }).png().toBuffer() };
  } finally {
    await server.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const opt = (name, otherwise) => { const i = args.indexOf(`--${name}`); return i < 0 ? otherwise : args.splice(i, 2)[1]; };
  const wgsl = args.includes('--wgsl') && !!args.splice(args.indexOf('--wgsl'), 1);
  const [width, height] = opt('size', '960x540').split('x').map(Number);
  const out = opt('out', 'draw.png'), time = Number(opt('time', 0));
  if (!args[0]) { console.error('usage: node scripts/dev/draw.mjs scene.tsx [--out pic.png] [--size 960x540] [--time 2] [--wgsl]'); process.exit(2); }
  const pic = await draw(args[0], { width, height, time, wgsl });
  writeFileSync(out, await pic.png());
  if (wgsl) writeFileSync(`${out}.wgsl`, pic.shaders.join('\n\n'));
  console.log(`draw: ${out}`);
  process.exit(0); // the card's own threads would keep Node up
}
