// What draws the world is three's WebGPURenderer on a real graphics card. Asked once, before the scene mounts, and this module loads with the title: the
// renderer's own code (render/webgpuRenderer.ts) is a chunk of its own. Where there is no card nothing of the world is mounted, and the page says
// what would help (ui/NoCard.tsx).
import { seen } from './pageDevice.ts';

/** How long the adapter request may take before the page goes on without a card, ms. A first visit's own opening is busy: at 1.5 s
 *  half of them on a rented Mac gave up on a card that answered a moment later. */
export const ADAPTER_WAIT_MS = 10_000;

/** Whether `gpu` (the page's `navigator.gpu`) gives a hardware adapter within `waitMs`. A software fallback adapter, a null
 *  adapter, a rejection or a late answer are none. */
export async function hasCard(gpu: Pick<GPU, 'requestAdapter'> | null | undefined, waitMs = ADAPTER_WAIT_MS) {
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

/** The same, for a page that may have been opened in the background, where a phone gives no card: a no is asked again once the player sees the page. */
export async function findCard(gpu: Parameters<typeof hasCard>[0], waitMs = ADAPTER_WAIT_MS) {
  if (await hasCard(gpu, waitMs)) return true;
  if (!gpu) return false;
  await seen();
  delete window.__card; // what the page asked for in its first line
  return hasCard(gpu, waitMs);
}

/** Whether a real card draws, asked as the page opens. */
export const cardFound = typeof window === 'undefined' || typeof navigator === 'undefined' ? Promise.resolve(false) : findCard(navigator.gpu);
