// heroes.ts: the heroes a player can be, and which one this player is. It is theirs and not a world's, so it lives in the browser beside their
// name and colour, and friends are told of it (net/play.ts look).
import { create } from 'zustand';

/** In the order friends' browsers know them by: add at the end. `cloth`: the one piece dyed in the player's own colour. */
export const HEROES = [{ id: 'warden', cloth: '#C8413F' }, { id: 'wayfinder', cloth: '#2C8FA8' }, { id: 'spellblade', cloth: '#7D5BC0' }] as const;
export type HeroId = (typeof HEROES)[number]['id'];
const KEY = 'crafty.hero';

/** Which of them `of` names, from a friend's browser or an old visit: the first where it names none. */
export const heroIndex = (of: unknown): number => (typeof of === 'number' && Object.hasOwn(HEROES, of) ? of : 0);

function kept(): number {
  try { return heroIndex(Number(localStorage.getItem(KEY) ?? 0)); } catch { return 0; }
}
export const useOwnHero = create<{ hero: number }>(() => ({ hero: kept() }));
/** What a link that carried worlds brought (worldArrival.ts) may have come after this file was read. */
export const readHeroAgain = () => useOwnHero.setState({ hero: kept() });
export function chooseHero(hero: number) {
  useOwnHero.setState({ hero: heroIndex(hero) });
  try { localStorage.setItem(KEY, String(hero)); } catch { /* this visit only */ }
}
