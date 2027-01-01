// heroes.ts: the heroes a player can be, and which one this player is. It is theirs and not a world's, so it lives in the browser beside their
// name and colour, and friends are told of it (net/play.ts look).
import { create } from 'zustand';

interface OneHero { id: string; /** The one piece dyed in the player's own colour. */ cloth: string; /** How tall they stand beside the others, whose bodies are all of one height. */ tall: number; /** What is so of a child: CHILD. */ child: boolean }
/** In the order friends' browsers know them by: add at the end. */
export const HEROES = [
  { id: 'warden', cloth: '#C8413F', tall: 1, child: false }, { id: 'wayfinder', cloth: '#2C8FA8', tall: 1, child: false },
  { id: 'spellblade', cloth: '#7D5BC0', tall: 1, child: false }, { id: 'tansy', cloth: '#E0A32E', tall: 0.7, child: true },
] as const satisfies readonly OneHero[];
export type HeroId = (typeof HEROES)[number]['id'];
const KEY = 'crafty.hero';

/** Which of them `of` names, from a friend's browser or an old visit: the first where it names none. */
export const heroIndex = (of: unknown): number => (typeof of === 'number' && Object.hasOwn(HEROES, of) ? of : 0);

function kept(): number {
  try { return heroIndex(Number(localStorage.getItem(KEY) ?? 0)); } catch { return 0; }
}
export const useOwnHero = create<{ hero: number }>(() => ({ hero: kept() }));
export const ownHero = () => HEROES[useOwnHero.getState().hero];
/**
 * A child is seven: nothing in this world can hurt her, and what hunts looks past her, to the fire, which can still go out. Her own blows are
 * light (`deals`); her creatures strike harder beside her (`leads`), and what they fell is hers. The dark goes slowly in the light she carries.
 * What is cut for a grown body doesn't fit hers: she wears a hat or a helm, and carries a shield.
 */
export const CHILD = { deals: 0.55, leads: 1.8, lightM: 5.5, slows: 0.5, /** Her head beside a grown one's, about its joint, on a body of one height: how much larger a hat or a helm is made for her. */ head: 1.53 };
export const childAt = (hero: number | undefined): boolean => !!HEROES[hero ?? 0]?.child;
export const ownChild = () => ownHero().child;
/** Whether they have said which one they are. */
export const choseHero = () => { try { return localStorage.getItem(KEY) !== null; } catch { return true; } };
/** What a link that carried worlds brought (worldArrival.ts) may have come after this file was read. */
export const readHeroAgain = () => useOwnHero.setState({ hero: kept() });
export function chooseHero(hero: number) {
  useOwnHero.setState({ hero: heroIndex(hero) });
  try { localStorage.setItem(KEY, String(hero)); } catch { /* this visit only */ }
}
