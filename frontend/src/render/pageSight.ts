// pageSight.ts: a browser gives graphics to a page that is looked at, and a phone takes them back from one that is put away. So whoever asks for some, or
// has lost them, has to know whether the player sees the page.

/** The waits before each try. The browser's own graphics process may still be starting again. */
const TRIES_MS = [0, 300, 1000, 2500];
const wait = (ms: number) => new Promise((done) => { setTimeout(done, ms); });
/** A page in the background is given no device. */
const seen = () => new Promise<void>((done) => {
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

/** For a page that has no graphics now: what `ask` gives once the player sees it and the browser has some for it, or nothing after a few tries. */
export async function whenGraphicsAreBack<T>(ask: () => Promise<T>): Promise<T | undefined> {
  for (const ms of TRIES_MS) {
    await wait(ms);
    await seen();
    try { const got = await ask(); if (got) return got; } catch { /* asked again */ }
  }
  return undefined;
}
