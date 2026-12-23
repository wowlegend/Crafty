// Which renderer draws the world. Where the browser gives a real WebGPU adapter, three's WebGPURenderer draws it on
// WebGPU; everywhere else (no `navigator.gpu`, no adapter, or only the browser's software fallback adapter) the game's
// WebGLRenderer does, the path every e2e shard of `ci ok` runs. `?renderer=webgpu` forces three's WebGPURenderer (on its
// own WebGL 2 backend where WebGPU is missing, the path the e2e-under-WebGPU workflow runs); `?renderer=webgl` forces
// the WebGLRenderer. The choice is made once, before the scene mounts, because the post chain and the Canvas's
// renderer are picked at mount. This module loads with the title, so it holds only the choice and imports nothing; the factory is
// render/webgpuRenderer.js, fetched only when WebGPU draws.

/** How long the adapter request may take before the page goes on with WebGL, ms. */
export const ADAPTER_WAIT_MS = 1500;

/** PURE. True for exactly `renderer=webgpu` in a query string. */
export function isWebGPUSearch(search?: string | null) {
  return /[?&]renderer=webgpu(?:&|$)/.test(search ?? '');
}

/** PURE. True for exactly `renderer=webgl` in a query string. */
export function isWebGLSearch(search?: string | null) {
  return /[?&]renderer=webgl(?:&|$)/.test(search ?? '');
}

/**
 * Whether WebGPU draws: the query string's choice where it makes one, else whether `gpu` (the page's `navigator.gpu`)
 * gives a hardware adapter within `waitMs`. A software fallback adapter, a null adapter, a rejection or a late answer
 * all mean WebGL.
 */
export async function chooseWebGPU(search: string | null | undefined, gpu: Pick<GPU, 'requestAdapter'> | null | undefined, waitMs = ADAPTER_WAIT_MS) {
  if (isWebGLSearch(search)) return false;
  if (isWebGPUSearch(search)) return true;
  if (!gpu || typeof gpu.requestAdapter !== 'function') return false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), waitMs); });
  try {
    // Older browsers say it on the adapter itself.
    const adapter: (GPUAdapter & { isFallbackAdapter?: boolean }) | null = await Promise.race([gpu.requestAdapter({ powerPreference: 'high-performance' }), late]);
    if (!adapter) return false;
    return !(adapter.info?.isFallbackAdapter ?? adapter.isFallbackAdapter);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The page's choice, made once before the scene mounts (ui/lazyScene.js waits on `rendererChosen`), since the Canvas
 * builds its renderer once, at mount. A live binding: false until the choice resolves, and no module reads it before.
 */
export let WEBGPU = false;
export const rendererChosen = (typeof window === 'undefined'
  ? Promise.resolve(false)
  : chooseWebGPU(window.location.search, typeof navigator === 'undefined' ? undefined : navigator.gpu)
).then((v) => { WEBGPU = v; return v; });
