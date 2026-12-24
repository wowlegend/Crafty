import { expect, it, onTestFinished, vi } from 'vitest';
import { picturesComeAgain, sheetsComeAgain } from './comesAgain.ts';

const page = new EventTarget();
const lost = (message: string) => { const e = Object.assign(new Event('vite:preloadError', { cancelable: true }), { payload: new Error(message) }); page.dispatchEvent(e); return e.defaultPrevented; };

const stepped = () => { vi.useFakeTimers(); onTestFinished(() => { vi.useRealTimers(); }); };

it('asks for a lost style sheet until it comes, and lets a lost script be known', async () => {
  stepped();
  let asks = 0;
  const ask = vi.fn(async (_href: string) => { asks += 1; if (asks < 3) throw new Error('lost'); });
  sheetsComeAgain(page, ask);
  expect(lost('Unable to preload CSS for http://x/assets/fightPad-Bh.css'), 'the part goes on without it').toBe(true);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(ask).toHaveBeenCalledTimes(3);
  expect(ask).toHaveBeenLastCalledWith('http://x/assets/fightPad-Bh.css');
  expect(lost('Failed to fetch dynamically imported module: http://x/assets/a.js')).toBe(false);
  expect(ask).toHaveBeenCalledTimes(3);
});

it('asks for a lost picture again while it is on the page, and not for ever', () => {
  stepped();
  let asks = 0;
  const picture = Object.defineProperty(Object.assign(new EventTarget(), { tagName: 'IMG', isConnected: true }), 'src', { get: () => '/coin.webp', set: () => { asks += 1; } });
  picturesComeAgain(picture);
  const lose = () => { picture.dispatchEvent(new Event('error')); vi.advanceTimersByTime(60_000); };
  lose();
  expect(asks).toBe(1);
  for (let i = 0; i < 9; i++) lose();
  expect(asks).toBe(4);
});
