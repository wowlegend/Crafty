// The one renderer that draws the world, three's WebGPURenderer, and what it draws with: WebGPU where the browser gives a real
// graphics card for it, else three's own WebGL 2 backend, which needs no code of ours (a machine without a card, a test's among
// them, or a browser without WebGPU). `?renderer=webgl` asks for the second. Settled once, before the scene mounts, because the
// Canvas builds its renderer at mount. This module loads with the title, so it holds only the choice; the renderer's code
// (render/webgpuRenderer.ts) is a chunk of its own.

/** How long the adapter request may take before the page goes on without a card, ms. A first visit's own opening is busy: at 1.5 s
 *  half of them on a rented Mac gave up on a card that answered a moment later. */
export const ADAPTER_WAIT_MS = 10_000;

/** PURE. True for exactly `renderer=webgl` in a query string. */
export function isWebGLSearch(search?: string | null) {
  return /[?&]renderer=webgl(?:&|$)/.test(search ?? '');
}

/** Whether `gpu` (the page's `navigator.gpu`) gives a hardware adapter within `waitMs`. A software fallback adapter, a null
 *  adapter, a rejection or a late answer are none. */
export async function hasCard(search: string | null | undefined, gpu: Pick<GPU, 'requestAdapter'> | null | undefined, waitMs = ADAPTER_WAIT_MS) {
  if (isWebGLSearch(search)) return false;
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

/** Whether a real card draws, asked once. */
export const cardFound = typeof window === 'undefined'
  ? Promise.resolve(false)
  : hasCard(window.location.search, typeof navigator === 'undefined' ? undefined : navigator.gpu);
