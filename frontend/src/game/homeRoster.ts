// homeRoster.ts: the creatures the player has bound and left at home: they live in the village (pets/homeCreatures.ts), and any of them comes along when
// asked. Before this a full squad could only let one go for good, and two players of three came nearest to closing the game there (31 Dec 2026). Pure.
import type { Ally as Member } from '../store/gameState.ts';
import { HYBRIDS } from './hybrids.ts';
import { MOB_TYPES } from './mobTypes.ts';
import { liveSquad } from './squadRoster.ts';

/** More than anybody has bound yet, and few enough for the page. */
export const HOME_MOST = 40;
/** So many of them are out at once, and stand guard on a night of monsters; the rest are indoors. */
export const OUT_MOST = 9;

/** A save's list, kept to what can live there. */
export const liveHome = (saved: unknown): Member[] => liveSquad(saved).slice(0, HOME_MOST);

const fused = (type: string) => Object.prototype.hasOwnProperty.call(HYBRIDS, type);
/** A creature of the roster's is among the mobs once its chunk is in, and before that nobody has a body to stay or go. */
const health = (type: string): number => (fused(type) ? HYBRIDS[type as keyof typeof HYBRIDS].health : MOB_TYPES[type]?.health ?? 0);

/** Which of `squad` stays at home when one more comes along and there is no room: a plain one before a fused one or a starlit one, then the weakest, then the last to come. */
export function whoStays(squad: readonly Member[]): number {
  let at = -1;
  squad.forEach((m, i) => {
    if (at < 0) { at = i; return; }
    const was = squad[at], by = Number(fused(m.type)) - Number(fused(was.type)) || Number(!!m.starlit) - Number(!!was.starlit) || health(m.type) - health(was.type) || (m.wins ?? 0) - (was.wins ?? 0);
    if (by <= 0) at = i;
  });
  return at;
}

/** Who of those at home are seen about the village, at most `most`: one of each kind first and the starlit one of it, the great ones before the small, and always the same ones. As places in `home`. */
export function outside(home: readonly Member[], most: number): number[] {
  const seen = new Set<string>(), first: number[] = [], more: number[] = [];
  const lit = home.map((_, i) => i).sort((a, b) => Number(!!home[b].starlit) - Number(!!home[a].starlit) || a - b);
  for (const i of lit) { (seen.has(home[i].type) ? more : first).push(i); seen.add(home[i].type); }
  first.sort((a, b) => health(home[b].type) - health(home[a].type) || a - b);
  return [...first, ...more].slice(0, most);
}
