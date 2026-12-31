import { describe, it, expect, vi, afterEach } from 'vitest';
import { useGameStore } from '../store/useGameStore.jsx';
import { initSettingsPersistence, sanitizeSettings, SETTINGS_KEY } from './settingsPersist.js';

const S = () => useGameStore.getState();
const BOOT = { juiceIntensity: 1, juiceIntensityChoice: 1, reducedMotion: false, reducedMotionChoice: null, sfxVolume: 1, musicVolume: 1, masterMuted: false, lookSensitivity: 1, frameCap: 60, invertMouse: false, invertPad: false, invertTouch: false };
const browser = (seed) => {
  const m = new Map(seed === undefined ? [] : [[SETTINGS_KEY, typeof seed === 'string' ? seed : JSON.stringify(seed)]]);
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v), get kept() { return JSON.parse(m.get(SETTINGS_KEY) ?? '{}'); } };
};
let stop = null;
/** A visit: the store as the page boots it, and what this browser kept. */
const visit = (storage) => {
  stop?.();
  useGameStore.setState(BOOT);
  stop = initSettingsPersistence(useGameStore, storage);
};
afterEach(() => { stop?.(); stop = null; useGameStore.setState(BOOT); });

describe('what the player set', () => {
  it('is there at the next visit and the one after, whatever else they change meanwhile', () => {
    const changes = [
      ['sfxVolume', () => S().setSfxVolume(0.2), 0.2],
      ['musicVolume', () => S().setMusicVolume(0.2), 0.2],
      ['masterMuted', () => S().setMasterMuted(true), true],
      ['lookSensitivity', () => S().setLookSensitivity(1.7), 1.7],
      ['frameCap', () => S().setFrameCap(0), 0],
      ['invertPad', () => S().setInvertPad(true), true],
    ];
    const st = browser();
    visit(st);
    S().setJuiceIntensity(0.4);
    for (const [name, change, value] of changes) {
      visit(st);
      change();
      visit(st);
      expect([S().juiceIntensity, S()[name]], name).toEqual([0.4, value]);
    }
  });

  it('up and down are turned round only for a plain yes', () => {
    expect(sanitizeSettings({ invertMouse: true, invertPad: 'false', invertTouch: false })).toEqual({ invertMouse: true, invertPad: false, invertTouch: false });
  });

  it('what is damaged is brought in range or dropped, and what is no setting is left out', () => {
    visit(browser({ sfxVolume: 9, musicVolume: -3, lookSensitivity: 0, masterMuted: 1, frameCap: 30, bogus: 9 }));
    expect(S()).toMatchObject({ sfxVolume: 1, musicVolume: 0, lookSensitivity: 0.3, masterMuted: true, frameCap: 60 });
    expect('bogus' in S()).toBe(false);
    visit(browser('{not json'));
    expect(S()).toMatchObject(BOOT);
  });

  it('a tab left open since before does not undo what another one set', () => {
    const st = browser(), stops = [];
    const tab = () => {
      let state = { ...BOOT }; const heard = [];
      const store = { getState: () => state, setState: (s) => { const was = state; state = { ...state, ...s }; for (const f of heard) f(state, was); }, subscribe: (f) => { heard.push(f); return () => {}; } };
      stops.push(initSettingsPersistence(store, st));
      return store;
    };
    const old = tab(), young = tab();
    young.setState({ masterMuted: true, musicVolume: 0.3 });
    old.setState({ sfxVolume: 0.5 });
    expect(st.kept).toMatchObject({ masterMuted: true, musicVolume: 0.3, sfxVolume: 0.5 });
    for (const end of stops) end();
  });

  it('a browser that blocks site data, where the very name throws, still opens the game', () => {
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new DOMException('denied', 'SecurityError'); } });
    try { expect(() => initSettingsPersistence(useGameStore)()).not.toThrow(); } finally { delete globalThis.localStorage; }
    expect(() => visit({ getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } })).not.toThrow();
    expect(() => S().setSfxVolume(0.5)).not.toThrow();
  });
});

describe('Reduced Motion', () => {
  it('that the device asks for never becomes the player\'s own, and gives their strength back when it ends', () => {
    const st = browser({ juiceIntensity: 0.4 });
    visit(st);
    S().applyReducedMotion(true);
    expect(S().juiceIntensity).toBe(0);
    S().setSfxVolume(0.5);
    expect(st.kept.juiceIntensity).toBe(0.4);
    S().applyReducedMotion(false);
    expect(S().juiceIntensity).toBe(0.4);
  });

  it('switched on and off gives the player\'s strength back, over a reload too', () => {
    const st = browser({ juiceIntensity: 0.4 });
    visit(st);
    S().setReducedMotion(true);
    expect(S().juiceIntensity).toBe(0);
    visit(st);
    expect([S().reducedMotion, S().juiceIntensity]).toEqual([true, 0]);
    S().setReducedMotion(false);
    expect([S().juiceIntensity, st.kept.juiceIntensity]).toEqual([0.4, 0.4]);
  });

  it('is not a strength of 0, and moving the strength under it turns it off', () => {
    visit(browser());
    S().setJuiceIntensity(0);
    expect(S().reducedMotion).toBe(false);
    S().setReducedMotion(true);
    S().setJuiceIntensity(0.7);
    expect([S().reducedMotion, S().juiceIntensity]).toEqual([false, 0.7]);
  });
});

it('the language comes back through setLocale, which fetches its lines, and a change of it is kept; one we have not is dropped', () => {
  expect(sanitizeSettings({ locale: 'fr' })).toEqual({});
  const st = browser({ locale: 'zh-CN' });
  const setLocale = vi.spyOn(S(), 'setLocale').mockImplementation(() => {});
  useGameStore.setState({ setLocale });
  visit(st);
  expect(setLocale).toHaveBeenCalledWith('zh-CN');
  useGameStore.setState({ localeChoice: 'zh-CN' });
  useGameStore.setState({ localeChoice: 'en' });
  expect(st.kept.locale).toBe('en');
  useGameStore.setState(useGameStore.getInitialState());
});
