// @vitest-environment jsdom
// What a player sets is set, is there at the next start, and is not lost to a change of something else. Each "session" is a fresh
// page: the store as it starts, and the real persistence over one storage.
import { it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { SettingsPanel } from '../../src/ui/panels/panelBundle.js';
import { useGameStore } from '../../src/store/useGameStore.tsx';
import { initSettingsPersistence } from '../../src/game/settingsPersist.ts';
import { whenLoaded } from '../_support/whenLoaded.js';

const g = () => useGameStore.getState();
const fresh = () => useGameStore.setState(useGameStore.getInitialState(), true);
let stop = () => {}, kept;
const session = () => { stop(); fresh(); stop = initSettingsPersistence(useGameStore, { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) }); };
const panel = () => render(<SettingsPanel onClose={() => {}} showStats={false} setShowStats={() => {}} />);

beforeEach(() => { kept = new Map(); session(); });
afterEach(() => { stop(); stop = () => {}; cleanup(); fresh(); });

it('the frame rate is a switch: the cap comes off, and goes back on', () => {
  panel();
  const toggle = screen.getByTestId('frame-cap-toggle'), was = g().frameCap;
  const state = () => [g().frameCap, toggle.getAttribute('aria-checked')];
  expect(state()).toEqual([was, 'false']);
  fireEvent.click(toggle);
  expect(state()).toEqual([0, 'true']);
  fireEvent.click(toggle);
  expect(state()).toEqual([was, 'false']);
});

it('up and down are turned round for the hands the player has, each by its own switch: a laptop is asked of its mouse and a controller, never of a finger', () => {
  Object.defineProperty(navigator, 'maxTouchPoints', { value: 0, configurable: true });
  vi.stubGlobal('PointerEvent', class extends Event {});
  try {
    panel();
    expect(screen.queryByTestId('invert-touch')).toBeNull();
    const now = () => [g().invertMouse, g().invertPad, g().invertTouch];
    fireEvent.click(screen.getByTestId('invert-pad'));
    expect(now()).toEqual([false, true, false]);
    fireEvent.click(screen.getByRole('switch', { name: /up and down.*mouse/i }));
    expect(now()).toEqual([true, true, false]);
    fireEvent.click(screen.getByTestId('invert-pad'));
    expect(now()).toEqual([true, false, false]);
  } finally { delete navigator.maxTouchPoints; vi.unstubAllGlobals(); }
});

it('a dial stands where its setting is, filled up to there, and moves it', () => {
  g().setSfxVolume(0.25);
  panel();
  const dial = screen.getAllByRole('slider').find((d) => d.value === '0.25');
  expect(dial.style.getPropertyValue('--pct')).toBe('25%');
  fireEvent.change(dial, { target: { value: '0.7' } });
  expect([g().sfxVolume, dial.style.getPropertyValue('--pct')]).toEqual([0.7, '70%']);
});

it('the language chosen is read at once, and at the next start', async () => {
  const chinese = () => whenLoaded(() => g().locale === 'zh-CN'); // its table comes when it is asked for
  panel();
  const reads = () => screen.getByTestId('settings-panel').textContent;
  fireEvent.click(screen.getByRole('button', { name: '中文' }));
  expect(await chinese()).toBe(true);
  expect(reads()).toContain('语言');
  cleanup();
  session();
  expect(await chinese()).toBe(true);
  panel();
  fireEvent.click(screen.getByRole('button', { name: 'English' }));
  expect(reads()).toContain('Language');
});

it('the strength of the shaking outlives a change of any other setting in a later session', () => {
  g().setJuiceIntensity(0.4);
  for (const change of [() => g().setSfxVolume(0.2), () => g().setMusicVolume(0.2), () => g().setMasterMuted(true), () => g().setLookSensitivity(1.7), () => g().setFrameCap(0)]) {
    session();
    change();
  }
  session();
  expect(g()).toMatchObject({ juiceIntensity: 0.4, sfxVolume: 0.2, musicVolume: 0.2, masterMuted: true, lookSensitivity: 1.7, frameCap: 0 });
});

it('Reduced Motion stills it, over a reload too, and gives it back as it was; the dial itself takes the switch off', () => {
  g().setJuiceIntensity(0.4);
  g().applyReducedMotion(true); // the system's own preference
  expect(g().juiceIntensity).toBe(0);
  g().applyReducedMotion(false);
  expect(g().juiceIntensity).toBe(0.4);
  g().setReducedMotion(true);
  session();
  expect([g().reducedMotion, g().juiceIntensity]).toEqual([true, 0]);
  g().setReducedMotion(false);
  expect(g().juiceIntensity).toBe(0.4);
  g().setReducedMotion(true);
  g().setJuiceIntensity(0.7);
  expect([g().reducedMotion, g().juiceIntensity]).toEqual([false, 0.7]);
  g().setJuiceIntensity(0);
  expect(g().reducedMotion).toBe(false);
});
