// night.ts: the clock, the nights and what stands against them: the siege, the Hearth, the shrines, the blood moon. The night's own chunk
// (night/) lends its doors as it comes in.
import type { LootDrop } from '../ecs/entity.ts';
import { isBloodNight } from '../game/bloodMoon.ts';
import { NO_TALLY, type Tally } from '../game/bloodTally.ts';
import { crossedHalfCycle, crossedIntoNight, dawnReward, gameTimeForTimeOfDay, isDayAtUnit } from '../game/dayNight.ts';
import { fireIsOut } from '../game/fireOut.ts';
import { emit, EVENTS } from '../game/eventBus.ts';
import type { ComponentType } from 'react';
import type { Say } from '../i18n/i18n.ts';
import type { Book } from '../night/lords/rules.ts';
import type { Trophies } from '../game/sets.ts';
import type { Vigil } from '../game/vigil.ts';
import { FIRST_DARK, paysAt, type Dark } from '../game/dark.ts';
import type { Amount, GetState, Published, SetState, ShrineHold, ShrineKey, Siege, Slice } from './gameState.ts';

/** What a night among strangers pays at most: as this one at home. */
const STRANGERS_NIGHT = 5;

export interface NightFields {
  reachedShrines: ShrineKey[];
  rewardedShrines: ShrineKey[];
  /** The chest a new world begins with, by the road at home, has been opened (drops/useTreasureChests.ts). */
  firstChestOpened: boolean;
  litShrines: ShrineKey[];
  shrineHold: ShrineHold | null;
  holdShrine: Published<() => unknown>;
  holdViews: { Ring: ComponentType; Bar: ComponentType } | null;
  siege: Siege | null;
  lastNightfall: { night: number; gameTime: number } | null;
  dawnRush: { night: number; startedAt: number } | null;
  kindleHearth: Published<() => unknown>;
  relightHearth: Published<() => unknown>;
  /** This player carries a shrine's light home to it, and takes one where a shrine has it (night/bringLight.ts). */
  lightCarried: boolean;
  takeLight: Published<() => boolean>;
  /** The night the fire last went out, or was out from dusk on; 0 for none. The village speaks of it the next day. Saved. */
  fireOutOn: number;
  /** Whose name stands in the wall by the fire (render/KeepersStone.tsx): who leads this world and has the founder's pack, told by their own page each time (shop/ShopWatch.tsx) and kept in no save. */
  keeper: { name: readonly [number, number] } | null;
  /** What the player has won from the blood moon that is up. */
  bloodTally: Tally;
  /** The day the seven stands last held this player up (missions/secrets/stands.ts), or null. */
  sevenHeld: number | null;
  /** And the day the Second Skin did (arms/lordGifts.ts), or null. */
  skinHeld: number | null;
  /** Whose each piece of the lords' suits was (game/sets.ts). */
  trophies: Trophies;
  /** Its count on the HUD, and a lord's crate in the world (night/bloodViews.tsx, night/spoilsViews.tsx). */
  bloodViews: { Tally: ComponentType; Crate: ComponentType<{ entity: LootDrop }> } | null;
  /** The lords of the dark (night/lords): who comes tonight, who has fallen, and what the player leaned on since the last dawn. Null until the night's
   *  chunk has read it, and in a world without them. */
  lords: Book | null;
  /** How deep the dark goes, picked by day at the Hearth, and how deep it may (game/dark.ts). Saved. */
  dark: Dark;
  /** Its vision, its fight and its stones in the world; its name and its life on the HUD; and tonight's in the Journal. */
  lordViews: { World: ComponentType; Bar: ComponentType; Tonight: ComponentType; AtTitle: ComponentType; /** Who comes tonight, by name and nature. */ called: (t: Say) => string | null; /** The night that just ended, to send. */ Send: ComponentType } | null;
  /** The night is held here, by friends round one fire (game/vigil.ts): null in a world that tells the story. And its things in the world and its number on the HUD. */
  vigil: Vigil | null;
  /** The night a friend sent (night/sentNight.ts) that this world was made from: its hero is lent for it, so no visit and no plain start takes it for the player's own. */
  sentNight: string | null;
  vigilViews: { World: ComponentType; Held: ComponentType } | null;
}
export interface NightTakes {
  grantDawnReward: [night: number, amongStrangers?: boolean];
  reachShrine: [key: ShrineKey];
  rewardShrine: [key: ShrineKey];
  lightShrine: [key: ShrineKey];
  setGameTime: Amount;
  setTimeOfDay: [share: number];
}

export const night = (set: SetState, get: GetState) => ({
  gameTime: 0,
  isDay: true,
  // Nights begun: how hard the siege is. Only the clock's own crossing in setGameTime moves it on, and a load puts back the save's.
  nightCount: 0,
  // The night the clock last crossed into and when, or null. Never written by a load or a jump of the clock, so no siege begins at one.
  lastNightfall: null,
  // The one way the clock goes forward. Night and day turn at the crossing of a half cycle and not at an exact number, so a big step and a
  // save resumed between two seconds both turn. What a crossing changes is written here and nowhere else, for a load is no nightfall: the
  // night's count, and the ember that dawn empties. Each is told after the write, so whoever hears of the night finds it in the store.
  setGameTime: (timeArg) => {
    const state = get();
    const newTime = typeof timeArg === 'function' ? timeArg(state.gameTime) : timeArg;
    if (!crossedHalfCycle(state.gameTime, newTime)) {
      set({ gameTime: newTime });
      return;
    }
    const isDay = !state.isDay;
    if (crossedIntoNight(state.gameTime, newTime)) {
      const night = state.nightCount + 1;
      set({ gameTime: newTime, isDay, nightCount: night, dawnRush: null, lastNightfall: { night, gameTime: newTime } });
      emit(EVENTS.nightfall, night, newTime);
    } else {
      set({ gameTime: newTime, isDay, ember: 0, dawnRush: null, ...(state.hearthFlame > 0 && { hearthFlame: 1 }) }); // a fire that held burns up whole
      emit(EVENTS.dawn, state.nightCount, newTime);
    }
  },
  // The time of day, 0 midnight and 0.5 noon, for the tests' bridge: which half is day is the clock's to say (game/dayNight.ts).
  setTimeOfDay: (t) => set(() => {
    const gameTime = gameTimeForTimeOfDay(t);
    return { gameTime, isDay: isDayAtUnit(gameTime) };
  }),

  // The siege as its director holds it (night/siegeRun.ts), or null. A save keeps how far it had come (game/cutSiege.ts).
  siege: null,
  // The rush to day that the captain's death starts, or to night that a player at the Hearth calls (input/talk.ts); the crossing ends it.
  dawnRush: null,
  startDuskRush: () => set((s) => (!s.isDay || s.dawnRush ? s : { dawnRush: { night: s.nightCount, startedAt: s.gameTime } })),
  startDawnRush: () => set((s) => (s.isDay || s.dawnRush ? s : { dawnRush: { night: s.nightCount, startedAt: s.gameTime } })),
  // The highest night paid for at dawn, saved, so that no reload pays one twice. A blood moon's coins come with its monsters
  // (night/bloodPay.ts), and the morning after adds none.
  lastRewardedNight: 0,
  // An open world's nights go round, and began long before this player came: one pays as the early nights at home do, however far they have come.
  grantDawnReward: (nightNumber, amongStrangers = false) => {
    const state = get();
    if (amongStrangers ? nightNumber === state.lastRewardedNight : nightNumber <= state.lastRewardedNight) return null;
    const reward = dawnReward(amongStrangers ? Math.min(nightNumber, STRANGERS_NIGHT) : nightNumber, isBloodNight(state.worldSeed ?? 0, nightNumber), !fireIsOut(state));
    // A deeper night pays more to who saw it through: its lord fell, and not they or the fire.
    const pays = !amongStrangers && state.lords?.marks.at(-1)?.night === nightNumber ? paysAt(state.dark.step) : 1;
    reward.xp = Math.round(reward.xp * pays); reward.coins = Math.round(reward.coins * pays);
    state.grantXP(reward.xp, 'Survived the night');
    state.addCoins(reward.coins);
    if (reward.lootItem) state.addToInventory(reward.lootItem, 1);
    set({ lastRewardedNight: nightNumber });
    return reward;
  },

  // Saved, and a save without it reads lit. The flame is 0 to 1 in quarters.
  hearthLit: true,
  hearthFlame: 1,
  // How many nights in a row the fire lived through, in a world open to strangers, which count it together (open/leader.ts).
  nightsHeld: 0,
  keeper: null,
  kindleHearth: null,
  relightHearth: null,
  lightCarried: false,
  takeLight: null,
  fireOutOn: 0,

  // The shrines reached, those whose chest was opened, and those relit, each of which is a light (game/lights.ts): their chunks' keys
  // (world/shrines.ts), saved. A key already there leaves the list as it was.
  reachedShrines: [],
  rewardedShrines: [],
  firstChestOpened: false,
  litShrines: [],
  reachShrine: (key) => set((s) => (s.reachedShrines.includes(key) ? s : { reachedShrines: [...s.reachedShrines, key] })),
  rewardShrine: (key) => set((s) => (s.rewardedShrines.includes(key) ? s : { rewardedShrines: [...s.rewardedShrines, key] })),
  lightShrine: (key) => set((s) => (s.litShrines.includes(key) ? s : { litShrines: [...s.litShrines, key] })),
  // The hold at a shrine in progress (night/shrineHoldRun.ts), what begins one, and its ring and bar.
  shrineHold: null,
  holdShrine: null,
  holdViews: null,

  // What the player has won from the blood moon that is up (game/bloodTally.ts), and what draws it.
  bloodTally: NO_TALLY,
  sevenHeld: null,
  skinHeld: null,
  trophies: {},
  bloodViews: null,
  lords: null,
  dark: FIRST_DARK,
  lordViews: null,
  vigil: null,
  sentNight: null,
  vigilViews: null,
  // The player's own crates still lying in the world (night/spoils.ts): a save puts them in the bag, so closing the page loses none.
  cratesOut: 0,
}) satisfies Slice;
