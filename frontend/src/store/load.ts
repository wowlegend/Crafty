// load.ts: what a save turns back into. A field that a save lacks falls to what an older save meant by its absence, and what belongs to one
// world (its squad, its shrines, its night) never keeps the last world's. Nothing is written here: the caller does that (save.ts).
import { savedLand } from '../world/settleLand.ts';
import { liveBook as liveRunes, fromOld } from '../powers/book.ts';
import { deriveMaxStats, evened } from '../game/progression.ts';
import { statsWith } from '../game/equipment.ts';
import { normalizeRelicTiers } from '../game/relics.ts';
import { liveTrophies } from '../game/sets.ts';
import { placesAt, placesOf } from '../game/soulbind.ts';
import { liveTally } from '../game/bloodTally.ts';
import { liveDark } from '../game/dark.ts';
import { liveSiege, wonTonight } from '../game/cutSiege.ts';
import { liveCrates, liveSure } from '../game/crates.ts';
import { liveTempers } from '../game/plus.ts';
import { liveWonders } from '../game/wonders.ts';
import { liveBlocks, liveChests, liveEquipment, liveInventory, liveMissions, liveQuestState, liveShrines, loadedVital, splitTombstone, talentsOf, type migrateRetired, type migrateSaveData } from '../game/saveSchema.ts';
import { isDayAtUnit } from '../game/dayNight.ts';
import { hydrateBossState } from '../game/bossPersistence.ts';
import { liveSquad } from '../game/squadRoster.ts';
import { liveHome } from '../game/homeRoster.ts';
import { liveFalls, liveFlasks } from '../game/flasks.ts';
import { liveGuide } from '../game/fieldGuide.ts';
import { emberFromSave, readBuildDay } from '../game/ember.ts';
import { liveGear } from '../travel/gear.ts';
import { liveBook } from '../fishing/book.ts';
import { livePup } from '../pets/pup.ts';
import { treasureTaken } from '../game/story.ts';
import { BLOCK_ID } from '../world/blockIds.ts';
import { liveMark, readSeen, seenAtFirst, writeSeen } from '../game/seenLand.ts';
import { lanternsIn, NO_WAIT } from '../world/lanternIndex.ts';
import { sanitize } from '../game/vigil.ts';
import { livePaid } from '../game/roadPaid.ts';
import type { GameState } from './gameState.ts';

/** The Hearth's flame by its quarters (night/hearthFlame.ts), whole in a save that says nothing of it. */
const liveFlame = (v: unknown) => (typeof v === 'number' && v >= 0 && v < 1 ? Math.ceil(v * 4) / 4 : 1);

export function fromSave(save: ReturnType<typeof migrateSaveData>, owed: ReturnType<typeof migrateRetired>, state: GameState, { worldSeed, landKept }: { worldSeed: number; landKept: boolean }) {
  const { game_state: game, player_data: player, progression: prog } = save;

  // The land. A save from before the great ring, or the caves' mouths, names no place for them: they keep clear of what it built.
  const worldBlocks = save.world_data?.blocks ? new Map(liveBlocks(save.world_data.blocks)) : state.worldBlocks;
  const { ringAt, cavesShut } = savedLand(game, worldBlocks, player?.position ?? null, worldSeed, save.created_at);

  // The clock says whether it is day. 0 is dawn, a real time of day, so only a missing one keeps the session's.
  const gameTime = game?.gameTime ?? state.gameTime;
  const isDay = isDayAtUnit(gameTime);
  const nightCount = prog?.nightCount ?? state.nightCount;
  const shrines = liveShrines(game?.shrines);

  // The dragon's fight and not only whether it was won (game/bossPersistence.ts holds it to what can be). A win that is not the treasure's
  // was the dragon's.
  const missions = liveMissions(game?.missions);
  const level = prog?.level ?? state.level;
  const boss = hydrateBossState(owed.bossState || game?.bossState, {
    gameWon: !!(game?.gameWon ?? state.gameWon) && !treasureTaken(missions), nightCount, level,
  });

  // What they own. The items that are gone leave the bag and every chest (the tombstone holds them for the save), and a pickaxe in hand
  // becomes the sword. A save from before the forge has tempered nothing.
  const equipment = liveEquipment(prog?.equipment ?? state.equipment);
  // The caps follow from the level and the gear. Health and mana are the save's under them, and full where it holds none: a reload is no heal.
  const { maxHealth, maxMana } = deriveMaxStats(level, statsWith(level, equipment));
  // A save from before the powers turns its talents into choices, once; the binding stays as it was, with every place it had: a squad over
  // its cap is let go for good (world/SquadAISystem.tsx).
  const had = prog && talentsOf(prog, owed);

  return {
    _tombstone: { ...splitTombstone(save, owed.claimedQuestIds), migrated: owed.migrated },
    worldLoadedAt: (state.worldLoadedAt || 0) + 1,

    worldSeed, landKept, worldBlocks, ringAt, cavesShut,
    landSeen: typeof game?.landSeen === 'string' && game.landSeen ? writeSeen(readSeen(game.landSeen)) : seenAtFirst([...shrines.reached, ...shrines.lit]),
    landMark: liveMark(game?.landMark),
    lanterns: lanternsIn(worldBlocks, BLOCK_ID.lantern, state.lanterns), lanternsWait: NO_WAIT,
    _worldEditsPending: !state.terrainWorker,
    selectedBlock: game?.selectedBlock || state.selectedBlock,

    level,
    currentXP: prog ? (game?.dark ? prog.currentXP : evened(level, prog.currentXP ?? 0)) ?? state.currentXP : state.currentXP,
    totalXP: prog?.totalXP ?? state.totalXP,
    maxHealth, maxMana,
    playerHealth: loadedVital(player?.health, maxHealth, Number.MIN_VALUE),
    mana: loadedVital(player?.mana, maxMana, 0),
    playerPosition: player?.position || state.playerPosition,

    inventory: liveInventory(player?.inventory || state.inventory),
    chests: save.chests ? new Map(liveChests(save.chests)) : state.chests,
    coins: Number.isFinite(prog?.coins) ? Math.max(0, prog!.coins!) : state.coins,
    flasks: liveFlasks(prog?.flasks),
    fellTo: liveFalls(prog?.fellTo),
    drinkingUntil: 0,
    equipment,
    relicTiers: normalizeRelicTiers(prog ? prog.relicTiers : state.relicTiers),
    crates: liveCrates(prog ? prog.crates : state.crates),
    sureCrates: liveSure(prog ? prog.sureCrates : state.sureCrates),
    weaponTemper: liveTempers(prog ? prog.weaponTemper : state.weaponTemper),
    wonders: liveWonders(prog ? prog.wonders : state.wonders),
    frostCharge: 0,

    runeBook: liveRunes(prog?.runeBook) ?? (had ? fromOld(level, had.talents, had.points) : state.runeBook),
    binds: had ? Math.max(placesOf(had.talents), placesAt(level)) : state.binds,
    activeSpell: game?.activeSpell || state.activeSpell,
    // Ember can be spent, so a save with none does not keep the session's: another world's would be spent in this one.
    ember: emberFromSave(prog),
    emberBuildDay: readBuildDay(prog?.emberBuildDay),

    gameTime,
    isDay,
    nightCount,
    lastRewardedNight: prog?.lastRewardedNight ?? state.lastRewardedNight,
    hearthLit: game?.hearthLit !== false, // a save without it reads lit
    hearthFlame: liveFlame(game?.hearthFlame), lightCarried: false, fireOutOn: Number.isInteger(game?.fireOutOn) ? game!.fireOutOn as number : 0,
    siege: liveSiege(game?.siege, { isDay, nightCount, worldSeed }),
    lords: game?.lords ?? null,
    vigil: sanitize(game?.vigil),
    sentNight: typeof game?.sentNight === 'string' ? game.sentNight : null,
    dark: liveDark(game?.dark, nightCount),
    lastNightfall: null, shrineHold: null, dawnRush: wonTonight(game?.siege, { isDay, nightCount }) ? { night: nightCount, startedAt: gameTime } : null, fightSize: 0,
    reachedShrines: shrines.reached,
    rewardedShrines: shrines.rewarded,
    firstChestOpened: game?.firstChestOpened !== false, // a world from before the field has had its first long ago
    litShrines: shrines.lit,
    bloodTally: liveTally(prog?.bloodTally),
    sevenHeld: Number.isInteger(prog?.sevenHeld) ? prog!.sevenHeld as number : null,
    skinHeld: Number.isInteger(prog?.skinHeld) ? prog!.skinHeld as number : null,
    trophies: liveTrophies(prog?.trophies),
    roadPaid: livePaid(prog?.roadPaid),
    cratesOut: 0,

    squad: liveSquad(prog?.squad),
    home: liveHome(prog?.home),
    fieldGuide: liveGuide(prog?.fieldGuide),
    pup: livePup(prog?.pup),

    bossHealth: boss.health,
    bossActive: boss.active,
    bossDefeated: boss.defeated,
    bossTier: boss.tier,
    bossKillNight: boss.killNight,
    dragonCalled: boss.called === true,

    // No log is a fresh log, never the session's. The quest log checks each part of it where it reads one (quests/journal.ts).
    questState: liveQuestState(save.questState ?? null, owed.claimedQuestIds) as GameState['questState'],
    questSpine: save.questState?.spine && typeof save.questState.spine === 'object' ? save.questState.spine : null,
    spineCard: null, coach: null, coachAt: null,

    missions,
    gameWon: treasureTaken(missions),
    endingPending: false, // it belongs to the world that was won
    missionHere: null, missionCard: null, missionShot: null, callStone: null, journey: null,
    riftPowers: null, riftChoosing: false, riftToCome: 0, roadTold: null,

    ship: game?.ship ?? null,
    travelGear: liveGear(prog?.travelGear),
    travelHint: null,
    fishBook: liveBook(prog?.fishBook),
  };
}
