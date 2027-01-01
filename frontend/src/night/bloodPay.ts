// bloodPay.ts: what the blood moon pays, and only for what the player beats: coins out of its monsters, a weapon crate out of each lord,
// and the count of both (tally.ts) that the morning reads back.
// The kill event fires on every friend's browser, so each pays its own player: for a kill that is theirs by the XP's rule (net/mobSync.ts
// `whose`), or any monster they struck themselves (`fought`), which keeps a lord's crate when a pet or a far friend lands the last blow.
import type { VoiceName } from '../audio/voiceNames.ts';
import type { CrateMade, EntityId, Mob } from '../ecs/entity.ts';
import type { AddNotification, GameState } from '../store/gameState.ts';
import type { Flat, Triple } from '../types/place.ts';
import { EVENTS, type Events, type on } from '../game/eventBus.ts';
import { isBloodRank } from '../game/eliteRank.js';
import { killCoins } from '../game/killCoins.js';
import { leavesAt, nightPays } from '../game/dark.ts';
import type { Rarity } from '../game/weapons.ts';
import { tallied } from './tally.ts';

interface Deps {
  getState: () => GameState;
  setState: (patch: Partial<GameState>) => void;
  /** Coins on the ground (night/spoils.ts). */
  spill: (coins: number, at: Triple) => void;
  dropCrate: (at: Triple, away?: Flat | null, wait?: number, made?: CrateMade, holds?: { least?: Rarity; plus?: number }) => void;
  /** A lord is here, so a crate may fall soon. */
  crateComing?: () => void;
  play?: (voice: VoiceName, at: Triple) => void;
}

function makeBloodPay({ getState, setState, spill, dropCrate, crateComing, play }: Deps) {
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
      const coins = Math.round(killCoins(type, mob.elite) * nightPays(getState(), mob));
      setState({ bloodTally: tallied(getState(), coins, lord ? 1 : 0) });
      spill(coins, at);
      if (lord) {
        dropCrate(at, mob.hitDirection, 0, 'lord', leavesAt(getState().dark?.step ?? 0));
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
