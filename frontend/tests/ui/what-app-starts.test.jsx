// @vitest-environment jsdom
// What a page of the game starts by itself, through the real App on a phone: the settings the player left, the stillness the
// system asks for, and the lines that name no key. The gates of each drive its own functions and would not miss App's call.
import { it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';

vi.mock('../../src/input/touchDevice', async (orig) => ({ ...(await orig()), isTouchDevice: () => true, isTouchUIMode: () => true }));
vi.mock('../../src/render/rendererBackend.ts', () => ({ cardFound: Promise.resolve(true) }));
vi.mock('../../src/GameScene', () => ({ GameScene: () => null }));
import App from '../../src/App.jsx';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { t } from '../../src/i18n/i18n.js';
import { STRINGS } from '../../src/i18n/strings.js';
import { TOUCH_STRINGS } from '../../src/i18n/touchStrings.js';
import { whenLoaded } from '../_support/whenLoaded.js';

const S = useGameStore.getState, KEY = 'crafty_settings';
/** Opens the page, on a system that asks for less motion or does not, with these settings left from before. */
async function open({ still = false, left = null } = {}) {
  cleanup();
  useGameStore.setState(useGameStore.getInitialState(), true);
  localStorage.setItem('crafty_onboarded', '1');
  if (left) localStorage.setItem(KEY, JSON.stringify(left));
  window.matchMedia = (q) => ({ matches: still && /reduced-motion/.test(q), addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  await act(async () => { render(<App />); });
}
beforeEach(() => {
  localStorage.clear();
  window.HTMLMediaElement.prototype.play = () => Promise.resolve();
  window.HTMLMediaElement.prototype.pause = () => {};
});
afterEach(() => { cleanup(); delete window.matchMedia; });

it('the settings of the last visit are back, and what is changed now is kept', async () => {
  await open({ left: { sfxVolume: 0.2, lookSensitivity: 1.7 } });
  expect([S().sfxVolume, S().lookSensitivity]).toEqual([0.2, 1.7]);
  act(() => { S().setSfxVolume(0.6); });
  expect(JSON.parse(localStorage.getItem(KEY)).sfxVolume).toBe(0.6);
});

it('a system that asks for less motion gets it, unless the player said otherwise', async () => {
  await open({ still: true });
  expect(S().reducedMotion).toBe(true);
  await open({ still: true, left: { reducedMotion: false } });
  expect(S().reducedMotion).toBe(false);
});

it('a phone is told what a finger does, not which key', async () => {
  const line = 'notice.tip.dodge';
  expect(TOUCH_STRINGS.en[line], 'SETUP: the two say the same').not.toBe(STRINGS.en[line]);
  await whenLoaded(() => t(line) === TOUCH_STRINGS.en[line]);
  expect(t(line)).toBe(TOUCH_STRINGS.en[line]);
});
