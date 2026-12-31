// road.ts: the one road through the game and where the player is on it. Everything that says what to do next (the line under
// the compass, the compass itself, the Journal) and everything that waits its turn asks here. Pure.
//
// The great ring held back the dark until the Shadow Dragon broke it. The player keeps the last fire: they light it, hold it
// one night, mend the five old places that feed the ring, end the dragon, and win the last piece from the sleeping giant. That ends
// the dragon's dark. What is left of it still comes at night, on purpose: there is play after the story, and no line may promise peace.
import { darkBefore } from './fireOut.ts';
import type { GameState } from '../store/gameState.ts';
import type { Land } from '../world/law.ts';
import { mended, pieceWaits, stepDone, STORY, type Step } from './story.ts';

/** What comes before the first mission, in order: Old Pike hands over the fire, Mara a shield, and then the first night. */
export const BEATS = Object.freeze(['pike', 'shield', 'night'] as const);
export type Beat = (typeof BEATS)[number];
/** `fight` a new player's first; `home` a piece of the ring waits to be seen rising; `ring` the next place has not been heard
 *  of yet; `free` the story is told. */
export type Goal = 'fight' | Beat | 'home' | 'ring' | Step | 'free';

/** Whether the world the player is in tells the story: strangers' worlds do not (net/role.ts setNetRole says so), nor does one where the night is held
 *  (vigil/run.ts), nor a land under a law that they flew to from home (night/landVisit.ts; `away` names the law), and their own waits at home. */
export const story = { strangers: false, vigil: false, away: null as Land | null, /** They come out of the sky under a lantern, to such a land or from it. */ flown: false, get told() { return !this.strangers && !this.vigil && !this.away; } };

export type Traveller = Partial<Pick<GameState, 'questSpine' | 'missions' | 'bossTier' | 'bossDefeated' | 'hearthLit' | 'coach' | 'missionHere'>>;

const record = (s: Traveller, id: string) => (s.missions?.[id] ?? {}) as { heard?: boolean; seen?: boolean; done?: boolean };

/** Whether the missions have the story: Pike, Mara and the night are told. No place is spoken of before. */
export const begun = (s: Pick<Traveller, 'questSpine'>): boolean => (s.questSpine?.index ?? 0) >= BEATS.length;
/** Whether a night is behind them, though they may owe Pike or Mara a visit: until then the game brings up nothing but the road. */
export const settled = (s: Pick<Traveller, 'questSpine'>): boolean => begun(s) || s.questSpine?.held === true;
/** Whether the dragon's lair may be shown, on the compass and the map alike: once a piece of the ring is mended. */
export const lairTold = (s: Traveller): boolean => settled(s) && (mended(s.missions) > 0 || !!s.bossDefeated);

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

/** The place whose own next step comes before the road's while the player is on its ground, or null: the one they are looking for,
 *  or one they have been inside and not finished. Of any other they have been told nothing yet, and the game says nothing.
 *  The Ember Rift is no step of the story (ui/hud/Way.tsx). */
export function ground(s: Traveller): Step | null {
  const here = STORY.find((id) => id === s.missionHere);
  return here && !stepDone(s, here) && (record(s, here).seen === true || goalOf(s) === here) ? here : null;
}

/** What a settler on the road has to say (`settler.*`): something of what the player looks for now, or nothing before they are looking. */
export function settlerLine(s: Traveller & Parameters<typeof darkBefore>[0]): `settler.${'ring' | Step | 'free' | 'out'}` | null {
  if (darkBefore(s)) return 'settler.out';
  const goal = story.told ? goalOf(s) : null;
  return !goal || goal === 'fight' || goal === 'pike' || goal === 'shield' || goal === 'night' ? null : `settler.${goal === 'home' ? 'ring' : goal}`;
}
