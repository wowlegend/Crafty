// hurts.ts: how hard its blows land on the player at this page: harder on one who has grown past the first who could wake it, as every great one is
// (night/might.ts), and gentler to one it has beaten again and again (game/greatOnes.ts eased).
import { eased } from '../game/greatOnes.ts';
import { mightOf } from '../night/might.ts';
import { useGameStore } from '../store/useGameStore.tsx';

/** What a level six hero in iron stands up to, times a beginner. */
const FIRST_MET = 1.9;
const ALONE = [{ self: true }] as const;
export function hurts(base: number): number {
  const s = useGameStore.getState();
  return Math.max(1, Math.round(base * HARDER * Math.max(1, mightOf(s, ALONE).hold / FIRST_MET) ** 0.8 * eased(s.fellTo.dragon)));
}
/** Every number of its moves, times this. */
const HARDER = 1.2;
