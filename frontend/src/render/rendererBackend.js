import { NeutralToneMapping } from 'three';

// Which renderer draws the world. Where the browser gives a real WebGPU adapter, three's WebGPURenderer draws it on
// WebGPU; everywhere else (no `navigator.gpu`, no adapter, or only the browser's software fallback adapter) the game's
// WebGLRenderer does, the path every e2e shard of `ci ok` runs. `?renderer=webgpu` forces three's WebGPURenderer (on its
// own WebGL 2 backend where WebGPU is missing, the path the e2e-under-WebGPU workflow runs); `?renderer=webgl` forces
// the WebGLRenderer. The choice is made once, before the game first renders, because the post chain and the Canvas's
// renderer are picked at mount. This module loads at boot, so it holds only the choice; the factory is
// render/webgpuRenderer.js, fetched only when WebGPU draws.

/** How long the adapter request may take before the page goes on with WebGL, ms. */
export const ADAPTER_WAIT_MS = 1500;

/** PURE. True for exactly `renderer=webgpu` in a query string. */
export function isWebGPUSearch(search) {
  return /[?&]renderer=webgpu(?:&|$)/.test(search ?? '');
}

/** PURE. True for exactly `renderer=webgl` in a query string. */
export function isWebGLSearch(search) {
  return /[?&]renderer=webgl(?:&|$)/.test(search ?? '');
}

/**
 * Whether WebGPU draws: the query string's choice where it makes one, else whether `gpu` (the page's `navigator.gpu`)
 * gives a hardware adapter within `waitMs`. A software fallback adapter, a null adapter, a rejection or a late answer
 * all mean WebGL.
 */
export async function chooseWebGPU(search, gpu, waitMs = ADAPTER_WAIT_MS) {
  if (isWebGLSearch(search)) return false;
  if (isWebGPUSearch(search)) return true;
  if (!gpu || typeof gpu.requestAdapter !== 'function') return false;
  let timer;
  const late = new Promise((resolve) => { timer = setTimeout(() => resolve(null), waitMs); });
  try {
    const adapter = await Promise.race([gpu.requestAdapter({ powerPreference: 'high-performance' }), late]);
    if (!adapter) return false;
    return !(adapter.info?.isFallbackAdapter ?? adapter.isFallbackAdapter);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The page's choice, made once before the game first renders (index.jsx waits on `rendererChosen`), since the Canvas
 * builds its renderer once, at mount. A live binding: false until the choice resolves, and no module reads it before.
 */
export let WEBGPU = false;
export const rendererChosen = (typeof window === 'undefined'
  ? Promise.resolve(false)
  : chooseWebGPU(window.location.search, typeof navigator === 'undefined' ? undefined : navigator.gpu)
).then((v) => { WEBGPU = v; return v; });

/**
 * GameScene's onCreated calls this with the renderer R3F has configured. A WebGPURenderer tone maps with Neutral, the
 * operator the WebGL post chain (GameScene's PostFX, pmndrs postprocessing, WebGL only) applies, since that chain is
 * not mounted under it until the plan's step 3. It is set here and not in the factory: R3F 9.8's first configure
 * writes ACESFilmic over a factory renderer's tone mapping (no `flat` prop), and re-writes it only when `flat` changes.
 */
export function configureCreatedRenderer(gl) {
  if (gl.isWebGPURenderer) gl.toneMapping = NeutralToneMapping;
}
