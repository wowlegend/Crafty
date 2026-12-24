// hudTicker.ts: one clock for the parts of the HUD that move with the camera, which each once drew at the display's rate, twice for every frame of the
// game. While the game's canvas is held to a rate, render/FrameCap.tsx ticks this once a frame; otherwise it runs on frames of its own.

type Tick = (t: number) => void;
const subscribers = new Set<Tick>();
let claims = 0;
let raf = 0;

const rafLoop = (t: number) => {
  raf = requestAnimationFrame(rafLoop);
  for (const fn of subscribers) fn(t);
};

function syncLoop() {
  const wanted = claims === 0 && subscribers.size > 0;
  if (wanted && !raf) raf = requestAnimationFrame(rafLoop);
  else if (!wanted && raf) {
    cancelAnimationFrame(raf);
    raf = 0;
  }
}

/** Tick `fn(t)` on every HUD frame; what it answers stops it. */
export function subscribeHudTick(fn: Tick): () => void {
  subscribers.add(fn);
  syncLoop();
  return () => {
    subscribers.delete(fn);
    syncLoop();
  };
}

/** The capped canvas takes over the ticker (stops the rAF fallback); what it answers gives it back. */
export function claimHudTick(): () => void {
  claims += 1;
  syncLoop();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    claims -= 1;
    syncLoop();
  };
}

/** One HUD frame, from the claimant (FrameCap, after a rendered frame). Ignored when nobody holds the ticker. */
export function emitHudTick(t: number): void {
  if (claims === 0) return;
  for (const fn of subscribers) fn(t);
}
