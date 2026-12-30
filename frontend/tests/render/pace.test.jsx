// @vitest-environment jsdom
// How often the game draws and how much: the frame cap on every screen, the slower pace behind a title or a panel, the pixels a tier may spend, and the
// governor that steps the tier, which must settle and must judge only what the machine itself is slow at.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { Clock } from 'three';
import { context } from '@react-three/fiber';
import { PerformanceMonitor } from '@react-three/drei/core/PerformanceMonitor.js';
import { act, cleanup, render, renderHook, screen } from '@testing-library/react';
import { governorBounds, stepCap, switchKeepingClock } from '../../src/render/FrameCap.ts';
import { createBeat, feelBeat } from '../../src/render/browserBeat.ts';
import { BLUR_FPS, PANEL_FPS, TITLE_FPS, paceFor } from '../../src/render/canvasPace.ts';
import { useWindowFocused } from '../../src/render/useWindowFocused.ts';
import { frameReadout } from '../../src/render/FrameStats.tsx';
import { UPSCALE, UPSCALE_DPR_CAP, pixelBudgetDpr, renderScaleFor, shadedShare, upscaledDpr, usePixelBudgetDpr } from '../../src/render/pixelBudget.ts';
import { TIERS, selectTier } from '../../src/render/quality.ts';
import {
  REINCLINE_BLOCK_MS, createGovernor, governorDecline, governorEases, governorIncline, governorSamples, governorWarm, renderDistanceFor, settledAfter,
} from '../../src/render/tierGovernor.ts';
import { sanitizeSettings } from '../../src/game/settingsPersist.ts';
import { useGameStore } from '../../src/store/useGameStore.tsx';
import { MenuSystem } from '../../src/ui/MenuSystem.tsx';
import { SoundProvider } from '../../src/audio/SoundManager.tsx';

const S = 1000;
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('the frame cap', () => {
  /** `hz` for a minute, its ticks up to `late(i)` ms off: the frames drawn a second, and the longest gap between two. */
  const run = (hz, fps, late = () => 0) => {
    let last = -Infinity, at = null, gap = 0, n = 0;
    for (let i = 0; i < hz * 60; i++) {
      const t = i * (S / hz) + late(i), tick = stepCap(t, last, fps);
      last = tick.last;
      if (!tick.render) continue;
      if (at !== null) gap = Math.max(gap, t - at);
      at = t; n++;
    }
    return { fps: n / 60, gap };
  };
  let seed = 7;
  const jitter = () => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647 - 0.5) * 0.8; };

  it.each([119.88, 120, 120.2, 144, 165])('60 a second on a %d Hz screen, evenly', (hz) => {
    expect(Math.abs(run(hz, 60, jitter).fps - 60)).toBeLessThanOrEqual(2);
    expect(run(hz, 60).gap).toBeLessThan((Math.ceil(hz / 60 - 0.01) * S) / hz + 0.5);
  });
  it.each([59.94, 60, 60.05, 60.5])('costs a %d Hz screen no frame, whether its ticks come early or late', (hz) => {
    for (const late of [jitter, (i) => (i % 2 ? -0.4 : 0.4)]) expect(run(hz, 60, late).gap).toBeLessThan((1.5 * S) / hz);
  });
  it('slows no slower screen, lets Unlimited run, and does not burst after a stall', () => {
    expect(run(30, 60).fps).toBe(30);
    expect(run(120, 0).fps).toBe(120);
    const stalled = stepCap(1000, stepCap(0, -Infinity, 60).last, 60);
    expect([stalled.render, stepCap(1008, stalled.last, 60).render]).toEqual([true, false]);
  });
  it('is 60 or none, and a save that says otherwise is not believed', () => {
    const { setFrameCap } = useGameStore.getState(), cap = () => useGameStore.getState().frameCap;
    expect(cap()).toBe(60);
    setFrameCap(0); expect(cap()).toBe(0);
    setFrameCap(144); expect(cap()).toBe(60);
    expect([0, 60, 30, '60', -1, null].map((frameCap) => sanitizeSettings({ frameCap }).frameCap)).toEqual([0, 60, undefined, undefined, undefined, undefined]);
  });
  it('switching between capped and Unlimited does not move the clock, which three starts again at 0', () => {
    const clock = new Clock();
    clock.start();
    clock.elapsedTime = 1200;
    switchKeepingClock(clock, () => { clock.stop(); clock.elapsedTime = 0; clock.start(); }, 'always');
    expect(clock.running).toBe(true);
    expect(clock.elapsedTime).toBeCloseTo(1200, 3);
  });
  it('behind the recorded opening the loading goes first, and once the world stands there hardly a frame is drawn', () => {
    const behind = (worldDrawn) => paceFor({ frameCap: 60, titleCovering: false, filmCovering: true, worldDrawn });
    expect(behind(false).fps).toBeLessThan(TITLE_FPS);
    expect(behind(true).fps).toBeLessThan(behind(false).fps);
    expect(behind(true).governor).toBe(false);
  });
  it('the readout of F3 counts the frames of the last second', () => {
    const times = Array.from({ length: 120 }, (_, i) => i * (S / 60)), { fps, ms } = frameReadout(times, times.at(-1));
    expect([fps, Math.round(ms * 10) / 10]).toEqual([60, 16.7]);
    expect(frameReadout([], 1000)).toEqual({ fps: 0, ms: null });
  });
});

describe('the pace', () => {
  const pace = (o) => paceFor({ frameCap: 60, titleCovering: false, ...o });
  it('is the player\'s own in play, and slower where the canvas is covered or not looked at, never above their cap', () => {
    expect(pace({})).toEqual({ loop: 'demand', fps: 60, governor: true });
    expect(pace({ frameCap: 0 })).toEqual({ loop: 'always', fps: 0, governor: true });
    for (const frameCap of [60, 0]) {
      expect(pace({ frameCap, panelCovering: true })).toEqual({ loop: 'demand', fps: PANEL_FPS, governor: true });
      expect(pace({ frameCap, panelCovering: true, unfocused: true })).toEqual({ loop: 'demand', fps: BLUR_FPS, governor: true });
      expect(pace({ frameCap, titleCovering: true, panelCovering: true, unfocused: true })).toEqual({ loop: 'demand', fps: TITLE_FPS, governor: false });
    }
    expect(pace({ frameCap: 1, panelCovering: true }).fps).toBe(1);
    expect(pace({ frameCap: 1, unfocused: true }).fps).toBe(1);
  });
  it('a desktop window that loses the focus is known; a touch screen always has it', () => {
    const at = (finePointer) => {
      const { result } = renderHook(() => useWindowFocused({ finePointer }));
      return ['focus', 'blur', 'focus'].map((e) => { act(() => { window.dispatchEvent(new Event(e)); }); return result.current; });
    };
    expect(at(true)).toEqual([true, false, true]);
    expect(at(false)).toEqual([true, true, true]);
  });
  it('an open panel covers the canvas; the readout of F3 does not, or it would measure a covered game', () => {
    const covering = (o) => {
      const set = () => {};
      render(<MenuSystem gameState={{ gameStarted: true, isAlive: true, requestPointerLock: set }} showAchievements={false} setShowAchievements={set} showPowers={false}
        setShowPowers={set} showStats={false} setShowStats={set} isPointerLocked setIsPointerLocked={set} {...o} />);
      cleanup();
      return useGameStore.getState().panelCovering;
    };
    expect([covering({ showAchievements: true }), covering({}), covering({ showStats: true }), covering({ showStats: true, showAchievements: true })]).toEqual([true, false, false, true]);
  });
  it('the title\'s picture still hides the world under a page opened from it; PAUSED and every page that has the way on cover it as a panel does', () => {
    const no = () => {};
    const over = (state) => {
      act(() => useGameStore.setState({ ...useGameStore.getInitialState(), isSpawnChunkLoaded: true, worldDrawn: true, atTitle: false, panelCovering: false, ...state }, true));
      render(<SoundProvider><MenuSystem gameState={useGameStore.getState()} isPointerLocked={false} setIsPointerLocked={no} showAchievements={false} setShowAchievements={no} showPowers={false} setShowPowers={no} showStats={false} setShowStats={no} /></SoundProvider>);
      const { atTitle, panelCovering } = useGameStore.getState(), paused = !!screen.queryByTestId('resume-overlay'), hidden = !!document.querySelector('.meadow');
      cleanup();
      return { atTitle, panelCovering, paused, hidden };
    };
    expect(over({ showFriends: true })).toEqual({ atTitle: true, panelCovering: true, paused: false, hidden: true });
    expect(over({ gameStarted: true })).toEqual({ atTitle: false, panelCovering: true, paused: true, hidden: false });
    for (const page of [{ endingPending: true }, { visitOver: true }, { slotConflict: { id: 'a' } }]) expect(over({ gameStarted: true, ...page }), JSON.stringify(page)).toEqual({ atTitle: false, panelCovering: true, paused: false, hidden: false });
    act(() => useGameStore.setState(useGameStore.getInitialState(), true));
  });
});

describe('the pixels', () => {
  const MAC = { cssWidth: 1728, cssHeight: 1117, devicePixelRatio: 2 }, IPAD = { cssWidth: 1194, cssHeight: 834, devicePixelRatio: 2 };
  const PHONE = { cssWidth: 390, cssHeight: 844, devicePixelRatio: 3 }, MONITOR = { cssWidth: 1920, cssHeight: 1080, devicePixelRatio: 1 };
  const SCREENS = [MAC, IPAD, PHONE, MONITOR, { cssWidth: 3840, cssHeight: 2160, devicePixelRatio: 1 }, { cssWidth: 2560, cssHeight: 1440, devicePixelRatio: 2 }, { cssWidth: 1400, cssHeight: 900, devicePixelRatio: 0.9 }];
  const drawn = (s, dpr) => s.cssWidth * s.cssHeight * dpr * dpr;

  it('a large window is held to its tier\'s budget and a small one to its cap, never above the screen\'s own ratio nor below 1', () => {
    expect(drawn(MAC, pixelBudgetDpr({ tier: 'high', ...MAC }))).toBeCloseTo(TIERS.high.budgetPx, -2);
    expect(drawn(MAC, pixelBudgetDpr({ tier: 'med', ...MAC }))).toBeCloseTo(TIERS.med.budgetPx, -2);
    expect(['low', 'med', 'high'].map((tier) => pixelBudgetDpr({ tier, ...IPAD }))).toEqual([1.25, 1.5, 1.75]);
    for (const s of SCREENS) for (const tier of ['low', 'med', 'high']) {
      const dpr = pixelBudgetDpr({ tier, ...s });
      expect(dpr).toBeGreaterThanOrEqual(1);
      expect(dpr).toBeLessThanOrEqual(Math.max(1, s.devicePixelRatio));
    }
  });
  it('the canvas is drawn sharper than the world is shaded, which stays at the budget', () => {
    for (const s of SCREENS) for (const tier of ['low', 'med', 'high']) {
      const budget = pixelBudgetDpr({ tier, ...s }), canvas = upscaledDpr(budget, s.devicePixelRatio), scale = renderScaleFor(budget, canvas);
      expect(drawn(s, canvas * scale)).toBeCloseTo(drawn(s, budget), -1);
      expect(canvas).toBeGreaterThanOrEqual(budget);
      expect(canvas).toBeLessThanOrEqual(Math.max(1, Math.min(UPSCALE_DPR_CAP, s.devicePixelRatio)));
      expect(scale).toBeGreaterThanOrEqual(1 / UPSCALE - 1e-9);
    }
    expect(upscaledDpr(1.25, 3)).toBeCloseTo(1.25 * UPSCALE);
    expect([renderScaleFor(1.5, 1), renderScaleFor(1, 0)], 'a canvas under the budget is shaded whole').toEqual([1, 1]);
  });
  it('a big frame shades two thirds of its points, a phone\'s all of them', () => {
    expect([shadedShare(4.2e6), shadedShare(956 * 440 * 1.5 ** 2), shadedShare(0)]).toEqual([0.67, 1, 1]);
  });
  it('follows the window and the tier', () => {
    const own = { cssWidth: window.innerWidth, cssHeight: window.innerHeight, devicePixelRatio: window.devicePixelRatio };
    const open = (s) => { Object.assign(window, { innerWidth: s.cssWidth, innerHeight: s.cssHeight, devicePixelRatio: s.devicePixelRatio }); window.dispatchEvent(new Event('resize')); };
    open(IPAD);
    const { result, rerender } = renderHook(({ tier }) => usePixelBudgetDpr(tier), { initialProps: { tier: 'high' } });
    expect(result.current).toBe(1.75);
    act(() => open(MAC));
    expect(result.current).toBeCloseTo(1.475, 3);
    rerender({ tier: 'med' });
    expect(result.current).toBeCloseTo(1.2044, 3);
    act(() => open(own));
  });
});

describe('the tier', () => {
  it('opens by what the browser says, a touch screen low, and a step below where this tab lost its graphics, to which it does not climb', () => {
    const strong = { deviceMemory: 16, cores: 10 };
    expect([{ ...strong, coarsePointer: true }, strong, { deviceMemory: 8, cores: 6 }, { cores: 8 }, {}, { ...strong, lostAt: 'high' }, { ...strong, lostAt: 'med' }].map((s) => selectTier(s)))
      .toEqual(['low', 'high', 'med', 'med', 'low', 'med', 'low']);
    const g = createGovernor('high');
    expect([governorIncline(g, 'med', 1e9), governorIncline(g, 'low', 1e9)]).toEqual([null, 'med']);
  });
  it('comes back a minute after one dip, and after a second never climbs again but may still fall', () => {
    const g = createGovernor();
    expect(governorDecline(g, 'high', 0)).toBe('med');
    expect([2.5 * S, REINCLINE_BLOCK_MS - 1, REINCLINE_BLOCK_MS].map((t) => governorIncline(g, 'med', t))).toEqual([null, null, 'high']);
    governorDecline(g, 'high', 62 * S);
    expect(governorIncline(g, 'med', 36000 * S)).toBeNull();
    expect(governorDecline(g, 'med', 36000 * S)).toBe('low');
    expect(governorIncline(g, 'low', 72000 * S)).toBeNull();
  });
  it('settles under a monitor that says down and up by turns', () => {
    const g = createGovernor(), changes = [];
    let tier = 'high';
    for (let t = 0, i = 0; t <= 600 * S; t += 2.5 * S, i++) {
      const next = i % 2 ? governorIncline(g, tier, t) : governorDecline(g, tier, t);
      if (next) { changes.push(t); tier = next; }
    }
    expect(changes.length).toBeGreaterThan(0);
    expect(changes.filter((t) => t >= 20 * S)).toEqual([]);
  });
  it('stops at the floor, the ceiling and what the card was measured to hold', () => {
    const g = createGovernor();
    expect([governorDecline(g, 'low', 0), governorIncline(g, 'high', 0), governorIncline(g, 'low', 0, 'med'), governorIncline(g, 'med', 0, 'med'), governorIncline(g, 'low', 0, 'low')])
      .toEqual([null, null, 'med', null, null]);
    expect(g.declines).toBe(0);
  });
  it('shades fewer points before it steps, and gives them back a step at a time, more slowly each time', () => {
    const g = createGovernor();
    expect([0, 3, 6].map((s) => governorEases(g, 'decline', s * S))).toEqual([0.8, 0.65, null]);
    const h = createGovernor();
    governorEases(h, 'decline', 0);
    expect([29, 30].map((s) => governorEases(h, 'incline', s * S))).toEqual([0.8, 1]);
    governorEases(h, 'decline', 40 * S);
    expect([99, 100].map((s) => governorEases(h, 'incline', s * S))).toEqual([0.8, 1]);
  });
  it('judges nothing behind the title or while the game is still getting ready, and not for ever', () => {
    const samples = (o) => governorSamples(paceFor(o), o.frameCap);
    expect([samples({ frameCap: 60, titleCovering: false }), samples({ frameCap: 0, titleCovering: false }), samples({ frameCap: 60, titleCovering: true }), samples({ frameCap: 60, titleCovering: false, panelCovering: true })])
      .toEqual([true, true, false, false]);
    expect([settledAfter(7 * S, 7 * S), settledAfter(20 * S, 0), settledAfter(9 * S, 4 * S), settledAfter(41 * S, 0)]).toEqual([false, false, true, true]);
  });
  it('a step in play does not move how far the land loads on a touch screen', () => {
    for (const tier of ['low', 'med', 'high']) {
      expect(renderDistanceFor(tier, 'low')).toBe(TIERS.low.renderDistance);
      expect(renderDistanceFor(tier, null)).toBe(TIERS[tier].renderDistance);
    }
  });
  it('the first verdict of drei\'s own monitor does not count, and a step starts a new one', () => {
    // drei's useFrame reads one thing of its root: where to subscribe.
    const subs = [], root = { getState: () => ({ internal: { subscribe: (ref) => { subs.push(ref); return () => subs.splice(subs.indexOf(ref), 1); } } }) };
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const seen = [];
    const monitor = (tier) => <context.Provider value={root}><PerformanceMonitor key={tier} bounds={() => [50, 60]} onDecline={(api) => seen.push(`${tier} ${governorWarm(api.index)}`)} /></context.Provider>;
    const slowFrames = (n) => act(() => { for (let i = 0; i < n; i++) { now += 50; subs[0].current({}, 0.05); } });
    const { rerender } = render(monitor('high'));
    slowFrames(130);
    rerender(monitor('med'));
    slowFrames(70);
    expect(seen).toEqual(['high false', 'high true', 'med false']);
  });
});

describe('a browser that gives thirty a second (Low Power Mode, Energy Saver) is told from a card that manages thirty', () => {
  /** `seconds` of play from `t0` on a screen of `hz`, whose browser asks for a frame on every `every`-th refresh and waits while two
   *  drawn ones are still with the card, which takes `ms` for each. */
  const play = (b, { hz = 60, every = 1, ms, seconds, t0 = 0 }) => {
    const step = (S / hz) * every, drawn = [];
    let last = -Infinity, longest = 0;
    for (let t = t0, busy = t0, at = t0; t < t0 + seconds * S; t += step) {
      if (drawn.length > 1 && busy - t > ms) continue; // the card is two behind: no beat
      if (feelBeat(b, t, true)) continue;
      const cap = stepCap(t, last, 60);
      last = cap.last;
      if (!cap.render) continue;
      busy = Math.max(busy, t) + ms;
      longest = Math.max(longest, t - at);
      drawn.push(at = t);
    }
    return { fps: drawn.length / seconds, longest };
  };
  it('the governor\'s bounds are a 60 Hz screen\'s under the cap, whatever the screen, and the screen\'s own under Unlimited', () => {
    expect([governorBounds(124, 60), governorBounds(60, 60), governorBounds(60, 0), governorBounds(124, 0)]).toEqual([[40, 55], [40, 55], [40, 55], [50, 90]]);
  });
  it('Low Power Mode is known within a second, for one short pause, and forgotten as soon as it is off', () => {
    const b = createBeat(), saver = play(b, { every: 2, ms: 8, seconds: 5 });
    expect(b.halved).toBe(true);
    expect(saver.longest, 'the pause, ms').toBeLessThan(250);
    const [slow, fast] = governorBounds(34, 60, b.halved);
    expect(saver.fps, 'a card that keeps up with it steps down').toBeGreaterThan(slow);
    expect(saver.fps, 'thirty kept shows room for more').toBeLessThan(fast);
    play(b, { ms: 8, seconds: 0.1, t0: 5000 });
    expect(b.halved).toBe(false);
  });
  it.each([[60, 30], [60, 33], [120, 31], [60, 60]])('a card on a %i Hz screen that needs %i ms a frame is still a slow card, and is asked once', (hz, ms) => {
    const b = createBeat(), r = play(b, { hz, ms, seconds: 20 });
    expect(b.halved).toBe(false);
    expect(r.longest, 'the pause, ms').toBeLessThan(150);
    expect(r.fps).toBeLessThan(governorBounds(34, 60, b.halved)[0]);
  });
  it('a slow card under Low Power Mode steps down too', () => {
    const b = createBeat();
    play(b, { every: 2, ms: 8, seconds: 2 });
    expect(play(b, { every: 2, ms: 60, seconds: 5, t0: 2000 }).fps).toBeLessThan(governorBounds(34, 60, b.halved)[0]);
  });
});
