// TEMPORARY DIAGNOSTIC (deleted before the branch lands): what the page's frames, its one-second timers, the day clock
// and the toasts did over a spec, so dusk-warning's and hud-at-rest's WebGPU failures are read, not guessed.

/** In the page, from the first script: every frame's time, every firing of a 1 s probe interval with the day clock and
 *  phase it read, and every toast added or removed. */
export function diagInit() {
  const d = { frames: [], ticks: [], toasts: [] };
  window.__diag = d;
  const raf = (t) => { if (d.frames.length < 20000) d.frames.push(performance.now()); requestAnimationFrame(raf); };
  requestAnimationFrame(raf);
  setInterval(() => {
    const s = window.useGameStore?.getState?.();
    d.ticks.push([Math.round(performance.now()), s ? s.gameTime : null, s ? s.isDay : null]);
  }, 1000);
  const start = () => {
    new MutationObserver((records) => {
      const now = Math.round(performance.now());
      for (const r of records) {
        for (const n of r.addedNodes) {
          if (!(n instanceof Element)) continue;
          for (const el of n.matches('[data-notification-id]') ? [n] : n.querySelectorAll('[data-notification-id]')) {
            d.toasts.push([now, '+', el.getAttribute('data-notification-id'), el.getAttribute('data-notification-key') || el.textContent.slice(0, 30)]);
          }
        }
        for (const n of r.removedNodes) {
          if (!(n instanceof Element)) continue;
          for (const el of n.matches('[data-notification-id]') ? [n] : n.querySelectorAll('[data-notification-id]')) {
            d.toasts.push([now, '-', el.getAttribute('data-notification-id'), el.getAttribute('data-notification-key') || el.textContent.slice(0, 30)]);
          }
        }
      }
    }).observe(document.documentElement, { childList: true, subtree: true });
  };
  if (document.documentElement) start(); else document.addEventListener('DOMContentLoaded', start);
}

/** Print the timeline: frame gaps over 1 s, probe gaps over 1.5 s, the clock samples and the toasts. */
export async function diagDump(page, label) {
  const d = await page.evaluate(() => {
    const x = window.__diag;
    if (!x) return null;
    const gaps = [];
    for (let i = 1; i < x.frames.length; i++) { const g = x.frames[i] - x.frames[i - 1]; if (g > 1000) gaps.push([Math.round(x.frames[i - 1]), Math.round(g)]); }
    const tgaps = [];
    for (let i = 1; i < x.ticks.length; i++) { const g = x.ticks[i][0] - x.ticks[i - 1][0]; if (g > 1500) tgaps.push([x.ticks[i - 1][0], g]); }
    return { frames: x.frames.length, span: Math.round(performance.now()), gaps, tgaps, ticks: x.ticks.length, clock: x.ticks, toasts: x.toasts };
  }).catch((e) => ({ unread: e.message }));
  console.log(`[diag] ${label} ${JSON.stringify(d)}`);
}
