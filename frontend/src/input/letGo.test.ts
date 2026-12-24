// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { turn } from '../../tests/_support/turn.ts';
import { onAway, onFingerLost } from './letGo.ts';

const look = (is: string) => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => is }); document.dispatchEvent(new Event('visibilitychange')); };
afterEach(() => { delete (document as { visibilityState?: string }).visibilityState; });

it('what is held is let go when the window or the page goes, what a finger holds with a turn too, and nothing else', () => {
  let keys = 0, fingers = 0;
  const off = [onAway(() => { keys++; }), onFingerLost(() => { fingers++; })];
  window.dispatchEvent(new Event('blur'));
  window.dispatchEvent(new Event('pagehide'));
  look('hidden');
  expect([keys, fingers]).toEqual([3, 3]);
  look('visible');
  window.dispatchEvent(new Event('resize')); // a browser's bar slid away
  expect([keys, fingers]).toEqual([3, 3]);
  turn(); turn();
  expect([keys, fingers]).toEqual([3, 5]);
  for (const f of off) f();
  window.dispatchEvent(new Event('blur')); turn();
  expect([keys, fingers]).toEqual([3, 5]);
});
