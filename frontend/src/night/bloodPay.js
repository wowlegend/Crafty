// bloodPay.js — what the blood moon pays, and only for what the player beats: coins that spill out of its monsters, a whole
// weapon crate out of each of its lords, and the count of both (game/bloodTally.js) that the morning reads back. Hiding
// until dawn pays nothing.
//
// The kill event fires on every friend's browser that shows the monster, so each browser pays its own player and no one
// is handed another's share: a kill that is theirs by the XP's rule (their own, or a friend's beside them: net/mobSync.js
// `whose`), or any monster they struck themselves (`fought`, systems/CombatSystem.jsx). The second is what keeps a lord's
// crate when a pet or a far friend lands the last blow.
import { EVENTS } from '../game/eventBus.js';
import { isBloodRank } from '../game/eliteRank.js';
import { killCoins } from '../game/killCoins.js';
import { tallied } from '../game/bloodTally.js';

/**
 * @param {object} deps
 * @param {() => object} deps.getState the store's
 * @param {(patch: object) => void} deps.setState
 * @param {(coins: number, at: number[]) => void} deps.spill coins on the ground (systems/_npcShared.js spillCoins)
 * @param {(at: number[], away: ?object) => void} deps.dropCrate
 * @param {(coins: number, at: number[]) => void} [deps.showCoins] the number over the monster
 * @param {(voice: string, at: number[]) => void} [deps.play]
 */
export function makeBloodPay({ getState, setState, spill, dropCrate, showCoins, play }) {
  const met = new Set();
  const say = (key, type, opts) => getState().addNotification?.(key, type, opts);
  return {
    /** A mob came into this browser's world: a lord is announced, once, where it stands. */
    arrived(mob) {
      if (mob?.elite !== 'bloodlord' || met.has(mob.id)) return;
      met.add(mob.id);
      say('notice.blood.lord', 'danger');
      const p = mob.position;
      play?.('lordRoar', [p.x, p.y + 1.5, p.z]);
    },
    /** A mob died (the kill event's arguments). Returns whether this player was paid. */
    felled(type, at, source, mob) {
      if (!isBloodRank(mob?.elite) || !(source === 'player' || mob.fought)) return false;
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
export function startBloodPay({ on, added, ...deps }) {
  const pay = makeBloodPay(deps);
  const offs = [on(EVENTS.mobKill, pay.felled), added(pay.arrived)];
  return () => { for (const off of offs) off(); };
}
