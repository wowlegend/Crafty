// hudTicker — one clock for the DOM HUD (plan docs/superpowers/plans/2026-10-27-crafty-steady-cool.md, item f; F10).
//
// The pieces of the HUD that move with the camera and the cooldowns each ran their own requestAnimationFrame loop at the DISPLAY rate
// — 120 Hz on a ProMotion panel — outside the 60 fps cap, so the HUD re-derived and re-wrote itself twice for every
// frame the canvas drew. Now they subscribe here, and the ticker has two sources:
//   - while the game canvas is CAPPED, render/FrameCap.jsx claims the ticker and ticks it once per frame it renders, so
//     the HUD updates exactly when the world does (60 fps, or 30 behind a panel);
//   - otherwise (Unlimited, the capture harness, the perf probe: FrameCap's loop is not running) the ticker runs its own
//     rAF. F10 is why this fallback exists: a HUD driven only by FrameCap froze under Unlimited.
// Module state, deliberately: there is one game canvas and one HUD.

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
