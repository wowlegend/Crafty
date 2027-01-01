// verbGifts.ts: the binding of monsters comes with the first morning, or with the first step into a friend's world, and each place for one
// more with a level, as the elements do (powers/book.ts). A girl of eleven, new, came to her mother's world and was told three times to bind a starlit
// creature, which she could not before level 4 ("I WOULD STOP HERE", playtest, 1 Jan 2027).
import { useGameStore } from '../store/useGameStore.jsx';
import type { GameState } from '../store/gameState.ts';
import { EVENTS, on } from '../game/eventBus.ts';
import { settled } from '../game/road.ts';
import { FIRST_PLACES, placesAt } from '../game/soulbind.ts';
import { leadsWorld } from '../net/company.ts';

export function giveVerbs() {
  const due = (s: GameState) => !s.binds && s.gameStarted && (settled(s) || !leadsWorld());
  // A moment later: a world just loaded has first to be seen as another one by whoever tells what is new (powers/lessons.ts).
  const first = (s: GameState) => { if (due(s)) queueMicrotask(() => { if (due(useGameStore.getState())) useGameStore.setState({ binds: FIRST_PLACES }); }); };
  first(useGameStore.getState());
  const offs = [
    useGameStore.subscribe(first),
    on(EVENTS.levelUp, (level) => { const n = placesAt(level); if (n > useGameStore.getState().binds) useGameStore.setState({ binds: n }); }),
  ];
  return () => { for (const off of offs) off(); };
}
