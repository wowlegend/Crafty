import { afterEach, expect, it, vi } from 'vitest';
import { isTouchDevice } from './touchDevice.ts';

afterEach(() => vi.unstubAllGlobals());

it('a screen that is touched counts whatever else there is, and a computer without one does not', () => {
  const is = (maxTouchPoints: number, coarse: boolean) => {
    vi.stubGlobal('navigator', { maxTouchPoints });
    vi.stubGlobal('window', { matchMedia: () => ({ matches: coarse }) });
    return isTouchDevice();
  };
  expect([is(5, false), is(0, true), is(0, false)]).toEqual([true, true, false]);
});
