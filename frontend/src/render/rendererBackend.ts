// Which renderer draws the world. Where the browser gives a real WebGPU adapter, three's WebGPURenderer draws it on
// WebGPU; everywhere else (no `navigator.gpu`, no adapter, or only the browser's software fallback adapter) the game's
// WebGLRenderer does, the path every e2e shard of `ci ok` runs. `?renderer=webgpu` forces three's WebGPURenderer (on its
// own WebGL 2 backend where WebGPU is missing, the path the e2e-under-WebGPU workflow runs); `?renderer=webgl` forces
// the WebGLRenderer. The choice is made once, before the scene mounts, because the post chain and the Canvas's
// renderer are picked at mount. This module loads with the title, so it holds only the choice and imports nothing; the factory is
// render/webgpuRenderer.js, fetched only when WebGPU draws, and WebGPU draws only once it is here.

/** How long the adapter request may take before the page goes on with WebGL, ms. A first visit's own opening is busy: at 1.5 s half of them on a
 *  rented Mac gave up on a card that answered a moment later, and played the whole visit on the older path. */
export const ADAPTER_WAIT_MS = 10_000;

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
    const adapter: (GPUAdapter & { isFallbackAdapter?: boolean }) | null = await Promise.race([(typeof window !== 'undefined' && window.__card) || gpu.requestAdapter({ powerPreference: 'high-performance' }), late]);
    if (!adapter) return false;
    return !(adapter.info?.isFallbackAdapter ?? adapter.isFallbackAdapter);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * chooseWebGPU, and `load` has brought that renderer's code. A fetch that fails (offline, or a page left open across a
 * deploy) means WebGL too: left to the Canvas, it is the crash screen in place of the world.
 */
export async function chooseRenderer(search: Parameters<typeof chooseWebGPU>[0], gpu: Parameters<typeof chooseWebGPU>[1], load: () => Promise<unknown>) {
  if (!await chooseWebGPU(search, gpu)) return false;
  ((globalThis as any).__steps ??= []).push(['adapter known', performance.now()]);
  try {
    await load();
    return true;
  } catch (e) {
    console.warn('rendererBackend: the WebGPU renderer did not arrive; WebGL draws', e);
    return false;
  }
}

/**
 * The page's choice, made once before the scene mounts (ui/lazyScene.js waits on `rendererChosen`), since the Canvas
 * builds its renderer once, at mount. A live binding: false until the choice resolves, and no module reads it before.
 */
export let WEBGPU = false;
export const rendererChosen = (typeof window === 'undefined'
  ? Promise.resolve(false)
  : chooseRenderer(window.location.search, typeof navigator === 'undefined' ? undefined : navigator.gpu, () => import('./webgpuRenderer.js'))
).then((v) => { WEBGPU = v; return v; });
