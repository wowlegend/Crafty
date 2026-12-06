// THE PAGE'S OWN PROGRESS, for a wait a stalled page must not fail. On CI's software renderer under the WebGPU renderer
// the page drew a frame every 1 to 8 s and its timers ran up to 20 s late, the timers sometimes starved while frames
// still came (DECISIONS 2026-12-06 item 589). A toast leaves on a timer (TOAST_MS) and then plays its exit on frames;
// the day clock and the dusk watcher are 1 s intervals. So a wait here ends unanswered only once the page has run BOTH
// so many ticks of its own 1 s interval (every timer due before then has had its turn: the browser runs timers in
// the order they fall due) and drawn so many frames. On a page drawing at speed a tick is a second, as the wall budgets
// these replace were.

/** In the page, before it loads (page.addInitScript; page functions are serialised and close over nothing):
 *  window.__pageProgress.ticks, counted by a 1 s interval, and window.__pageWait(ready, { ticks, frames }), which reads
 *  `ready()` each frame and resolves to { value, ticks, frames } once it is truthy or both budgets are spent. */
export function installPageProgress() {
  const progress = { ticks: 0 };
  window.__pageProgress = progress;
  setInterval(() => { progress.ticks += 1; }, 1000);
  window.__pageWait = async (ready, budget) => {
    const t0 = progress.ticks;
    let frames = 0;
    let value = ready();
    while (!value && (progress.ticks - t0 < budget.ticks || frames < budget.frames)) {
      await new Promise((r) => requestAnimationFrame(r));
      frames += 1;
      value = ready();
    }
    return { value, ticks: progress.ticks - t0, frames };
  };
}

/** Wait until the page's 1 s interval has run `n` more times. Its SETUP guard is on wall time: a page whose timers do not
 *  run at all in `guardMs` is not running. */
export async function pageTicks(page, n, why, guardMs = 180000) {
  const start = await page.evaluate(() => window.__pageProgress.ticks);
  await page.waitForFunction((at) => window.__pageProgress.ticks >= at, start + n, { timeout: guardMs, polling: 200 })
    .catch(() => { throw new Error(`SETUP: the page's timers did not run ${n} ticks ${why} in ${guardMs / 1000} s`); });
}
