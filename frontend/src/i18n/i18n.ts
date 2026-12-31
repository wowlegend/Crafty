import { useSyncExternalStore } from 'react';
import { useGameStore } from '../store/useGameStore.jsx';
import { surely } from '../utils/late.ts';
import { STRINGS, type BootLine, type LinesOf, type Locale } from './strings.ts';
import type { CreatureLine } from './creatureStrings.ts';
import type { CounterLine } from './counterStrings.ts';
import type { MenuLine } from './menuStrings.ts';
import type { PowerLine } from './powerStrings.ts';
import type { BondLine } from './bondStrings.ts';
import type { LawLine } from './lawStrings.ts';
import type { TOUCH_STRINGS } from './touchStrings.ts';
import type { FishingLine } from '../fishing/strings.ts';
import type { BellLine } from '../missions/bell/words.ts';
import type { GiantLine } from '../missions/giant/words.ts';
import type { MirrorLine } from '../missions/mirror/words.ts';
import type { PupLine } from '../missions/pup/words.ts';
import type { RiftLine } from '../missions/rift/words.ts';
import type { LanternLine } from '../missions/lanterns/words.ts';
import type { TowerLine } from '../missions/tower/words.ts';
import type { MapsLine } from '../missions/maps/words.ts';
import type { MissionLine } from '../missions/strings.ts';
import type { CaveLine } from '../missions/caves/words.ts';
import type { SecretLine } from '../missions/secrets/words.ts';
import type { CoopLine } from '../net/ui/coopStrings.ts';
import type { NIGHT_STRINGS } from '../night/nightStrings.js';
import type { ShipLine } from '../ship/words.ts';
import type { ArmsLine } from '../ui/crates/armsStrings.ts';
import type { WonderLine } from '../ui/crates/wonderWords.ts';
import type { EndingLine } from '../ui/ending/words.ts';
import type { StoryLine } from '../night/storyWords.ts';
import type { LordLine } from '../night/lords/words.ts';
import type { VigilLine } from '../vigil/words.ts';
import type { DeepLine } from '../night/deepWords.ts';
import type { SpeedLine } from '../speedTest/words.ts';

/** Every line there is, the boot's and each chunk's: a key no table holds does not compile. A new table joins here. */
export type Line = BootLine | MenuLine | PowerLine | CounterLine | CreatureLine | ArmsLine | WonderLine | FishingLine | ShipLine | CoopLine
  | LinesOf<typeof NIGHT_STRINGS> | MissionLine | BellLine | MirrorLine | PupLine | RiftLine | LanternLine | TowerLine | MapsLine | GiantLine | SecretLine | CaveLine | EndingLine | SpeedLine | StoryLine | BondLine | LordLine | DeepLine | VigilLine;
export type Line = BootLine | MenuLine | PowerLine | CounterLine | CreatureLine | ArmsLine | FishingLine | ShipLine | CoopLine
  | LinesOf<typeof NIGHT_STRINGS> | MissionLine | BellLine | MirrorLine | PupLine | RiftLine | LanternLine | TowerLine | MapsLine | GiantLine | SecretLine | CaveLine | EndingLine | SpeedLine | StoryLine | BondLine | LordLine | DeepLine | VigilLine | LawLine;

/** What stands in a line's `{braces}`. A name that is null would be read out as "null". */
export type Vars = Readonly<Record<string, string | number>>;
type Tables = Readonly<Record<string, Readonly<Record<string, string>> | undefined>>;

/** A line names a key as `{G}` or `{Space}`: that key, or the button that does its work on the controller in the player's hands (input/pad.ts says which). */
let called = (key: string) => key, buttons = false;
/** `pad`: a controller is in the hands, on a tablet too, and hides what a thumb would press. */
export function callKeys(by: (key: string) => string, pad = buttons) { called = by; buttons = pad; retell(); }
const KEY = /^(?:[A-Z]|Space|Shift)$/;

const interpolate = (str: string, vars?: Vars) => (str.includes('{')
  ? str.replace(/\{(\w+)\}/g, (whole, k) => (vars && k in vars ? String(vars[k]) : KEY.test(k) ? called(k) : whole)) : str);

/** Translate `key` in `locale`, whatever the store holds: the English a save keeps, or a fixed locale. Fallback:
 *  locale -> en -> key. */
export function tIn(locale: string, key: Line, vars?: Vars) {
  const { en } = STRINGS;
  const table = (STRINGS as Tables)[locale] || en;
  const raw = key in table ? table[key] : (key in en ? en[key] : key);
  return interpolate(raw, vars);
}

/** The touch device's lines (i18n/touchStrings.js), keyed as the lines they replace; null until that chunk loads, and
 *  it loads only on a touch device. */
let touch: Tables | null = null;
export function setTouchStrings(tables: Readonly<Record<Locale, Readonly<Record<LinesOf<typeof TOUCH_STRINGS>, string>>>> | null) {
  if (tables === touch) return;
  touch = tables;
  retell();
}
const readers = new Set<() => void>();
let told = 0;
/** What is on the screen is said anew: the words for these hands are others. */
function retell() { told += 1; for (const tell of readers) tell(); }
const readTouch = (tell: () => void) => { readers.add(tell); return () => { readers.delete(tell); }; };
let fingers = false;
/** A touch device loads its own lines for copy that names a keyboard key, and asks until it has them; a desktop never fetches the chunk.
 *  A laptop whose hands change (input/hands.ts) says so here each time. */
export function loadTouchStrings(isTouch: boolean) {
  fingers = isTouch;
  if (!isTouch) { setTouchStrings(null); return null; }
  return surely(() => import('./touchStrings.ts').then((m) => { if (fingers) setTouchStrings(m.TOUCH_STRINGS); }))();
}

/** What is said of the glass itself, or of the device: so it is with a controller held in front of it as well. */
const OF_THE_GLASS = /^(notice\.padSilent|gear\.hint|set\.|ui\.resume_hint|mission\.shot\.skip)/;
/** Translate `key` for the current store locale. Fallback: locale -> en -> key. On a touch device a line that names a
 *  keyboard key or a mouse button reads its touch line instead, in the same locale (falling back as tIn does), until a controller is taken up. */
export function t(key: Line, vars?: Vars): string {
  const locale = useGameStore.getState().locale || 'en';
  const alt = touch && (touch[locale] || touch.en);
  return alt && key in alt && !(buttons && key in STRINGS.en && !OF_THE_GLASS.test(key)) ? interpolate(alt[key], vars) : tIn(locale, key, vars);
}

/** `t`, handed to code that only says things. */
export type Say = typeof t;

/** React hook: re-renders the component when the language or the hands change, and returns a bound t. */
export function useT() {
  useGameStore((s) => s.locale); // subscribe -> re-render on toggle
  useSyncExternalStore(readTouch, () => told, () => told);
  return t;
}
