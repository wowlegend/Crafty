import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { keepPageAtTop } from './pageTop.ts';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

/** A phone's page that Safari left scrolled, and which moves only when it is asked for somewhere it is not. */
function phone() {
  const heard = new Map<string, () => void>();
  const win = {
    scrollY: 0, visualViewport: { scale: 1, offsetTop: 0, addEventListener() {} },
    addEventListener: (name: string, f: () => void) => { heard.set(name, f); },
    setTimeout: (f: () => void, ms: number) => setTimeout(f, ms),
    scrollTo(_x: number, y: number) { win.scrollY = y; },
  };
  return { win, says: (name: string) => heard.get(name)!() };
}

it('puts the page back at its top after the phone was turned, also when Safari scrolls it a moment later', () => {
  const { win, says } = phone();
  keepPageAtTop(win as unknown as Window, () => false);
  says('resize');
  vi.advanceTimersByTime(300);
  win.scrollY = 110;
  vi.advanceTimersByTime(200);
  expect(win.scrollY).toBe(0);
});

it('leaves the page where the keyboard put it while something is typed, and brings it back after', () => {
  const { win, says } = phone();
  let typing = true;
  keepPageAtTop(win as unknown as Window, () => typing);
  win.scrollY = 180;
  says('resize');
  vi.advanceTimersByTime(3000);
  expect(win.scrollY).toBe(180);
  typing = false;
  says('focusout');
  vi.advanceTimersByTime(3000);
  expect(win.scrollY).toBe(0);
});
