import { expect, it, onTestFinished, vi } from 'vitest';
import { keepPageAtTop } from './pageAtTop.ts';

it('puts a turned page back at its top, late as Safari moves it, and leaves it be under a keyboard', () => {
  vi.useFakeTimers();
  onTestFinished(() => { vi.useRealTimers(); });
  let writing = false;
  const page = Object.assign(new EventTarget(), {
    scrollY: 0, visualViewport: null, document: { activeElement: { matches: () => writing } },
    scrollTo(_x: number, y: number) { this.scrollY = y; },
  });
  keepPageAtTop(page as unknown as Window);
  page.dispatchEvent(new Event('resize'));
  vi.advanceTimersByTime(200);
  page.scrollY = 110; // and no word of it
  vi.advanceTimersByTime(1000);
  expect(page.scrollY).toBe(0);

  writing = true; page.scrollY = 90;
  page.dispatchEvent(new Event('scroll'));
  expect(page.scrollY, 'the line being written stays in sight').toBe(90);
  writing = false;
  page.dispatchEvent(new Event('focusout'));
  vi.advanceTimersByTime(1000);
  expect(page.scrollY).toBe(0);
});
