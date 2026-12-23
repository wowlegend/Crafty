// settingsPersist.js — persist the player's audio/feedback/look prefs across sessions (local-first,
// mirrors the worldSaves.js safe-localStorage pattern). The PERSISTABLE surface is exactly the 6 store
// dials and the locale; everything is sanitized/clamped on the way in AND out so a corrupt or tampered blob can never
// inject bad state, and only known keys are ever written. Capture-GUARDED at the init seam so the visual
// harness never reads/writes localStorage (deterministic baselines).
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

/** @internal Exported for the tests that enumerate it. */
export const SETTINGS_DEFAULTS: Readonly<Settings> = {
  juiceIntensity: 1,
  sfxVolume: 1,
  musicVolume: 1,
  masterMuted: false,
  lookSensitivity: 1,
  frameCap: 60,
  locale: 'en',
};
const LOCALES: ReadonlySet<unknown> = new Set(['en', 'zh-CN']);

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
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
  frameCap: state.frameCap,
  locale: state.locale,
});

type Picked = ReturnType<typeof pick>;
const sameSettings = (a: Picked, b: Picked) =>
  a.juiceIntensity === b.juiceIntensity && a.reducedMotion === b.reducedMotion && a.sfxVolume === b.sfxVolume &&
  a.musicVolume === b.musicVolume && a.masterMuted === b.masterMuted &&
  a.lookSensitivity === b.lookSensitivity && a.frameCap === b.frameCap && a.locale === b.locale;

// Glue (called once at boot): hydrate the store from storage, then persist on any dial change.
// Capture-guarded at BOTH ends: once at boot (for a harness that is already in capture) and again inside
// the subscriber (for the normal case, where capture is entered after boot). This comment used to claim
// the no-op property while only the boot check existed, which is the situation it could never cover.
// `store` is the zustand store (getState/setState/subscribe); `isCapture` gates the storage touch; `storage`
// defaults to localStorage but is INJECTABLE so the hydrate+persist glue is unit-testable with a fake store.
export function initSettingsPersistence(store: Pick<GameStore, 'getState' | 'setState' | 'subscribe'>, isCapture?: () => boolean, storage: Pick<Storage, 'getItem' | 'setItem'> | null = (typeof localStorage !== 'undefined' ? localStorage : null)): () => void {
  if (typeof isCapture === 'function' && isCapture()) return () => {};
  if (!storage) return () => {};
  const loaded: ReturnType<typeof loadSettings> & Partial<Pick<GameState, 'juiceIntensityChoice' | 'reducedMotionChoice'>> = loadSettings(storage);
  // The saved juice is the player's CHOICE (pick, below, persists juiceIntensityChoice), so it restores the choice as well
  // as the value in effect: the next save of any dial reads the choice.
  if (Object.prototype.hasOwnProperty.call(loaded, 'juiceIntensity')) loaded.juiceIntensityChoice = loaded.juiceIntensity;
  if (Object.prototype.hasOwnProperty.call(loaded, 'reducedMotion')) loaded.reducedMotionChoice = loaded.reducedMotion;
  if (loaded.reducedMotion) loaded.juiceIntensity = 0;
  // The locale goes through setLocale, which fetches the Chinese lines before it flips: a raw write would show their
  // keys until the fetch, and would leave <html lang> behind.
  const { locale, ...dials } = loaded;
  if (Object.keys(dials).length) store.setState(dials);
  if (locale) store.getState().setLocale?.(locale);
  let prev = pick(store.getState());
  return store.subscribe((state) => {
    // The LATE check, and it is the load-bearing one. The guard at the top of this function runs at boot,
    // and the harness enters capture AFTER boot — so that check can only ever answer "we are not in
    // capture", the one answer it never needed to give. Without this line the subscriber persisted every
    // dial change for the whole capture session, while the header six lines up claimed the opposite.
    //
    // Placed BEFORE the sameSettings comparison so `prev` does not advance while suppressed. Honest
    // limit: moving it after the comparison was mutation-tested and NO failing sequence could be
    // constructed — capture is harness-only, so a dial changed under it is never a value a player wanted
    // kept. The position is kept for clarity of intent, not because a bug depends on it.
    if (typeof isCapture === 'function' && isCapture()) return;
    const cur = pick(state);
    if (!sameSettings(prev, cur)) {
      prev = cur;
      saveSettings(cur, storage);
    }
  });
}
