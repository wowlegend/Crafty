// settingsPersist.js — persist the player's audio/feedback/look prefs across sessions (local-first,
// mirrors the worldSaves.js safe-localStorage pattern). The PERSISTABLE surface is exactly the store's
// dials and the locale; everything is sanitized/clamped on the way in AND out so a corrupt or tampered blob can never
// inject bad state, and only known keys are ever written.
import type { GameState, GameStore } from '../store/gameState.ts';

export const SETTINGS_KEY = 'crafty_settings';

type Locale = 'en' | 'zh-CN';
interface Settings {
  juiceIntensity: number;
  sfxVolume: number;
  musicVolume: number;
  masterMuted: boolean;
  lookSensitivity: number;
  invertMouse: boolean;
  invertPad: boolean;
  invertTouch: boolean;
  frameCap: number;
  locale: Locale;
  /** The player's own say; none yet follows the device. */
  reducedMotion?: boolean;
}
/** What storage held: any of them, holding anything. */
type Loose = { [K in keyof Settings]?: unknown };

/** @internal Exported for the tests that enumerate it. */
export const SETTINGS_DEFAULTS: Readonly<Settings> = {
  juiceIntensity: 1,
  sfxVolume: 1,
  musicVolume: 1,
  masterMuted: false,
  lookSensitivity: 1,
  invertMouse: false,
  invertPad: false,
  invertTouch: false,
  frameCap: 60,
  locale: 'en',
};
/** The language of whoever has not chosen one: Chinese where the browser asks for it first, in any of its scripts. */
export const deviceLocale = (): Locale => (/^zh\b/i.test(globalThis.navigator?.language ?? '') ? 'zh-CN' : 'en');
const LOCALES: ReadonlySet<unknown> = new Set(['en', 'zh-CN']);

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const INVERTS = ['invertMouse', 'invertPad', 'invertTouch'] as const;
const NUM = {
  juiceIntensity: (v: number) => clamp(v, 0, 1),
  sfxVolume: (v: number) => clamp(v, 0, 1),
  musicVolume: (v: number) => clamp(v, 0, 1),
  lookSensitivity: (v: number) => clamp(v, 0.3, 2.5),
};

// Pure: pick only the known dials from `raw`, coercing/clamping each; drop unknown + non-finite values.
export function sanitizeSettings(raw: Loose | null | undefined): Partial<Settings> {
  const out: Partial<Settings> = {};
  if (!raw || typeof raw !== 'object') return out;
  // OWN PROPERTIES ONLY. `in` walks the prototype chain, so an object arriving with a polluted
  // prototype — which is exactly what a prototype-pollution attack produces, globally, on
  // Object.prototype — would have had that inherited value read straight into the "sanitized" output.
  // A sanitizer that inherits from the attacker is the opposite of a sanitizer.
  const has = (k: keyof Settings) => Object.prototype.hasOwnProperty.call(raw, k);
  if (has('masterMuted')) out.masterMuted = !!raw.masterMuted;
  for (const k of INVERTS) if (has(k)) out[k] = raw[k] === true;
  // Kept only as the player's own say: absent, the game follows the device's preference.
  if (has('reducedMotion') && typeof raw.reducedMotion === 'boolean') out.reducedMotion = raw.reducedMotion;
  // The frame cap is a CHOICE of two, never a number to clamp: 60 or 0 (unlimited). Anything else is dropped.
  if (has('frameCap') && (raw.frameCap === 0 || raw.frameCap === 60)) out.frameCap = raw.frameCap;
  if (has('locale') && LOCALES.has(raw.locale)) out.locale = raw.locale as Locale;
  for (const k of Object.keys(NUM) as (keyof typeof NUM)[]) {
    if (has(k)) {
      const n = Number(raw[k]);
      if (Number.isFinite(n)) out[k] = NUM[k](n);
    }
  }
  return out;
}

// Read + sanitize the stored prefs. `storage` is injectable for tests; never throws.
export function loadSettings(storage: Pick<Storage, 'getItem'>): Partial<Settings> {
  try {
    const raw = storage.getItem(SETTINGS_KEY);
    if (!raw) return {};
    return sanitizeSettings(JSON.parse(raw));
  } catch {
    return {};
  }
}

// Sanitize + write the known dials. Returns false on a throwing/blocked storage. Never throws.
export function saveSettings(settings: Loose, storage: Pick<Storage, 'setItem'>): boolean {
  try {
    storage.setItem(SETTINGS_KEY, JSON.stringify(sanitizeSettings(settings)));
    return true;
  } catch {
    return false;
  }
}

const pick = (state: GameState) => ({
  // The CHOICE persists, not the effective value: saving the effective one would write a 0 forced by an
  // OS preference into the player's own setting, and they would find their juice dial at zero next
  // session with the OS preference long since turned off.
  juiceIntensity: state.juiceIntensityChoice,
  reducedMotion: state.reducedMotionChoice,
  sfxVolume: state.sfxVolume,
  musicVolume: state.musicVolume,
  masterMuted: state.masterMuted,
  lookSensitivity: state.lookSensitivity,
  invertMouse: state.invertMouse,
  invertPad: state.invertPad,
  invertTouch: state.invertTouch,
  frameCap: state.frameCap,
  locale: state.localeChoice,
});

type Picked = ReturnType<typeof pick>;
const sameSettings = (a: Picked, b: Picked) => (Object.keys(a) as (keyof Picked)[]).every((k) => a[k] === b[k]);

/** This browser's storage, or null where there is none. With cookies blocked, reading its name throws. */
const ours = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };

// Glue (called once at boot): hydrate the store from storage, then persist on any dial change.
// `store` is the zustand store (getState/setState/subscribe); `storage`
// defaults to localStorage but is INJECTABLE so the hydrate+persist glue is unit-testable with a fake store.
export function initSettingsPersistence(store: Pick<GameStore, 'getState' | 'setState' | 'subscribe'>, storage: Pick<Storage, 'getItem' | 'setItem'> | null = ours()): () => void {
  if (!storage) { store.getState().setLocale?.(deviceLocale()); return () => {}; }
  const loaded: ReturnType<typeof loadSettings> & Partial<Pick<GameState, 'juiceIntensityChoice' | 'reducedMotionChoice'>> = loadSettings(storage);
  // The saved juice is the player's CHOICE (pick, below, persists juiceIntensityChoice), so it restores the choice as well
  // as the value in effect: the next save of any dial reads the choice.
  if (Object.prototype.hasOwnProperty.call(loaded, 'juiceIntensity')) loaded.juiceIntensityChoice = loaded.juiceIntensity;
  if (Object.prototype.hasOwnProperty.call(loaded, 'reducedMotion')) loaded.reducedMotionChoice = loaded.reducedMotion;
  if (loaded.reducedMotion) loaded.juiceIntensity = 0;
  // The locale goes through setLocale, which fetches the Chinese lines before it flips: a raw write would show their
  // keys until the fetch, and would leave <html lang> behind. The device's is no choice, so it is not saved until something is.
  const { locale = deviceLocale(), ...dials } = loaded;
  if (Object.keys(dials).length) store.setState(dials);
  store.getState().setLocale?.(locale);
  let prev = pick(store.getState());
  return store.subscribe((state) => {
    const cur = pick(state), was = prev;
    if (sameSettings(was, cur)) return;
    prev = cur;
    // Only the dials that were turned here go over what is stored: another tab may have turned the rest since.
    const turned = Object.fromEntries(Object.entries(cur).filter(([k, v]) => v !== was[k as keyof Picked]));
    saveSettings({ ...cur, ...loadSettings(storage), ...turned }, storage);
  });
}
