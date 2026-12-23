// verbGifts.ts: the binding of monsters, and each place for one more, comes with a level, as the elements do (powers/book.ts).
import { useGameStore } from '../store/useGameStore.jsx';
import { EVENTS, on } from '../game/eventBus.ts';
import { placesAt } from '../game/soulbind.ts';

export function giveVerbs() {
  return on(EVENTS.levelUp, (level) => { const n = placesAt(level); if (n > useGameStore.getState().binds) useGameStore.setState({ binds: n }); });
}
