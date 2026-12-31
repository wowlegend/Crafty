// @vitest-environment jsdom
// The HUD moves on one clock (ui/hudTicker.ts): the frames the capped canvas draws, or the screen's own where nothing is capped. A HUD
// that only followed the cap froze without one, and one that only followed the screen worked twice as often as the picture changed.
import { it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';

let queue, three;
vi.mock('@react-three/fiber', async (orig) => ({ ...(await orig()), useThree: (sel) => sel(three), useFrame: () => {} }));
const { subscribeHudTick, claimHudTick, emitHudTick } = await import('../../src/ui/hudTicker.ts');
const { FrameCap } = await import('../../src/render/FrameCap.ts');

/** The screen shows `n` pictures, 60 a second. */
let now = 0;
const screenShows = (n) => { for (let i = 0; i < n; i++) { now += 1000 / 60; for (const fn of queue.splice(0)) fn(now); } };
let tick, stop;
beforeEach(() => {
  queue = [];
  vi.stubGlobal('requestAnimationFrame', (fn) => { queue.push(fn); return fn; });
  vi.stubGlobal('cancelAnimationFrame', (fn) => { queue = queue.filter((f) => f !== fn); });
  const root = { frameloop: 'demand', clock: { elapsedTime: 0 }, internal: { frames: 0 } };
  three = { advance: vi.fn(), get: () => root, set: () => {} };
  tick = vi.fn();
  stop = subscribeHudTick(tick);
});
afterEach(() => { cleanup(); stop(); vi.unstubAllGlobals(); });

it('ticks with the screen, unless a canvas has claimed it: then once for each frame that says so, and with the screen again after', () => {
  emitHudTick(1);
  expect(tick, 'nobody has claimed it').not.toHaveBeenCalled();
  screenShows(3);
  expect(tick).toHaveBeenCalledTimes(3);
  const release = claimHudTick();
  screenShows(5);
  expect(tick).toHaveBeenCalledTimes(3);
  emitHudTick(1);
  expect(tick).toHaveBeenCalledTimes(4);
  release();
  screenShows(2);
  expect(tick).toHaveBeenCalledTimes(6);
  stop();
  screenShows(1);
  expect(queue, 'a loop for nobody').toEqual([]);
});

it('a capped game ticks it for each frame it draws; the title\'s own canvas leaves it alone', () => {
  const { unmount } = render(<FrameCap fps={30} active drivesHud />);
  screenShows(8);
  const drawn = three.advance.mock.calls.length;
  expect([drawn > 0 && drawn < 8, tick.mock.calls.length]).toEqual([true, drawn]);
  unmount();
  render(<FrameCap fps={10} active />);
  screenShows(4);
  expect(tick).toHaveBeenCalledTimes(drawn + 4);
});
