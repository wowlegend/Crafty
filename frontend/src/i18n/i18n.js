import { useGameStore } from '../store/useGameStore.jsx';
import { STRINGS } from './strings.js';

/** The locales the string tables hold: the tests enumerate them, and night/nightStrings.js merges into each. */
export const LOCALES = ['en', 'zh-CN'];

function interpolate(str, vars) {
  if (!vars) return str;
  return str.replace(/\{(\w+)\}/g, (_, k) => (k in vars ? String(vars[k]) : `{${k}}`));
}

/** Translate `key` in `locale`, whatever the store holds: the English a save keeps, or a fixed locale. Fallback:
 *  locale -> en -> key. */
export function tIn(locale, key, vars) {
  const table = STRINGS[locale] || STRINGS.en;
  const raw = key in table ? table[key] : (key in STRINGS.en ? STRINGS.en[key] : key);
  return interpolate(raw, vars);
}

/** The touch device's lines (i18n/touchStrings.js), keyed as the lines they replace; null until that chunk loads, and
 *  it loads only on a touch device. */
let touch = null;
export function setTouchStrings(tables) { touch = tables; }
/** A touch device loads its own lines for copy that names a keyboard key; a desktop never fetches the chunk. */
export function loadTouchStrings(isTouch) {
  return isTouch ? import('./touchStrings.js').then((m) => setTouchStrings(m.TOUCH_STRINGS)) : null;
}

/** Translate `key` for the current store locale. Fallback: locale -> en -> key. On a touch device a line that names a
 *  keyboard key or a mouse button reads its touch line instead, in the same locale (falling back as tIn does). */
export function t(key, vars) {
  const locale = useGameStore.getState().locale || 'en';
  const alt = touch && (touch[locale] || touch.en);
  return alt && key in alt ? interpolate(alt[key], vars) : tIn(locale, key, vars);
}

/** React hook: re-renders the component on locale change and returns a bound t. */
export function useT() {
  useGameStore((s) => s.locale); // subscribe -> re-render on toggle
  return t;
}
