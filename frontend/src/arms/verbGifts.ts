// verbGifts.ts: the binding of monsters comes with a level, as the elements do (powers/book.ts).
import { useGameStore } from '../store/useGameStore.jsx';
import { EVENTS, on } from '../game/eventBus.ts';

export const BIND_LEVEL = 4;

export function giveVerbs() {
  return on(EVENTS.levelUp, (level) => { if (level >= BIND_LEVEL && !useGameStore.getState().binds) useGameStore.setState({ binds: true }); });
}
