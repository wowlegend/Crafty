// What draws the world is three's WebGPURenderer on a real graphics card. Asked once, before the scene mounts, and this module loads with the title: the
// renderer's own code (render/webgpuRenderer.ts) is a chunk of its own. Where there is no card nothing of the world is mounted, and the page says
// what would help (ui/NoCard.tsx).
import { whenGraphicsAreBack } from './pageSight.ts';

/** How long the adapter request may take before the page goes on without a card, ms. A first visit's own opening is busy: at 1.5 s
 *  half of them on a rented Mac gave up on a card that answered a moment later. */
export const ADAPTER_WAIT_MS = 10_000;

type Gpu = Pick<GPU, 'requestAdapter'> | null | undefined;
/** What `gpu` (the page's `navigator.gpu`) gives within `waitMs`: a card, one made of software, nothing (a null adapter, a rejection), or no answer. */
async function answerOf(gpu: Gpu, waitMs: number): Promise<'card' | 'software' | 'none' | 'late'> {
  if (!gpu || typeof gpu.requestAdapter !== 'function') return 'none';
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<'late'>((resolve) => { timer = setTimeout(() => resolve('late'), waitMs); });
  try {
    // Older browsers say it on the adapter itself.
    const adapter: (GPUAdapter & { isFallbackAdapter?: boolean }) | null | 'late' = await Promise.race([(typeof window !== 'undefined' && window.__card) || gpu.requestAdapter({ powerPreference: 'high-performance' }), late]);
    if (!adapter || adapter === 'late') return adapter ?? 'none';
    return (adapter.info?.isFallbackAdapter ?? adapter.isFallbackAdapter) ? 'software' : 'card';
  } catch {
    return 'none';
  } finally {
    clearTimeout(timer);
  }
}

/** Whether there is a real card. A no is asked again for a few seconds, once the player sees the page: a phone gives none to one opened in the background, and
 *  a browser whose graphics have just died, for which a player opens the page again, has none until they have started anew. */
export async function findCard(gpu: Gpu, waitMs = ADAPTER_WAIT_MS) {
  if (await answerOf(gpu, waitMs) === 'card') return true;
  if (!gpu) return false;
  delete window.__card; // what the page asked for in its first line
  return await whenGraphicsAreBack(async () => { const said = await answerOf(gpu, waitMs); return said !== 'none' && said; }) === 'card';
}

/** Whether this page would have a card if it were opened again now. Safari lets go of a page's graphics for good when they were not there at its first question:
 *  that page is told no for ever after, and the next one yes. A frame is a page of its own, so it is asked too. */
export async function cardAgain(gpu: Gpu, waitMs = ADAPTER_WAIT_MS) {
  delete window.__card;
  if (await answerOf(gpu, waitMs) === 'card') return true;
  const frame = document.createElement('iframe');
  frame.hidden = true;
  document.documentElement.append(frame);
  try { return await answerOf(frame.contentWindow?.navigator.gpu, waitMs) === 'card'; } finally { frame.remove(); }
}

/** Whether a real card draws, asked as the page opens. */
export const cardFound = typeof window === 'undefined' || typeof navigator === 'undefined' ? Promise.resolve(false) : findCard(navigator.gpu);
