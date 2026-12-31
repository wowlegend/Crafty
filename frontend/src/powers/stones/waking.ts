// waking.ts: a Heart or a bond wakes, and it is a moment: light goes up round the player in the colours of what woke it, the ground rings, and one line says what
// has just changed. It waits for the page to be closed and for a fight to be over, and one waits for another.
import { create } from 'zustand';
import type { GameState } from '../../store/gameState.ts';
import { worldNow } from '../../game/worldClock.ts';
import { getInput } from '../../input/inputState.ts';
import { isInputLive } from '../../input/inputLive.ts';
import { GameMethods } from '../../GameMethods.ts';
import { getStance } from '../../game/combatStance.ts';
import { AWAKENS } from '../../motion/casts.ts';
import { heartsOf } from '../book.ts';
import { familiesOf, type Bond } from '../bonds.ts';
import { woken } from '../build.ts';
import type { Curse } from '../curses.ts';
import { FAMILIES, HEART_OF, type Family, type Heart } from '../runes.ts';
import { S, me, shake } from '../runes/kit.ts';
import { show } from '../stage.ts';
import { goesOff, pounds, sound } from '../weight.ts';

export type Waking = { kind: 'heart'; id: Heart } | { kind: 'bond'; id: Bond } | { kind: 'curse'; id: Curse };
export const LIGHT_MS = 1700, WORDS_MS = 5200, LEAST_MS = 2200;
/** The light that stands round the player now, for the drawing. */
export const light: { at: number; families: readonly Family[] } = { at: -Infinity, families: [] };
/** What the words on the screen say. */
export const useWaking = create<{ now: Waking | null }>()(() => ({ now: null }));

const waits: Waking[] = [];
let until = 0, due = 0;

/** The Hearts that a change of the book has come to give, with whether each is worn: over one won from a boss it is not (book.ts wearRune). Not the beast's, which
 *  everybody has from the first, and none that comes with a change of the whole way of fighting. */
export function heartsBy({ runeBook: a }: Pick<GameState, 'runeBook'>, { runeBook: b }: Pick<GameState, 'runeBook'>): { h: Heart; worn: boolean }[] {
  if (a.owned === b.owned) return [];
  const has = heartsOf(a), had = heartsOf(b);
  return FAMILIES.map((f) => HEART_OF[f]).filter((h) => h !== 'beast' && has.includes(h) && !had.includes(h)).map((h) => ({ h, worn: a.heart === h }));
}
/** What a change of the book has woken. A pair of families that has woken before is no news. */
export function wokenBy(s: Pick<GameState, 'runeBook'>, p: Pick<GameState, 'runeBook'>): Waking[] {
  const a = s.runeBook, b = p.runeBook, out: Waking[] = heartsBy(s, p).filter((x) => x.worn).map(({ h }) => ({ kind: 'heart', id: h }));
  for (const id of a.known ?? []) if (!b.known?.includes(id)) out.push({ kind: 'bond', id });
  for (const id of a.curses ?? []) if (!b.curses?.includes(id)) out.push({ kind: 'curse', id });
  return out;
}
export function wakes(list: readonly Waking[]) { if (list.length) { if (!waits.length) due = worldNow() + 650; waits.push(...list); } }

const FAMILY_OF = Object.fromEntries(FAMILIES.map((f) => [HEART_OF[f], f])) as Partial<Record<Heart, Family>>;
export const familiesIn = (w: Waking): readonly Family[] => (w.kind === 'bond' ? familiesOf(w.id) : w.kind === 'heart' && FAMILY_OF[w.id] ? [FAMILY_OF[w.id]!] : []);

/** One frame: the next that waits, once the last has been read. */
export function stepWaking() {
  const now = worldNow();
  // Its words are in nobody's way in a fight, and once the Heart is used they have been read.
  if (until && (now > until || woken() || (getStance().engaged && now > until - WORDS_MS + LEAST_MS))) { until = 0; useWaking.setState({ now: null }); due = now + 300; }
  if (until || !waits.length || now < due || getStance().engaged || !isInputLive(S(), getInput().active)) return;
  const w = waits.shift()!, p = me();
  until = now + WORDS_MS;
  useWaking.setState({ now: w });
  if (!p) return;
  const at = { x: p.x, y: p.y - 0.87, z: p.z };
  light.at = now;
  light.families = familiesIn(w);
  if (w.kind === 'curse') { sound('aggroGrowl', p, 0.45, 40); sound('thunder', p, 0.6, 40); show('implode', 'void', { ...p }, 520, 3); shake(1.6); return; }
  sound('thunder', p, w.kind === 'heart' ? 0.7 : 1.05, 60);
  sound('rune', p, 0.63, 40);
  sound('rune', p, 0.94, 40);
  if (w.kind === 'heart') sound('rune', p, 1.26, 40);
  show('arrive', 'steel', at, 640, w.kind === 'heart' ? 6 : 4);
  show('ring', 'steel', at, 900, w.kind === 'heart' ? 9 : 6);
  show('flash', 'steel', { ...p }, 180, 2);
  goesOff('steel', w.kind === 'heart' ? 3 : 2, at);
  pounds(at, w.kind === 'heart' ? 5 : 4);
  shake(w.kind === 'heart' ? 2.4 : 1.6);
  S().triggerBloomSpike?.(170);
  GameMethods.castPose?.(AWAKENS);
  // The Heart is to be tried now, not tomorrow: the fire is full.
  if (w.kind === 'heart') S().gainEmber?.(100);
}
export function clearWaking() { waits.length = 0; until = due = 0; light.at = -Infinity; useWaking.setState({ now: null }); }
