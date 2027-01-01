// eventBus.ts: a system that knows of a moment emits it, and whoever cares hears it: the quests, the ember, the sounds. Neither knows the other. The
// names are a closed set, each with what it carries, and a wrong one throws where it is written. A subscriber that comes or goes while an event
// is out counts from the next one, and one that throws does not silence the rest.
import type { DamageSource } from '../GameMethods.ts';
import type { Mob } from '../ecs/entity.ts';
import type { ChestKind } from '../render/chestShape.ts';
import type { Point, Triple } from '../types/place.ts';
import type { Verb } from './feats.ts';
import type { CrateHeld } from './crates.ts';
import type { WonderNews } from './wonders.ts';
import { reportIsolatedFailure } from './isolatedEffects.js';

export interface FriendNews { kind: 'joined' | 'grown' | 'fused'; type: string; from?: string; home?: boolean; first?: boolean; starlit?: boolean }

export interface Events {
  /** A mob died: `mob` is the dying one itself, or null from an emitter that has none. */
  mobKill: [type: string, at: Triple, source: DamageSource, mob?: Mob | null];
  /** A mob was bound into somebody's squad, here or at a friend's: it fell to nobody, and is gone from the crowd. Heard where the world is led. */
  mobBound: [id: number];
  levelUp: [level: number];
  /** An achievement unlocked or a quest completed. */
  reward: [];
  /** The win screen appeared. */
  victory: [];
  /** The clock crossed into night `night` (store setGameTime; never a load). */
  nightfall: [night: number, gameTime: number];
  /** The clock crossed into the day after night `night` (setGameTime; never a load). */
  dawn: [night: number, gameTime: number];
  /** A mob's attack windup began (systems/AIWorkerSystem.jsx). */
  windupStart: [type: string, at: Triple, mob: Mob];
  /** The siege director placed a wave of the mobs `ids`. */
  siegeWave: [night: number, wave: number, ids: number[]];
  /** The captain fell and the siege broke. */
  siegeBroken: [night: number, captainId: number];
  /** A cave's guard fell with this player there (missions/caves/caves.ts). */
  caveWon: [];
  /** The Hearth lends its fire on night `night`, to every player who has not enough of their own (night/hearthLend.ts). */
  hearthLends: [night: number];
  /** A creature came to the player's side (`joined`; `home`: it went to the village, for want of a place), grew into another (`grown`), or was made of two
   *  (`fused`). `first`: they never had one of its kind. */
  friendNews: [news: FriendNews];
  /** A creature at the player's side, or two of them, begins to become `into`, a body `wide` metres at its widest, `at` this place, looking along `yaw` (game/growing.ts). */
  friendTurns: [at: Point, yaw: number, into: string, wide: number];
  /** Somebody stroked the village's cat (pets/villageAnimals.ts). */
  catStroked: [];
  /** The `n`th fire has met the ice that holds the ship in the great wave (missions/secrets/icebound.ts). */
  iceMelts: [n: number];
  /** The player `by` reaches for the creature `id`, to bind it (game/spare.ts). */
  asksFor: [id: number, by: number];
  /** The village's hens have had enough of player `by`. */
  hensTurn: [by: number];
  /** Player `who`, who had fallen, was helped up where they lay by `by` (net/lift.ts). */
  lifted: [who: number, by: number];
  /** Player `who` was thrown by `by`, who had them on their shoulders, at `way` cm/s (net/carry.ts). */
  hurled: [who: number, way: Triple, by: number];
  /** A shrine's light was carried home, and the fire took it (night/bringLight.ts). */
  lightHome: [];
  /** The cold Hearth took fire (night/kindle.js). */
  kindle: [];
  /** Player `by` struck a tree or a rock at the cell (world/blows.ts); told of friends' blows too. */
  struck: [what: number, cell: Triple, by: number];
  /** A treasure chest lies at (x, z) by player `by` (drops/useTreasureChests.ts): friends beside them have one there too. */
  chestLies: [x: number, z: number, by: number];
  /** A chest of `kind` was opened by this player, or beaten out of what had swallowed one (drops/pour.ts). */
  chestOpen: [kind: ChestKind, at: Point];
  /** The player broke a crate open, and has seen what was in it (night/crateBreak.ts). */
  crateBroke: [held: CrateHeld];
  /** A wonder came to this player with a deed (powers/finds.ts). */
  wonderWon: [won: WonderNews];
  /** What looked like a chest at (x, z) was a Lockjaw, somebody woke it, and it is up: the mob `id`. */
  lockjawUp: [x: number, z: number, id: number];
  /** The dragon of that tier fell (dragon/encounter.ts); every player there is paid for it. */
  dragonSlain: [tier: number];
  /** This player had their share in a boss's fall, and is paid for it: on their own page alone. */
  tookPart: [boss: 'dragon' | 'lord'];
  /** The player rose after a death at the light at (x, z) (player/place.ts's respawn, game/spawnPlacement.js respawnAnchor); a
   *  rise at the origin spawn sends none. */
  risen: [kind: string, x: number, z: number];
  /** The player's verb went out: one of game/feats.js VERBS, or what they travel with. */
  verbUsed: [verb: Verb | 'glide' | 'hook' | 'fish'];
  /** Everfrost let its frost go (arms/strike.js). */
  frostNova: [x: number, z: number, radius: number, giant: boolean];
  /** A blow of `amount` reached the player; `from` names who struck (`mob:<id>`, game/mobDamage.js). */
  playerHurt: [from: string, amount: number];
}
export type EventName = keyof Events;

export const EVENTS: Readonly<{ [K in EventName]: K }> = Object.freeze({
  mobKill: 'mobKill', mobBound: 'mobBound', levelUp: 'levelUp', reward: 'reward', victory: 'victory', nightfall: 'nightfall', dawn: 'dawn',
  windupStart: 'windupStart', siegeWave: 'siegeWave', siegeBroken: 'siegeBroken', caveWon: 'caveWon', hearthLends: 'hearthLends', struck: 'struck', chestLies: 'chestLies', chestOpen: 'chestOpen', wonderWon: 'wonderWon', crateBroke: 'crateBroke', lockjawUp: 'lockjawUp', kindle: 'kindle', dragonSlain: 'dragonSlain', tookPart: 'tookPart', catStroked: 'catStroked', iceMelts: 'iceMelts', asksFor: 'asksFor', hensTurn: 'hensTurn', lifted: 'lifted', hurled: 'hurled', lightHome: 'lightHome',
  risen: 'risen', verbUsed: 'verbUsed', friendNews: 'friendNews', friendTurns: 'friendTurns', frostNova: 'frostNova', playerHurt: 'playerHurt',
});

type Subscriber = (...payload: any[]) => void;
const EMPTY: readonly Subscriber[] = Object.freeze([]);
const subscribers = new Map<string, readonly Subscriber[]>(Object.values(EVENTS).map((name) => [name, EMPTY]));

function listFor(name: string) {
  const list = subscribers.get(name);
  if (!list) throw new Error(`eventBus: "${name}" is not an event (EVENTS names them all)`);
  return list;
}

/** Subscribe `cb` to `name`; returns the unsubscribe. */
export function on<K extends EventName>(name: K, cb: (...payload: Events[K]) => void): () => void {
  subscribers.set(name, [...listFor(name), cb]);
  return () => {
    const list = listFor(name);
    if (list.includes(cb)) subscribers.set(name, list.filter((s) => s !== cb));
  };
}

/** Whether anybody listens for `name` yet: a moment that is to be seen waits for who shows it. */
export const heard = (name: EventName) => listFor(name).length > 0;

/** Deliver `name` to every subscriber, in subscription order. */
export function emit<K extends EventName>(name: K, ...payload: Events[K]): void;
export function emit(name: string, a?: unknown, b?: unknown, c?: unknown, d?: unknown): void {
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

/** Drop every subscriber of every event. @internal */
export function _resetBus() {
  for (const name of subscribers.keys()) subscribers.set(name, EMPTY);
}
