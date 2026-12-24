// settingsPersist.ts: the player's settings kept in this browser. Whatever is read or written goes through sanitizeSettings, so a broken blob brings nothing
// bad in.
import type { GameState, GameStore } from '../store/gameState.ts';

export const SETTINGS_KEY = 'crafty_settings';

type Locale = 'en' | 'zh-CN';
interface Settings {
  juiceIntensity: number;
  sfxVolume: number;
  musicVolume: number;
  masterMuted: boolean;
  lookSensitivity: number;
  frameCap: number;
  locale: Locale;
  /** The player's own say; none yet follows the device. */
  reducedMotion?: boolean;
}
/** What storage held: any of them, holding anything. */
type Loose = { [K in keyof Settings]?: unknown };

const LOCALES: ReadonlySet<unknown> = new Set(['en', 'zh-CN']);

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const NUM = {
  juiceIntensity: (v: number) => clamp(v, 0, 1),
  sfxVolume: (v: number) => clamp(v, 0, 1),
  musicVolume: (v: number) => clamp(v, 0, 1),
  lookSensitivity: (v: number) => clamp(v, 0.3, 2.5),
};

/** The known settings of `raw`, each held to its range; anything else is dropped. */
export function sanitizeSettings(raw: Loose | null | undefined): Partial<Settings> {
  const out: Partial<Settings> = {};
  if (!raw || typeof raw !== 'object') return out;
  // Its own properties only: `in` would read what somebody put on Object.prototype.
  const has = (k: keyof Settings) => Object.prototype.hasOwnProperty.call(raw, k);
  if (has('masterMuted')) out.masterMuted = !!raw.masterMuted;
  // Kept only as the player's own say: absent, the game follows the device's preference.
  if (has('reducedMotion') && typeof raw.reducedMotion === 'boolean') out.reducedMotion = raw.reducedMotion;
  // 60, or 0 for no cap.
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

export function loadSettings(storage: Pick<Storage, 'getItem'>): Partial<Settings> {
  try {
    const raw = storage.getItem(SETTINGS_KEY);
    if (!raw) return {};
    return sanitizeSettings(JSON.parse(raw));
  } catch {
    return {};
  }
}

/** Whether storage took them. */
export function saveSettings(settings: Loose, storage: Pick<Storage, 'setItem'>): boolean {
  try {
    storage.setItem(SETTINGS_KEY, JSON.stringify(sanitizeSettings(settings)));
    return true;
  } catch {
    return false;
  }
}

const pick = (state: GameState) => ({
  // What the player chose, not what is in effect: the device's wish for less motion must not end up as their own.
  juiceIntensity: state.juiceIntensityChoice,
  reducedMotion: state.reducedMotionChoice,
  sfxVolume: state.sfxVolume,
  musicVolume: state.musicVolume,
  masterMuted: state.masterMuted,
  lookSensitivity: state.lookSensitivity,
  frameCap: state.frameCap,
  locale: state.localeChoice,
});

type Picked = ReturnType<typeof pick>;
const sameSettings = (a: Picked, b: Picked) =>
  a.juiceIntensity === b.juiceIntensity && a.reducedMotion === b.reducedMotion && a.sfxVolume === b.sfxVolume &&
  a.musicVolume === b.musicVolume && a.masterMuted === b.masterMuted &&
  a.lookSensitivity === b.lookSensitivity && a.frameCap === b.frameCap && a.locale === b.locale;

/** This browser's storage, or null where there is none. With cookies blocked, reading its name throws. */
const ours = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };

/** Once, at boot: what was stored goes into the store, and from then on every change is stored. */
export function initSettingsPersistence(store: Pick<GameStore, 'getState' | 'setState' | 'subscribe'>, storage: Pick<Storage, 'getItem' | 'setItem'> | null = ours()): () => void {
  if (!storage) return () => {};
  const loaded: ReturnType<typeof loadSettings> & Partial<Pick<GameState, 'juiceIntensityChoice' | 'reducedMotionChoice'>> = loadSettings(storage);
  // What was saved is the choice, so both are set: the next save reads the choice.
  if (Object.prototype.hasOwnProperty.call(loaded, 'juiceIntensity')) loaded.juiceIntensityChoice = loaded.juiceIntensity;
  if (Object.prototype.hasOwnProperty.call(loaded, 'reducedMotion')) loaded.reducedMotionChoice = loaded.reducedMotion;
  if (loaded.reducedMotion) loaded.juiceIntensity = 0;
  // setLocale fetches the lines before it flips; written straight in, their keys would show until then.
  const { locale, ...dials } = loaded;
  if (Object.keys(dials).length) store.setState(dials);
  if (locale) store.getState().setLocale?.(locale);
  let prev = pick(store.getState());
  return store.subscribe((state) => {
    const cur = pick(state);
    if (!sameSettings(prev, cur)) {
      prev = cur;
      saveSettings(cur, storage);
    }
  });
}
