// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';

/**
 * THE HUD RUNS ON ONE TICKER THAT FOLLOWS THE CANVAS (plan 2026-10-27-crafty-steady-cool, item f; refute F10).
 *
 * The HUD's moving pieces each ran their own requestAnimationFrame loop at the DISPLAY
 * rate — 120 Hz on ProMotion — outside the 60 fps cap, re-deriving and re-writing styles every vsync. They now
 * subscribe to ui/hudTicker.js: while the game canvas is capped, FrameCap claims the ticker and ticks it once per
 * RENDERED frame; otherwise (Unlimited, capture, the perf probe) the ticker runs its own rAF. F10 is the trap this
 * guards: a HUD driven only by FrameCap's loop freezes under Unlimited, where that loop does not run.
 * This drives the real ticker, the real FrameCap pacing loop (R3F's hooks stubbed), over a hand-cranked requestAnimationFrame.
 * BLIND SPOT: the compass needs the full in-game HUD; it is the e2e's
 * (tests/e2e/hud-ticker.spec.js, under the cap and under Unlimited).
 *
 * Mutation-Proof: via scripts/dev/mutate.sh on src/ui/hudTicker.js and src/render/FrameCap.jsx,
 * receipts in the commit:
 *   T1 the claim does not stop the rAF fallback (ticks twice per frame)        -> RED expected
 *   T2 the release does not restart the fallback (F10: frozen under Unlimited)  -> RED expected
 *   T3 FrameCap ticks the HUD on every display tick, not on rendered ones       -> RED expected
 *   T4 FrameCap never claims the ticker                                        -> RED expected
 *   T6 plausible-wrong: an emit while unclaimed also ticks (double tick)        -> RED expected
 *   T0 identity (a comment edit)                                               -> must SURVIVE
 */

let queue = [];
let rafCalls = 0;
let nextId = 1;
const flushRaf = (t) => {
  const q = queue;
  queue = [];
  for (const { fn } of q) fn(t);
};
let threeApi;
vi.mock('@react-three/fiber', async (orig) => ({
  ...(await orig()),
  useThree: (sel) => sel(threeApi),
  useFrame: () => {},
}));

beforeEach(() => {
  vi.resetModules();
  queue = [];
  rafCalls = 0;
  vi.stubGlobal('requestAnimationFrame', (fn) => { rafCalls += 1; const id = nextId++; queue.push({ id, fn }); return id; });
  vi.stubGlobal('cancelAnimationFrame', (id) => { queue = queue.filter((e) => e.id !== id); });
  const store = { frameloop: 'demand', clock: { elapsedTime: 0 }, internal: { frames: 0 } };
  threeApi = { advance: vi.fn(), get: () => store, set: () => {} };
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the ticker: rAF unless the capped canvas claims it', () => {
  it('unclaimed (Unlimited, capture) it ticks on its own rAF — the HUD never freezes (F10)', async () => {
    const { subscribeHudTick } = await import('../../src/ui/hudTicker.js');
    const fn = vi.fn();
    subscribeHudTick(fn);
    flushRaf(16); flushRaf(32); flushRaf(48);
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('claimed, it stops its own loop and ticks exactly once per emitted (rendered) frame', async () => {
    const { subscribeHudTick, claimHudTick, emitHudTick } = await import('../../src/ui/hudTicker.js');
    const fn = vi.fn();
    subscribeHudTick(fn);
    claimHudTick();
    flushRaf(16); flushRaf(32);
    expect(fn, 'the rAF fallback still ran while the canvas held the ticker').not.toHaveBeenCalled();
    emitHudTick(40); emitHudTick(56);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('releasing the claim (the player picks Unlimited) restarts the fallback', async () => {
    const { subscribeHudTick, claimHudTick, emitHudTick } = await import('../../src/ui/hudTicker.js');
    const fn = vi.fn();
    subscribeHudTick(fn);
    const release = claimHudTick();
    emitHudTick(1);
    release();
    flushRaf(16); flushRaf(32);
    expect(fn, 'the HUD froze after the cap let go').toHaveBeenCalledTimes(3);
  });

  it('an emit while unclaimed does nothing — the rAF loop already ticks', async () => {
    const { subscribeHudTick, emitHudTick } = await import('../../src/ui/hudTicker.js');
    const fn = vi.fn();
    subscribeHudTick(fn);
    emitHudTick(5);
    expect(fn).not.toHaveBeenCalled();
  });

  it('with no subscriber there is no loop at all', async () => {
    const { subscribeHudTick } = await import('../../src/ui/hudTicker.js');
    const off = subscribeHudTick(() => {});
    off();
    const before = rafCalls;
    flushRaf(16); flushRaf(32);
    expect(rafCalls - before, 'a loop kept running with nothing to tick').toBe(0);
  });
});

describe('FrameCap drives the ticker on the frames it renders', () => {
  it('a 30 fps cap on a 60 Hz display ticks the HUD on every other display tick, and releases on unmount', async () => {
    const { FrameCap } = await import('../../src/render/FrameCap.jsx');
    const { subscribeHudTick } = await import('../../src/ui/hudTicker.js');
    const fn = vi.fn();
    subscribeHudTick(fn);
    const { unmount } = render(<FrameCap fps={30} active drivesHud />);
    const ticks = [0, 16.67, 33.33, 50, 66.67, 83.33, 100, 116.67];
    for (const t of ticks) flushRaf(t); // FrameCap's loop is the only rAF consumer while it holds the ticker
    expect(threeApi.advance.mock.calls.length, 'SETUP: the cap rendered nothing').toBeGreaterThan(0);
    expect(fn.mock.calls.length, 'the HUD did not tick once per RENDERED frame').toBe(threeApi.advance.mock.calls.length);
    expect(fn.mock.calls.length).toBeLessThan(ticks.length);
    unmount();
    fn.mockClear();
    flushRaf(200); flushRaf(216);
    expect(fn, 'after the cap unmounted the HUD froze').toHaveBeenCalledTimes(2);
  });

  it('a FrameCap that does not drive the HUD (the title diorama) leaves the ticker alone', async () => {
    const { FrameCap } = await import('../../src/render/FrameCap.jsx');
    const { subscribeHudTick } = await import('../../src/ui/hudTicker.js');
    const fn = vi.fn();
    subscribeHudTick(fn);
    render(<FrameCap fps={10} active />);
    for (const t of [0, 16.67, 33.33, 50]) flushRaf(t);
    expect(fn, 'the title canvas paced the HUD').toHaveBeenCalledTimes(4);
  });
});
