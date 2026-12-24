// road.ts: the one road through the game and where the player is on it. Everything that says what to do next (the line under
// the compass, the compass itself, the Journal) and everything that waits its turn asks here. Pure.
//
// The great ring kept the dark away until the Shadow Dragon broke it. The player keeps the last fire: they light it, hold it
// one night, mend the five old places that feed the ring, end the dragon, and win the last piece from the sleeping giant.
import type { GameState } from '../store/gameState.ts';
import { dragonFell, pieceWaits, STORY, type Step } from './story.ts';

/** What comes before the first mission, in order: Old Pike hands over the fire, Mara a shield, and then the first night. */
export const BEATS = Object.freeze(['pike', 'shield', 'night'] as const);
export type Beat = (typeof BEATS)[number];
/** `fight` a new player's first; `home` a piece of the ring waits to be seen rising; `ring` the next place has not been heard
 *  of yet; `free` the story is told. */
export type Goal = 'fight' | Beat | 'home' | 'ring' | Step | 'free';

/** Whether the world the player is in tells the story: strangers' worlds do not (net/role.ts setNetRole says so), and their own waits at home. */
export const story = { told: true };

export type Traveller = Partial<Pick<GameState, 'questSpine' | 'missions' | 'bossTier' | 'bossDefeated' | 'gameWon' | 'hearthLit' | 'coach'>>;

const record = (s: Traveller, id: string) => (s.missions?.[id] ?? {}) as { heard?: boolean; seen?: boolean; done?: boolean };
/** Whether a step is behind them. */
export const stepDone = (s: Traveller, id: Step): boolean => (id === 'dragon' ? dragonFell(s) : record(s, id).done === true);

/** Whether the first night is behind them: until then the game brings up nothing but the road. */
export const settled = (s: Pick<Traveller, 'questSpine'>): boolean => (s.questSpine?.index ?? 0) >= BEATS.length;

/** What the player is to do now, or null while the night's chunk has not said how far they are. */
export function goalOf(s: Traveller): Goal | null {
  if (!s.questSpine) return null;
  if (s.coach || s.hearthLit === false) return 'fight';
  const beat = BEATS[s.questSpine.index];
  if (beat) return beat;
  if (!story.told) return 'free';
  const next = STORY.find((id) => !stepDone(s, id));
  const known = next && (next === 'dragon' || record(s, next).heard === true || record(s, next).seen === true);
  if (pieceWaits(s.missions) && (!known || next === 'dragon')) return 'home';
  return !next ? 'free' : known ? next : 'ring';
}

/** What a settler on the road has to say (`settler.*`): something of what the player looks for now, or nothing before they are looking. */
export function settlerLine(s: Traveller): `settler.${'ring' | Step | 'free'}` | null {
  const goal = story.told ? goalOf(s) : null;
  return !settled(s) || !goal || goal === 'fight' || goal === 'pike' || goal === 'shield' || goal === 'night' ? null : `settler.${goal === 'home' ? 'ring' : goal}`;
}
