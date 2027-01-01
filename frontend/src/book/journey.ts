// journey.ts: the player's own journey, as the storybook tells it (tale.ts), out of what the world's save knows.
import { nightsSurvived } from '../game/bloodMoon.ts';
import { givenName } from '../game/newWorld.ts';
import { readCard } from '../net/card.ts';
import { nameText } from '../net/names.ts';
import type { GameState } from '../store/gameState.ts';
import type { Companion, Journey } from './tale.ts';

const whole = (v: unknown) => (typeof v === 'number' && v > 0 ? Math.floor(v) : 0);
export function journeyOf(s: GameState): Journey {
  const pup: Companion[] = s.pup ? [{ type: 'stormpup', ...(s.pup.name && { givenName: s.pup.name }) }] : [];
  return {
    hero: nameText(readCard().name, s.locale), world: givenName(), nights: whole(nightsSurvived(s)), felled: whole(s.questState?.stats?.kills),
    kindled: s.hearthLit === true, won: s.gameWon === true,
    missions: Object.entries(s.missions ?? {}).filter(([, m]) => (m as { done?: boolean } | undefined)?.done).map(([id]) => id), marks: s.lords?.marks ?? [],
    company: [...pup, ...[...s.squad, ...s.home].map((a) => ({ type: a.type, givenName: a.name, starlit: a.starlit }))],
  };
}
