// @vitest-environment jsdom
// The rule is worth its cases: an echo let through strikes twice for every tap, and a real click taken for one is a blow that never comes.
import { afterEach, beforeEach, expect, it } from 'vitest';
import { COMPAT_MOUSE_WINDOW_MS, installPrimaryMouse } from './compatMouse.ts';

let now: number, calls: unknown[][], mouse: ReturnType<typeof installPrimaryMouse>;
beforeEach(() => {
  now = 5000;
  calls = [];
  mouse = installPrimaryMouse({ pressPrimary: (button, by) => { calls.push(['press', button, by]); return undefined; }, releaseHeavySwing: (by) => { calls.push(['release', by]); }, now: () => now });
});
afterEach(() => mouse.remove());
const touch = (type: string, pointerType?: string) => window.dispatchEvent(Object.assign(new Event(type), pointerType && { pointerType }));
const down = (button = 0, more = {}) => window.dispatchEvent(Object.assign(new MouseEvent('mousedown', { button }), more));
const up = (button = 0) => window.dispatchEvent(new MouseEvent('mouseup', { button }));
const REAL = [['press', 0, 'mouse'], ['release', 'mouse']];

it('a click is a press and a release, and the one that follows a tap is neither', () => {
  down(); up();
  expect(calls).toEqual(REAL);
  touch('pointerdown', 'touch');
  now += 5 * COMPAT_MOUSE_WINDOW_MS; // held long: it is the lift that counts
  touch('touchend');
  now += 20;
  down(); up();
  expect([calls, mouse.dropped()]).toEqual([REAL, { mousedown: 1, mouseup: 1 }]);
  now += COMPAT_MOUSE_WINDOW_MS;
  down(); up();
  expect(calls).toEqual([...REAL, ...REAL]);
});

it('any end of a finger or a pen brings an echo, and a mouse\'s own events none', () => {
  for (const [type, kind] of [['touchstart'], ['touchcancel'], ['pointerup', 'pen'], ['pointercancel', 'touch']]) { touch(type, kind); down(); up(); now += 2 * COMPAT_MOUSE_WINDOW_MS; }
  expect(calls).toEqual([]);
  for (const type of ['pointerdown', 'pointerup']) touch(type, 'mouse');
  down(); up();
  expect(calls).toEqual(REAL);
  down(0, { sourceCapabilities: { firesTouchEvents: true } }); up(); // the browser says so itself, however long ago the touch
  expect(calls).toEqual(REAL);
});

it('a release is what its press was, whatever a finger did between', () => {
  down();
  now += 400;
  touch('pointerdown', 'touch');
  up(2);
  up();
  expect(calls).toEqual(REAL);
  down();
  now += 2 * COMPAT_MOUSE_WINDOW_MS;
  up();
  expect(calls).toEqual(REAL);
});
