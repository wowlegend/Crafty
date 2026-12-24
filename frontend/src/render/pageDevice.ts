// pageDevice.ts: the device that the page asks for in its first line (index.html) is there seconds before the code that draws with it. A phone takes it from
// a page that is put away meanwhile, and three, given a dead one, draws nothing for good. So whoever comes for it asks here.

/** The waits before each try. The browser's own graphics process may still be starting again. */
const TRIES_MS = [0, 300, 1000, 2500];
const wait = (ms: number) => new Promise((done) => { setTimeout(done, ms); });
/** A page in the background is given no device. */
export const seen = () => new Promise<void>((done) => {
  if (document.visibilityState !== 'hidden') { done(); return; }
  const look = () => {
    if (document.visibilityState === 'hidden') return;
    document.removeEventListener('visibilitychange', look);
    done();
  };
  document.addEventListener('visibilitychange', look);
});

/** A page that was put away hears what became of its card only once it runs again. */
const TOLD_MS = 3000;
let shownAt = -Infinity;
globalThis.document?.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'hidden') shownAt = performance.now(); });
/** Whether the player has the page in front of them, and has had for a moment. A card taken from one out of sight says nothing of what the game asks of it. */
export const inSight = () => document.visibilityState !== 'hidden' && performance.now() - shownAt > TOLD_MS;

/** For a page whose graphics were taken away: what `ask` gives once the browser has some for it again, or nothing after a few tries. */
export async function whenGraphicsAreBack<T>(ask: () => Promise<T>): Promise<T | undefined> {
  for (const ms of TRIES_MS) {
    await wait(ms);
    await seen();
    try { const got = await ask(); if (got) return got; } catch { /* asked again */ }
  }
  return undefined;
}

/** As index.html asks. */
const another = () => whenGraphicsAreBack(async () => {
  const card = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  return card?.requestDevice({ requiredFeatures: [...card.features] as GPUFeatureName[] });
});

/** The page's device, until the renderer has taken it; where that one is known to be lost, one asked for in its place, the same for all who come. */
export async function livingDevice(): Promise<GPUDevice | undefined> {
  const asked = window.__device, device = await asked;
  if (!device || !await Promise.race([device.lost, null])) return device; // the loss stands first: one that has happened wins
  if (window.__device === asked) window.__device = another();
  return livingDevice();
}
