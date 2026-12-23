// bloodPay.ts — what the blood moon pays, and only for what the player beats: coins that spill out of its monsters, a whole
// weapon crate out of each of its lords, and the count of both (game/bloodTally.ts) that the morning reads back. Hiding
// until dawn pays nothing.
//
// The kill event fires on every friend's browser that shows the monster, so each browser pays its own player and no one
// is handed another's share: a kill that is theirs by the XP's rule (their own, or a friend's beside them: net/mobSync.ts
// `whose`), or any monster they struck themselves (`fought`, systems/CombatSystem.jsx). The second is what keeps a lord's
// crate when a pet or a far friend lands the last blow.
import type { VoiceName } from '../audio/voiceNames.ts';
import type { EntityId, Mob } from '../ecs/entity.ts';
import type { AddNotification, GameState } from '../store/gameState.ts';
import type { Flat, Triple } from '../types/place.ts';
import { EVENTS, type Events, type on } from '../game/eventBus.ts';
import { isBloodRank } from '../game/eliteRank.js';
import { killCoins } from '../game/killCoins.js';
import { tallied } from '../game/bloodTally.ts';

interface Deps {
  getState: () => GameState;
  setState: (patch: Partial<GameState>) => void;
  /** Coins on the ground (night/spoils.ts). */
  spill: (coins: number, at: Triple) => void;
  dropCrate: (at: Triple, away?: Flat | null) => void;
  /** A lord is here, so a crate may fall soon. */
  crateComing?: () => void;
  /** The number over the monster. */
  showCoins?: (coins: number, at: Triple) => void;
  play?: (voice: VoiceName, at: Triple) => void;
}

function makeBloodPay({ getState, setState, spill, dropCrate, crateComing, showCoins, play }: Deps) {
  const met = new Set<EntityId>();
  const say: AddNotification = (key, type, opts) => getState().addNotification?.(key, type, opts);
  return {
    /** A mob came into this browser's world: a lord is announced, once, where it stands. */
    arrived(mob: Mob) {
      if (mob.elite !== 'bloodlord' || met.has(mob.id)) return;
      met.add(mob.id);
      say('notice.blood.lord', 'danger');
      const p = mob.position;
      play?.('lordRoar', [p.x, p.y + 1.5, p.z]);
      crateComing?.();
    },
    /** A mob died (the kill event's arguments). Returns whether this player was paid. */
    felled(...[type, at, source, mob]: Events['mobKill']) {
      if (!mob || !isBloodRank(mob.elite) || !(source === 'player' || mob.fought)) return false;
      const lord = mob.elite === 'bloodlord';
      const coins = killCoins(type, mob.elite);
      setState({ bloodTally: tallied(getState(), coins, lord ? 1 : 0) });
      spill(coins, at);
      showCoins?.(coins, at);
      if (lord) {
        dropCrate(at, mob.hitDirection);
        say('notice.blood.lordFell', 'reward', { each: true });
      }
      return true;
    },
  };
}

/** Pay the game's own blood moons. `added` hears each mob that enters the world. Returns the stop. */
export function startBloodPay({ on: hear, added, ...deps }: Deps & { on: typeof on; added: (cb: (mob: Mob) => void) => () => void }) {
  const pay = makeBloodPay(deps);
  const offs = [hear(EVENTS.mobKill, pay.felled), added(pay.arrived)];
  return () => { for (const off of offs) off(); };
}
