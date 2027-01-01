// dodgeWord.ts: the dodge, told in time. A new player went through her whole first night and its boss by hitting only, and read which key rolls clear on the
// controls page afterwards (playtest, 31 Dec 2026). Whoever has been struck a few times and never once rolled hears it then, in the fight, until they do.
import { EVENTS, on } from '../game/eventBus.ts';
import { whoStruck } from '../game/whoStruck.ts';
import { worldNow } from '../game/worldClock.ts';
import { useGameStore } from '../store/useGameStore.tsx';

/** Beside the save, as the controls page's own mark is (game/controlsSeen.ts): it is the person who knows it, in every world. */
const KEY = 'crafty_dodged';
/** Blows taken before it is said, how long before it is said again, and how often at most in one sitting. */
export const DODGE_WORD = { blows: 3, restMs: 45_000, times: 3 } as const;

const known = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };

export function watchDodge(): () => void {
  if (known()) return () => {};
  let blows = 0, said = 0, last = -Infinity;
  const offs = [
    on(EVENTS.verbUsed, (verb) => {
      if (verb !== 'dodge' && verb !== 'perfectDodge') return;
      try { localStorage.setItem(KEY, '1'); } catch { /* storage blocked: it is told again next time */ }
      stop();
    }),
    on(EVENTS.playerHurt, (from) => {
      const now = worldNow(), s = useGameStore.getState();
      if (s.beastFormActive || !s.isAlive || !whoStruck(from) || ++blows < DODGE_WORD.blows || now - last < DODGE_WORD.restMs) return;
      last = now;
      s.addNotification?.('notice.dodgeNow', 'quest', { each: true });
      if (++said >= DODGE_WORD.times) stop();
    }),
  ];
  const stop = () => { for (const off of offs) off(); };
  return stop;
}
