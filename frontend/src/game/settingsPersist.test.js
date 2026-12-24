import { describe, it, expect, vi } from 'vitest';
import { sanitizeSettings, loadSettings, saveSettings, initSettingsPersistence, SETTINGS_KEY } from './settingsPersist.js';

// minimal in-memory Storage stand-in
const fakeStorage = (init = {}) => {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    _dump: () => m,
  };
};

describe('sanitizeSettings', () => {
  it('returns {} for non-object input', () => {
    expect(sanitizeSettings(null)).toEqual({});
    expect(sanitizeSettings(42)).toEqual({});
    expect(sanitizeSettings(undefined)).toEqual({});
  });

  it('coerces masterMuted to a boolean', () => {
    expect(sanitizeSettings({ masterMuted: 1 })).toEqual({ masterMuted: true });
    expect(sanitizeSettings({ masterMuted: 0 })).toEqual({ masterMuted: false });
    expect(sanitizeSettings({ masterMuted: 'yes' })).toEqual({ masterMuted: true });
  });

  it('clamps numeric dials to their ranges', () => {
    expect(sanitizeSettings({ sfxVolume: 5 })).toEqual({ sfxVolume: 1 });
    expect(sanitizeSettings({ sfxVolume: -3 })).toEqual({ sfxVolume: 0 });
    expect(sanitizeSettings({ juiceIntensity: 0.5 })).toEqual({ juiceIntensity: 0.5 });
    expect(sanitizeSettings({ lookSensitivity: 99 })).toEqual({ lookSensitivity: 2.5 });
    expect(sanitizeSettings({ lookSensitivity: 0 })).toEqual({ lookSensitivity: 0.3 }); // lo clamp 0.3
  });

  it('drops unknown keys (only the known dials survive)', () => {
    expect(sanitizeSettings({ hacker: 'evil', sfxVolume: 0.5 })).toEqual({ sfxVolume: 0.5 });
  });

  it('does not inherit a dial from the prototype chain', () => {
    expect(sanitizeSettings(Object.create({ sfxVolume: 0.9 }))).toEqual({});
    expect(sanitizeSettings(Object.create({ masterMuted: true }))).toEqual({});
  });
});

describe('loadSettings', () => {
  it('returns {} when nothing is stored', () => {
    expect(loadSettings(fakeStorage())).toEqual({});
  });
  it('reads + sanitizes a stored blob (clamps + drops unknowns)', () => {
    const s = fakeStorage({ [SETTINGS_KEY]: JSON.stringify({ sfxVolume: 9, hacker: 1, masterMuted: 1 }) });
    expect(loadSettings(s)).toEqual({ sfxVolume: 1, masterMuted: true });
  });
  it('never throws on invalid JSON -> {}', () => {
    expect(loadSettings(fakeStorage({ [SETTINGS_KEY]: '{not json' }))).toEqual({});
  });
  it('never throws on a throwing storage -> {}', () => {
    expect(loadSettings({ getItem: () => { throw new Error('blocked'); } })).toEqual({});
  });
});

describe('saveSettings', () => {
  it('writes the SANITIZED dials under SETTINGS_KEY and returns true', () => {
    const s = fakeStorage();
    expect(saveSettings({ sfxVolume: 5, hacker: 1 }, s)).toBe(true);
    const written = JSON.parse(s.getItem(SETTINGS_KEY));
    expect(written).toEqual({ sfxVolume: 1 }); // clamped, unknown dropped
  });
});

describe('initSettingsPersistence guards', () => {
  it('is a safe no-op when localStorage is absent (node env)', () => {
    const store = { setState: vi.fn(), getState: () => ({}), subscribe: vi.fn() };
    initSettingsPersistence(store); // node test env has no localStorage
    expect(store.setState).not.toHaveBeenCalled();
  });
  it('lets the game open where the browser blocks site data, and the name itself throws', () => {
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new DOMException('denied', 'SecurityError'); } });
    try { expect(() => initSettingsPersistence(fakeStore())).not.toThrow(); } finally { delete globalThis.localStorage; }
  });
});

// A minimal zustand-shaped store: getState/setState (merge) + a real subscribe so the persist glue can fire.
const fakeStore = (initial = {}) => {
  let state = { juiceIntensity: 1, sfxVolume: 1, musicVolume: 1, masterMuted: false, lookSensitivity: 1, ...initial };
  const subs = new Set();
  return {
    getState: () => state,
    setState: (patch) => { state = { ...state, ...patch }; },
    subscribe: (cb) => { subs.add(cb); return () => subs.delete(cb); },
    _change: (patch) => { state = { ...state, ...patch }; for (const cb of subs) cb(state); }, // fire a store change
  };
};

describe('initSettingsPersistence hydrate + persist glue (injected storage)', () => {
  it('HYDRATES the store from stored prefs on boot (sanitized)', () => {
    const storage = fakeStorage({ [SETTINGS_KEY]: JSON.stringify({ sfxVolume: 0.4, masterMuted: true, bogus: 9 }) });
    const store = fakeStore();
    initSettingsPersistence(store, storage);
    expect(store.getState().sfxVolume).toBe(0.4);       // MUTATION-PROOF: drop store.setState(loaded) -> RED
    expect(store.getState().masterMuted).toBe(true);
    expect('bogus' in store.getState()).toBe(false);    // unknown key never hydrated
  });

  it('PERSISTS a watched-dial change to storage (sanitized)', () => {
    const storage = fakeStorage();
    const store = fakeStore();
    initSettingsPersistence(store, storage);
    store._change({ sfxVolume: 0.25 });
    expect(JSON.parse(storage.getItem(SETTINGS_KEY)).sfxVolume).toBe(0.25); // MUTATION-PROOF: drop saveSettings -> RED
  });

  it('does NOT persist when no watched dial changed (the sameSettings guard, no redundant writes)', () => {
    const storage = fakeStorage();
    const store = fakeStore();
    initSettingsPersistence(store, storage);
    store._change({ unrelated: 42 }); // not one of the 5 dials
    expect(storage.getItem(SETTINGS_KEY)).toBeNull();
  });

  it('the returned cleanup unsubscribes (no persist after cleanup)', () => {
    const storage = fakeStorage();
    const store = fakeStore();
    const cleanup = initSettingsPersistence(store, storage);
    cleanup();
    store._change({ sfxVolume: 0.9 });
    expect(storage.getItem(SETTINGS_KEY)).toBeNull();
  });
});

describe('the language persists', () => {
  it('keeps en and zh-CN and drops anything else', () => {
    expect(sanitizeSettings({ locale: 'zh-CN' }).locale, 'a saved Chinese locale was dropped').toBe('zh-CN');
    expect(sanitizeSettings({ locale: 'en' }).locale).toBe('en');
    expect('locale' in sanitizeSettings({ locale: 'fr' }), 'an unknown locale was kept').toBe(false);
    expect('locale' in sanitizeSettings({ locale: 7 })).toBe(false);
  });

  it('restores a saved locale through setLocale, and saves a change of language', () => {
    const storage = fakeStorage({ [SETTINGS_KEY]: JSON.stringify({ locale: 'zh-CN' }) });
    const setLocale = vi.fn();
    const store = fakeStore({ locale: 'en', setLocale });
    initSettingsPersistence(store, storage);
    expect(setLocale, 'the saved locale was not restored through setLocale').toHaveBeenCalledWith('zh-CN');
    expect(store.getState().locale, 'the locale was written raw, past the lazy line fetch').toBe('en');

    store._change({ localeChoice: 'zh-CN' });
    store._change({ localeChoice: 'en' });
    expect(JSON.parse(storage.getItem(SETTINGS_KEY)).locale, 'a change of language was not saved').toBe('en');
  });
});
