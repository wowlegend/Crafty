// lessons.ts: what a level brings is said once, as it comes, with the key or the flick that uses it.
import { EVENTS, on } from '../game/eventBus.ts';
import type { GameState } from '../store/gameState.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { settled } from '../game/road.ts';
import { BIND_LEVEL, PLACES_AT, placesAt } from '../game/soulbind.ts';
import { ELEMENT_AT } from './book.ts';
import { bonds } from './on.ts';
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
  let { level: taught, worldLoadedAt: loaded } = useGameStore.getState(), again = true;
  /** What the levels past `from` brought, up to `level`. */
  const tell = (from: number, level: number) => {
    const s = useGameStore.getState();
    // A big reward is worth two levels at once, and is told as one.
    const came = (at: number) => at > from && at <= level;
    for (const el of CAST) if (SAID[el] && came(ELEMENT_AT[el])) s.addNotification?.(SAID[el], 'success', { vars: { key: String(CAST.indexOf(el) + 1) } });
    if (came(BIND_LEVEL)) s.addNotification?.('notice.bind', 'success', { vars: { key: 'X' } });
    else if (PLACES_AT.some(came)) s.addNotification?.('notice.bind.more', 'success', { vars: { n: String(placesAt(level)) } });
    // The stones say it themselves (stones/stones.ts).
    if (s.runeBook.owed.length && !bonds.on) s.addNotification?.('notice.rune', 'reward', { vars: { key: 'K' } });
  };
  const look = (s: GameState) => {
    // Another save's levels were learnt when it was played.
    if (s.worldLoadedAt !== loaded || s.level < taught) { again ||= s.worldLoadedAt !== loaded; loaded = s.worldLoadedAt; taught = s.level; }
    // Not so what came before the first dawn: it waits for that in the page alone (ui/notifications.ts), and a page closed in the night
    // took it along. Once a save, when the night's chunk has said how far they are.
    if (again && s.spineTalk && s.addNotification) { again = false; if (!settled(s)) tell(ELEMENT_AT.frost, s.level); }
  };
  look(useGameStore.getState());
  const offs = [
    useGameStore.subscribe(look),
    on(EVENTS.levelUp, (level) => { const from = taught; taught = level; tell(from, level); }),
  ];
  return () => { for (const off of offs) off(); };
}
