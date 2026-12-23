/**
 * The game's event bus: the system that knows a moment emits it, and whatever reacts (quests, the ember accrual, the
 * sound layer) subscribes. Emitters never call a reactor directly, so a reactor that is not mounted costs nothing and
 * a second one needs no change at the emitter.
 *
 * The names are a closed set: subscribing to or emitting a name outside EVENTS throws, so a mistyped name fails where
 * it is written instead of becoming a moment nobody hears. Payloads are positional (up to four arguments, documented
 * per event below). Each name's subscribers live in an array replaced on every subscribe and unsubscribe, so an emit
 * walks a snapshot without copying it: a subscriber added or removed during a dispatch takes effect from the next one,
 * and an emit allocates nothing. One throwing subscriber never stops the rest, and is reported (isolatedEffects.js).
 */
import { reportIsolatedFailure } from './isolatedEffects.js';

export const EVENTS = Object.freeze({
  /** (mobType: string, position: [x, y, z], source: 'player' | 'ally' | 'hazard', entity) — a mob died; `entity` is the
   *  dying mob itself, so a reactor can tell one mob from another by its id. */
  mobKill: 'mobKill',
  /** (level: number) — the player's level rose. */
  levelUp: 'levelUp',
  /** () — an achievement unlocked or a quest completed. */
  reward: 'reward',
  /** () — the first dragon fell, or the ending came up. */
  victory: 'victory',
  /** (night: number, gameTime: number) — the clock crossed into night `night` (store setGameTime; never a load). */
  nightfall: 'nightfall',
  /** (night: number, gameTime: number) — the clock crossed into the day after night `night` (setGameTime; never a load). */
  dawn: 'dawn',
  /** (mobType: string, position: [x, y, z], entity) — a mob's attack windup began (systems/AIWorkerSystem.jsx). */
  windupStart: 'windupStart',
  /** (night: number, wave: number, ids: number[]) — the siege director placed a wave (W3-A N5). */
  siegeWave: 'siegeWave',
  /** (night: number, captainId: number) — the captain fell and the siege broke (W3-A N6a). */
  siegeBroken: 'siegeBroken',
  /** () — the cold Hearth took fire (W3-A D2, night/kindle.js). */
  kindle: 'kindle',
  /** (tier: number) — the dragon of that tier fell (world/bossSystem.js); every player there is paid for it. */
  dragonSlain: 'dragonSlain',
  /** (kind: 'lantern' | 'shrine', x: number, z: number) — the player rose after a death at the light at (x, z)
   *  (Components.jsx's respawn, game/spawnPlacement.js respawnAnchor); a rise at the origin spawn sends none. */
  risen: 'risen',
  /** () — a Forge purchase went through (store buyForgeOffer). */
  forgeBought: 'forgeBought',
  /** (verb: string) — the player's verb went out (Components.jsx): one of game/feats.js VERBS. */
  verbUsed: 'verbUsed',
  /** (x: number, z: number, radius: number, giant: boolean) — Everfrost let its frost go (arms/strike.js). */
  frostNova: 'frostNova',
  /** (weapon: string, rarity: string) — a weapon crate was opened (store openCrate). */
  crateOpened: 'crateOpened',
});

const EMPTY = Object.freeze([]);
const subscribers = new Map(Object.values(EVENTS).map((name) => [name, EMPTY]));

function listFor(name) {
  const list = subscribers.get(name);
  if (!list) throw new Error(`eventBus: "${name}" is not an event (EVENTS names them all)`);
  return list;
}

/** Subscribe `cb` to `name`; returns the unsubscribe. */
export function on(name, cb) {
  subscribers.set(name, [...listFor(name), cb]);
  return () => {
    const list = subscribers.get(name);
    if (list.includes(cb)) subscribers.set(name, list.filter((s) => s !== cb));
  };
}

/** Deliver `name` to every subscriber, in subscription order. */
export function emit(name, a, b, c, d) {
  const list = listFor(name);
  for (let i = 0; i < list.length; i++) {
    try {
      list[i](a, b, c, d);
    } catch (error) {
      // one reactor failing must not silence the others, and must not go unseen either
      reportIsolatedFailure(`the ${name} event`, error);
    }
  }
}

/** How many subscribers `name` has. @internal */
export function subscriberCount(name) {
  return listFor(name).length;
}

/** Drop every subscriber of every event. @internal */
export function _resetBus() {
  for (const name of subscribers.keys()) subscribers.set(name, EMPTY);
}
