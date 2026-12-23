// heartbeat.ts: a page out of sight draws no frame, and its timers slow to one a second; one that leads friends' world must go on all the
// same. A worker's timer is never slowed, so its beat is what the session and the dragon are stepped by until the page is back.
const BEAT_MS = 50;
/** What the leader's page goes on doing while nobody looks at it: `dt` real seconds since the last beat. */
export const whileAway = new Set<(dt: number) => void>();

/** Call `beat` about twenty times a second; returns the end of it. */
export function heartbeat(beat: () => void): () => void {
  try {
    const url = URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${BEAT_MS})`], { type: 'text/javascript' }));
    const w = new Worker(url);
    w.onmessage = beat;
    URL.revokeObjectURL(url);
    return () => w.terminate();
  } catch { // no such worker here: the page's own timer, slow as it is
    const timer = setInterval(beat, BEAT_MS);
    return () => clearInterval(timer);
  }
}
