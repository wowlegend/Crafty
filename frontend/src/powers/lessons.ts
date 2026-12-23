// lessons.ts: what a level brings is said once, as it comes, with the key or the flick that uses it.
import { EVENTS, on } from '../game/eventBus.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { BIND_LEVEL, PLACES_AT, placesAt } from '../game/soulbind.ts';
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
  let taught = useGameStore.getState().level, loaded = useGameStore.getState().worldLoadedAt;
  const offs = [
    // Another save's levels were learnt when it was played.
    useGameStore.subscribe((s) => { if (s.worldLoadedAt !== loaded || s.level < taught) { loaded = s.worldLoadedAt; taught = s.level; } }),
    on(EVENTS.levelUp, (level) => {
      const s = useGameStore.getState(), from = taught;
      // A big reward is worth two levels at once, and is told as one.
      const came = (at: number) => at > from && at <= level;
      taught = level;
      for (const el of CAST) if (SAID[el] && came(ELEMENT_AT[el])) s.addNotification?.(SAID[el], 'success', { vars: { key: String(CAST.indexOf(el) + 1) } });
      if (came(BIND_LEVEL)) s.addNotification?.('notice.bind', 'success', { vars: { key: 'X' } });
      else if (PLACES_AT.some(came)) s.addNotification?.('notice.bind.more', 'success', { vars: { n: String(placesAt(level)) } });
      if (s.runeBook.owed.length) s.addNotification?.('notice.rune', 'reward', { vars: { key: 'K' } });
    }),
  ];
  return () => { for (const off of offs) off(); };
}
