// lessons.ts: what a level brings is said once, as it comes, with the key or the flick that uses it.
import { alliesQuery } from '../ecs/world.ts';
import { bound } from '../game/allegiance.ts';
import { EVENTS, on } from '../game/eventBus.ts';
import type { GameState } from '../store/gameState.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { settled } from '../game/road.ts';
import { ELEMENT_AT } from './book.ts';
import { leadsWorld } from '../net/company.ts';
import { bonds } from './on.ts';
import { CAST, type Cast } from './elements.ts';
import type { Heart } from './runes.ts';

/** The fire is in hand from the first minute, and the Hearth teaches it. */
const SAID: Partial<Record<Cast, string>> = { frost: 'notice.element.frost', storm: 'notice.element.storm', void: 'notice.element.void' };

/** What they are now, and what that is for: once a visit. But for a changed body a Heart awake is nothing anybody has to see: a father pressed the key before his son, who had just
 *  become a dragon with it, and thought that the game had taken his fire for nothing. */
const taught = new Set<Heart>();
export function teach(h: Heart) {
  if (taught.has(h) || h === 'giant' || h === 'beast') return;
  taught.add(h);
  const { addNotification } = useGameStore.getState();
  if (h === 'dragon') addNotification?.('notice.heart.dragon', 'success', { vars: { key: 'Space' } });
  else addNotification?.('notice.heart.awake', 'success', { vars: { heart: { key: `heart.${h}` }, what: { key: h === 'pack' && bound(alliesQuery.entities).length ? 'heart.pack.now' : `heart.${h}.what` } } });
}

export function giveLessons() {
  let { level: taught, worldLoadedAt: loaded, binds: places } = useGameStore.getState(), again = true;
  // Whoever has just come into a friend's world has enough to read: who they are, and who is here.
  const tellBind = (from: number, to: number) => { if (from || leadsWorld()) sayBind(from, to); else later = window.setTimeout(() => sayBind(from, to), 40_000); };
  let later = 0;
  const sayBind = (from: number, to: number) => useGameStore.getState().addNotification?.(from ? 'notice.bind.more' : 'notice.bind', 'success', { vars: from ? { n: String(to) } : { key: 'X' } });
  /** What the levels past `from` brought, up to `level`. */
  const tell = (from: number, level: number) => {
    const s = useGameStore.getState();
    // A big reward is worth two levels at once, and is told as one.
    const came = (at: number) => at > from && at <= level;
    for (const el of CAST) if (SAID[el] && came(ELEMENT_AT[el])) s.addNotification?.(SAID[el], 'success', { vars: { key: String(CAST.indexOf(el) + 1) } });
    // The stones say it themselves (stones/stones.ts).
    if (s.runeBook.owed.length && !bonds.on) s.addNotification?.('notice.rune', 'reward', { vars: { key: 'K' } });
  };
  const look = (s: GameState) => {
    // Another save's levels were learnt when it was played.
    if (s.worldLoadedAt !== loaded || s.level < taught) { again ||= s.worldLoadedAt !== loaded; loaded = s.worldLoadedAt; taught = s.level; places = s.binds; }
    if (s.binds > places) { const from = places; places = s.binds; tellBind(from, places); }
    // Not so what came before the first dawn: it waits for that in the page alone (ui/notifications.ts), and a page closed in the night
    // took it along. Once a save, when the night's chunk has said how far they are.
    if (again && s.spineTalk && s.addNotification) { again = false; if (!settled(s)) { tell(ELEMENT_AT.frost, s.level); if (s.binds) tellBind(0, s.binds); } }
  };
  look(useGameStore.getState());
  const offs = [
    useGameStore.subscribe(look),
    on(EVENTS.levelUp, (level) => { const from = taught; taught = level; tell(from, level); }),
  ];
  return () => { clearTimeout(later); for (const off of offs) off(); };
}
