// lessons.ts: what a level brings is said once, as it comes, with the key or the flick that uses it.
import { EVENTS, on } from '../game/eventBus.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { VERB_LEVELS } from '../arms/verbGifts.ts';
import { ELEMENT_AT } from './book.ts';
import { CAST, type Cast } from './elements.ts';
import type { Heart } from './runes.ts';

/** The fire is in hand from the first minute, and the Hearth teaches it. */
const SAID: Partial<Record<Cast, string>> = { frost: 'notice.element.frost', storm: 'notice.element.storm', void: 'notice.element.void' };

/** What a changed body can do that the player's own could not: once a visit. */
const taught = new Set<Heart>();
export function teach(h: Heart) {
  if (h !== 'dragon' || taught.has(h)) return;
  taught.add(h);
  useGameStore.getState().addNotification?.('notice.heart.dragon', 'success', { vars: { key: 'Space' } });
}

export function giveLessons() {
  return on(EVENTS.levelUp, (level) => {
    const s = useGameStore.getState();
    const el = CAST.find((e) => ELEMENT_AT[e] === level && SAID[e]);
    if (el) s.addNotification?.(SAID[el]!, 'success', { vars: { key: String(CAST.indexOf(el) + 1) } });
    if (level === VERB_LEVELS[0][0]) s.addNotification?.('notice.bind', 'success', { vars: { key: 'X' } });
    if (s.runeBook.owed.length) s.addNotification?.('notice.rune', 'reward', { vars: { key: 'K' } });
  });
}
