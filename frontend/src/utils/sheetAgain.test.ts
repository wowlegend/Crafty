import { expect, it, onTestFinished, vi } from 'vitest';
import { sheetsComeAgain } from './sheetAgain.ts';

const page = new EventTarget();
const lost = (message: string) => { const e = Object.assign(new Event('vite:preloadError', { cancelable: true }), { payload: new Error(message) }); page.dispatchEvent(e); return e.defaultPrevented; };

it('asks for a lost style sheet until it comes, and lets a lost script be known', async () => {
  vi.useFakeTimers();
  onTestFinished(() => { vi.useRealTimers(); });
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
