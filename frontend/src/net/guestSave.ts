// guestSave.js — a friend plays their own character in someone else's world, and takes the character home.
//
// A save holds both: `player_data`, `progression` and the quest log (their story with it) are the player's; `world_data`,
// `chests` and `game_state` are the world's. Five keys of `progression` count the world's nights, and two of `game_state` are what is
// in the player's hands. Joining plays the friend's own save with the host's world in place of theirs (joinedSave);
// every save made while visiting puts the character back over the friend's own world (homeSave), which the visit never
// touches. Pure.
import { liveBlocks, liveChests, SAVE_VERSION } from '../game/saveSchema.js';
import { isItemName } from '../data/items.js';
import { resolveWorldSeed } from '../world/worldSeed.js';
import { liveGear, withPrizes } from '../travel/gear.ts';
import { evened } from '../game/progression.ts';
import { liveDark } from '../game/dark.ts';
import type { Chest } from '../store/gameState.ts';
import type { Point } from '../types/place.ts';
import { isInt, isObject } from './messages.ts';

const WORLD_NIGHTS = ['nightCount', 'lastRewardedNight', 'emberBuildDay', 'bloodTally', 'sevenHeld', 'skinHeld'];
const IN_HAND = ['selectedBlock', 'activeSpell'];
const HOST_STATE = ['gameTime', 'isDay', 'gameWon', 'hearthLit', 'fireOutOn', 'shrines', 'landKept', 'ringAt', 'cavesShut'];
const MAX_BLOCKS = 200000;
const WORLDS_REMEMBERED = 20;

type Obj = Record<string, any>;
export interface WorldPart {
  world_data: { blocks: [string, number][] };
  chests: [string, Chest][];
  game_state: Obj;
  nightCount: number;
}
const obj = (v: unknown): Obj => (isObject(v) ? v : {});
const pick = (from: Obj, keys: readonly string[]) => Object.fromEntries(keys.filter((k) => from[k] !== undefined).map((k) => [k, from[k]]));
const num = (v: unknown, d: number) => (Number.isFinite(v) ? v as number : d);

/** What a host sends of its world: its save (game/saveSchema.js buildSaveData) with nothing of its player in it. */
export function worldPart(save: Obj) {
  return {
    version: SAVE_VERSION,
    world_data: { blocks: save.world_data.blocks },
    chests: save.chests,
    game_state: Object.fromEntries(Object.entries(save.game_state).filter(([k]) => !IN_HAND.includes(k))),
    nightCount: save.progression.nightCount,
  };
}

export const isCount = (n: unknown): n is number => isInt(n) && Math.abs(n) < 1e6;

/** A chest as it arrived: things the game knows, and none of a friend's own words. */
export function readChest(raw: unknown): Chest | null {
  if (!isObject(raw)) return null;
  const inventory: Chest['inventory'] = {};
  for (const [item, n] of Object.entries(obj(raw.inventory)).slice(0, 200)) if (isItemName(item) && isCount(n) && n >= 0) inventory[item] = n;
  return { inventory, name: 'Wooden Chest' };
}

/** A world part as it arrived, with everything a save cannot hold dropped, or null when it is not one. `extra` names the
 *  game_state keys shared since (net/shared.js), which come through as they are. */
export function readWorldPart(raw: unknown, extra: readonly string[] = []): WorldPart | null {
  if (!isObject(raw) || !isObject(raw.game_state)) return null;
  const blocks = liveBlocks(obj(raw.world_data).blocks).slice(0, MAX_BLOCKS).filter(([, b]) => isInt(b) && b >= 0 && b < 256);
  return {
    world_data: { blocks },
    chests: liveChests(raw.chests).flatMap(([k, c]): [string, Chest][] => { const chest = readChest(c); return chest ? [[k, chest]] : []; }),
    game_state: { ...pick(raw.game_state, [...HOST_STATE, ...extra]), worldSeed: resolveWorldSeed(raw.game_state.worldSeed), gameTime: Math.max(0, num(raw.game_state.gameTime, 0)) },
    nightCount: Math.max(0, Math.floor(num(raw.nightCount, 0))),
  };
}

// A shrine's chest is each player's own. A guest's opened ones go home in their progression, by the host's slot, newest
// world first: the world's own record says which its host has opened.
/** The longest name of a slot that is remembered: a host's page is not always the game's, and a browser keeps some five million letters for the whole of it. */
export const SLOT_MOST = 80;
type FriendShrines = [slot: string, opened: string[]][];
const friendShrines = (save: Obj): FriendShrines => (Array.isArray(obj(save.progression).friendShrines) ? save.progression.friendShrines.filter((e: unknown) => Array.isArray(e) && e[0]?.length <= SLOT_MOST && Array.isArray(e[1])) : []);

/** The way into `home`'s next level, at what a level costs now. A save from before the steps of the dark says it at the old cost (store/load.ts), and it is told by
 *  its world's `dark`: in another's world, whose save has one, nobody could tell it any more. */
const wayOn = ({ progression, game_state }: Obj) => { const { level, currentXP } = obj(progression); return obj(game_state).dark || !Number.isFinite(level) || !Number.isFinite(currentXP) ? currentXP : evened(level, currentXP); };

/**
 * The save a guest's page loads: `home` (their own latest save, or a new player's) in the host's `world`
 * (readWorldPart), which its host keeps in `slot`, standing at `position`.
 */
export function joinedSave(home: Obj, world: WorldPart, position: Point, slot: string | null = null) {
  const rewarded = friendShrines(home).find(([s]) => s === slot)?.[1] ?? [];
  const night = world.game_state.isDay === false;
  return {
    ...home,
    id: undefined,
    created_at: undefined, // the host's page has settled the host's land; when this player's own world was made says nothing of it (world/worldMint.ts)
    world_data: world.world_data,
    chests: world.chests,
    // Its land stays as its host has it: what a load would make of an old world's mountains (world/worldMint.ts savedSeed), only its own page may.
    game_state: { ...world.game_state, landKept: true, dark: liveDark(world.game_state.dark, world.nightCount), shrines: { reached: undefined, lit: undefined, ...obj(world.game_state.shrines), rewarded }, ...pick(obj(home.game_state), IN_HAND) },
    player_data: { ...obj(home.player_data), position },
    // The night in progress still pays at its dawn; the nights before the visit were not this player's.
    progression: { ...obj(home.progression), currentXP: wayOn(home), travelGear: withPrizes(liveGear(obj(home.progression).travelGear), obj(home.game_state).missions), nightCount: world.nightCount, lastRewardedNight: Math.max(0, world.nightCount - (night ? 1 : 0)), emberBuildDay: undefined, bloodTally: undefined, sevenHeld: undefined, skinHeld: undefined },
  };
}

/** `live` (the save the visiting page would write, in the world its host keeps in `slot`) with `home`'s world under the
 *  character: what goes in their own slot. */
export function homeSave(home: Obj, live: Obj, slot: string | null = null) {
  const h = obj(home.progression);
  const progression = { ...live.progression };
  for (const k of WORLD_NIGHTS) {
    if (h[k] === undefined) delete progression[k];
    else progression[k] = h[k];
  }
  if (slot) progression.friendShrines = [[slot, obj(live.game_state.shrines).rewarded ?? []], ...friendShrines(home).filter(([s]) => s !== slot)].slice(0, WORLDS_REMEMBERED);
  return {
    ...live,
    world_data: obj(home.world_data),
    chests: Array.isArray(home.chests) ? home.chests : [],
    // The hero comes home with the way at what it costs now, so their world says that it is; where `live` is a save from before that too, neither is.
    game_state: { ...obj(home.game_state), dark: obj(home.game_state).dark ?? (obj(live.game_state).dark ? liveDark(undefined, h.nightCount) : undefined), ...pick(live.game_state, IN_HAND) },
    player_data: { ...live.player_data, position: obj(home.player_data).position ?? live.player_data.position },
    progression,
  };
}
