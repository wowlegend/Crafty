// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { _forget, count, startCounts } from './counts.ts';

const DAY = 86_400_000, at = Date.UTC(2027, 0, 5, 12);
let sent: string[] = [];
/** The page is opened on that day, plays, and goes; what the server was told. */
function visit(day: number, words: Parameters<typeof count>[0][] = [], before = false) {
  sent = [];
  _forget();
  startCounts(() => before, at + day * DAY);
  for (const w of words) count(w);
  window.dispatchEvent(new Event('pagehide'));
  return sent;
}
beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('location', { hostname: 'crafty.neondrop.gg', search: '' });
  Object.defineProperty(navigator, 'webdriver', { value: false, configurable: true });
  navigator.sendBeacon = (_, body) => { sent.push(...JSON.parse(String(body))); return true; };
});
afterEach(() => { _forget(); vi.unstubAllGlobals(); });

it('says each step once, and that somebody is back on the days that are asked about', () => {
  expect(visit(0, ['drawn', 'played', 'blow', 'blow'])).toEqual(['opened', 'new', 'drawn', 'played', 'blow']);
  expect(visit(0, ['drawn', 'dawn'])).toEqual(['dawn']);
  expect(visit(1, ['blow'])).toEqual(['opened', 'day1']);
  expect(visit(2)).toEqual(['opened']);
  expect(visit(7)).toEqual(['opened', 'day7']);
  expect(visit(30)).toEqual(['opened', 'day30']);
});

it('who played before anything was counted is only somebody who opened the page', () => {
  expect(visit(0, ['blow', 'dawn'], true)).toEqual(['opened']);
  expect(visit(1, ['blow'], true)).toEqual(['opened']);
});

it('counts no machine that tries the game, no other address, and nobody who asked not to be', () => {
  Object.defineProperty(navigator, 'webdriver', { value: true, configurable: true });
  expect(visit(0, ['blow'])).toEqual([]);
  Object.defineProperty(navigator, 'webdriver', { value: false, configurable: true });
  vi.stubGlobal('location', { hostname: 'localhost', search: '' });
  expect(visit(0, ['blow'])).toEqual([]);
  vi.stubGlobal('location', { hostname: 'crafty.neondrop.gg', search: '?uncounted' });
  expect(visit(0, ['blow'])).toEqual([]);
  vi.stubGlobal('location', { hostname: 'crafty.neondrop.gg', search: '' });
  expect(visit(1, ['blow'])).toEqual([]);
});
