import { useGameStore } from '../store/useGameStore.jsx';
import { STRINGS } from './strings.js';
import type { CoopLine } from '../net/ui/coopStrings.ts';

/** What stands in a line's `{braces}`. A name that is null would be read out as "null". */
export type Vars = Readonly<Record<string, string | number>>;
type Tables = Readonly<Record<string, Readonly<Record<string, string>> | undefined>>;
/** The friends' lines are named by their own table: a 'coop.' key it does not hold is an error. */
type Line<K extends string> = [Exclude<Extract<K, `coop.${string}`>, CoopLine>] extends [never] ? K : CoopLine;

function interpolate(str: string, vars?: Vars) {
  if (!vars) return str;
  return str.replace(/\{(\w+)\}/g, (_, k) => (k in vars ? String(vars[k]) : `{${k}}`));
}

/** Translate `key` in `locale`, whatever the store holds: the English a save keeps, or a fixed locale. Fallback:
 *  locale -> en -> key. */
export function tIn(locale: string, key: string, vars?: Vars) {
  const en: Readonly<Record<string, string>> = STRINGS.en;
  const table = (STRINGS as Tables)[locale] || en;
  const raw = key in table ? table[key] : (key in en ? en[key] : key);
  return interpolate(raw, vars);
}

/** The touch device's lines (i18n/touchStrings.js), keyed as the lines they replace; null until that chunk loads, and
 *  it loads only on a touch device. */
let touch: Tables | null = null;
export function setTouchStrings(tables: Tables | null) { touch = tables; }
/** A touch device loads its own lines for copy that names a keyboard key; a desktop never fetches the chunk. */
export function loadTouchStrings(isTouch: boolean) {
  return isTouch ? import('./touchStrings.js').then((m) => setTouchStrings(m.TOUCH_STRINGS)) : null;
}

/** Translate `key` for the current store locale. Fallback: locale -> en -> key. On a touch device a line that names a
 *  keyboard key or a mouse button reads its touch line instead, in the same locale (falling back as tIn does). */
export function t<K extends string>(key: Line<K>, vars?: Vars): string {
  const locale = useGameStore.getState().locale || 'en';
  const alt = touch && (touch[locale] || touch.en);
  return alt && key in alt ? interpolate(alt[key], vars) : tIn(locale, key, vars);
}

/** React hook: re-renders the component on locale change and returns a bound t. */
export function useT() {
  useGameStore((s) => s.locale); // subscribe -> re-render on toggle
  return t;
}
