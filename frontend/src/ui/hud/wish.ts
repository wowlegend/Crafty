// wish.ts: with the story told, the one thing in this world most worth going for now, as the compass has it (ui/following.ts): a village story, whoever comes
// tonight, a shrine still dark. Never a count of blows to land.
import { useEffect, useState } from 'react';
import { GameMethods } from '../../GameMethods.ts';
import { HALF_CYCLE_UNITS } from '../../game/dayNight.ts';
import { goalOf, story } from '../../game/road.ts';
import type { Line, Say, Vars } from '../../i18n/i18n.ts';
import type { GameState } from '../../store/gameState.ts';
import { useGameStore } from '../../store/useGameStore.jsx';
import { darkShrine, type ShrineCache } from '../following.ts';

export interface Wish { id: 'tell' | 'tale' | 'untold' | 'lord' | 'road' | 'shrine'; line: Line; vars?: Vars }

export function wishOf(s: GameState, t: Say, cache: ShrineCache): Wish | null {
  if (!s.spineViews || !story.told || goalOf(s) !== 'free' || (s.missions?.giant as { owed?: unknown } | undefined)?.owed === true) return null; // its words come with the night's chunk
  const { mission } = GameMethods, tale = mission?.tale(), untold = tale ? null : mission?.untold();
  if (tale) return { id: tale.to ? 'tell' : 'tale', line: tale.to ? 'wish.tell' : 'wish.tale', vars: { who: t(`spine.who.${tale.of}`) } };
  // From noon on the day is for getting ready.
  const lord = !s.isDay || (s.gameTime % HALF_CYCLE_UNITS) > HALF_CYCLE_UNITS / 2 ? s.lordViews?.called(t) : null;
  if (lord) return { id: 'lord', line: 'wish.lord', vars: { who: lord } };
  if (untold) return { id: 'untold', line: 'wish.untold', vars: { who: t(`spine.who.${untold}`) } };
  if (mission?.lantern?.()?.fresh) return { id: 'road', line: 'wish.road' };
  return s.playerPosition && darkShrine(s, s.playerPosition, cache) ? { id: 'shrine', line: 'wish.shrine' } : null;
}

/** That, asked once a second. */
export function useWish(t: Say): Wish | null {
  const [wish, setWish] = useState<Wish | null>(null);
  useEffect(() => {
    const cache: ShrineCache = {};
    let last = '';
    const ask = () => { const now = wishOf(useGameStore.getState(), t, cache), key = JSON.stringify(now); if (key !== last) { last = key; setWish(now); } };
    ask();
    const id = setInterval(ask, 1000);
    return () => clearInterval(id);
  }, [t]);
  return wish;
}
