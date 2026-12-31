// save.ts: which world this page plays, and its save: opening one, beginning one, and writing it. What a save turns back into is in
// load.ts, what one is made of in game/saveSchema.ts, and where the saves lie in game/worldSaves.ts.
import { lyingAbout } from '../ecs/lying.ts';
import { GameMethods } from '../GameMethods.ts';
import { MISSION_CHESTS } from '../missions/sites.ts';
import { rewardParts } from '../game/rewardNotice.ts';
import { readPrologueEligible } from '../game/prologueFlags.ts';
import { keepStorage } from '../game/keepStorage.ts';
import { byNewerGame, leavesOut, NewerSave } from '../game/newerSave.ts';
import { asRespawned, BOSS_WIPE_REPAIR, buildSaveData, liveBlocks, migrateRetired, migrateSaveData, TALENT_CUT, type Tombstone } from '../game/saveSchema.ts';
import { teleportPlayer } from '../game/stanceState.ts';
import { deletedByHand, emptyPlaceholder, listWorlds, mintWorldId, pruneEmptySlots, readWorld, setActiveWorldId, type WorldMeta, type WorldSave, writeWorld } from '../game/worldSaves.ts';
import { net } from '../net/company.ts';
import { choicesNow, liveBook as liveRunes } from '../powers/book.ts';
import type { Point } from '../types/place.ts';
import { seedClimate } from '../world/climate.ts';
import { story } from '../game/road.ts';
import { settleLand } from '../world/settleLand.ts';
import { mintWorldSeed, savedSeed } from '../world/worldMint.ts';
import type { StoreApi } from 'zustand';
import type { AddNotification, GameState, GetState, SetState, Slice } from './gameState.ts';
import { loadModificationsMessage } from './ground.ts';
import { fromSave } from './load.ts';

/** When the save index says slot `id` was last written, or null: never in play, or before the field. */
const slotSavedAt = (id: string) => listWorlds().find((w) => w.id === id)?.saved_at ?? null;
/** Whether `disk`, the index's time, is a later write than the `known` one. A time beside none is later, and none on the disk is a slot
 *  nobody has saved in play since this tab read it. */
const writtenSince = (disk: string | undefined, known: string | null) => {
  const d = Date.parse(disk ?? '');
  if (!Number.isFinite(d)) return false;
  const k = Date.parse(known ?? '');
  return !Number.isFinite(k) || d > k;
};

export interface SaveFields {
  _sessionWorldId: string | null;
  _slotSavedAt: string | null;
  /** What the loaded save held that this build does not write (game/saveSchema.ts). */
  _tombstone: Tombstone;
  _bootAttempt: string | null;
  _bootNotices: Parameters<AddNotification>[];
  slotConflict: { id: string; deleted?: true } | null;
  continueWorld: { id: string | null; name: string | null; level: number; savedAt: string | null } | null;
  bootHeld: { id: string; name: string | null; reason: 'stopped' | 'unreadable' | 'newer' } | null;
}
export interface SaveTakes {
  saveActiveWorld: [at: Point];
  /** A save as it was stored, and the slot it is from. */
  loadWorldData: [save: WorldSave];
  startNewWorld: [slot: string | null];
}

export const save = (set: SetState, get: GetState, store: StoreApi<GameState>) => ({
  // The slot this session owns: the world it opened, or the one its first save made. Never saved, and it dies with the tab: which world is
  // being played is a fact about the session and not the browser. A pointer that outlived the page once let a page that had loaded nothing
  // write a level 1 world over a level 15 one.
  _sessionWorldId: null,
  // When that slot was written, as this tab last read or wrote it.
  _slotSavedAt: null,
  // This tab would have written over a newer save of the slot from another tab, or brought back a world that was deleted there: it saves
  // nothing more, and the panel offers the reload (ui/SlotConflictPanel.tsx).
  slotConflict: null,
  // The last save failed to write. The first of a run says so, and one that lands ends the run.
  _saveFailing: false,
  // The World Manager, here or in another tab, deleted or put back the world this tab plays: nothing more is saved, and the page reloads.
  _slotDeleted: false,
  // The world the boot loaded, for the title's Continue; the one it did not open, and why; the one whose attempt it left for the first
  // frame to take back (game/worldBoot.ts); and the notices it raised before the quest log could show them.
  continueWorld: null,
  bootHeld: null,
  _bootAttempt: null,
  _bootNotices: [],
  // What the loaded save held that this build does not write (game/saveSchema.ts splitTombstone), written back with it. Replaced whole by
  // every load. A session that has loaded nothing plays this build's game, so its saves say that every repair of old saves is done.
  _tombstone: { migrated: [TALENT_CUT, BOSS_WIPE_REPAIR, ...MISSION_CHESTS] },
  // Goes up at every load, a new world's too: whoever keeps something of the world outside the store takes it again from the loaded one.
  worldLoadedAt: 0,

  loadWorldData: (rawSaveData) => {
    const saveData = migrateSaveData(rawSaveData);
    const owed = migrateRetired(saveData);
    // The save's own seed; one from before the field was played on 12345, whatever world is open now.
    const land = savedSeed(saveData.game_state, liveBlocks(saveData.world_data?.blocks), saveData.player_data?.position ?? null, rawSaveData.created_at), { worldSeed } = land;
    seedClimate(worldSeed);
    set((state) => {
      const loaded = fromSave(saveData, owed, state, land);
      if (byNewerGame(saveData) && leavesOut(saveData, buildSaveData({ ...state, ...loaded }, { position: saveData.player_data?.position as Point }))) throw new NewerSave('a newer game saved this world, and this one would lose part of it');
      story.vigil = !!loaded.vigil;
      settleLand(loaded.ringAt, loaded.cavesShut);
      if (state.terrainWorker) state.terrainWorker.postMessage(loadModificationsMessage(loaded.worldBlocks, worldSeed, loaded.ringAt, loaded.cavesShut));
      return loaded;
    });

    // Opening a world claims its slot, so the saves that follow go back into it. A save with no id, handed in by a test, owns none, and the
    // next one makes a slot of its own. After the write above, so a save that throws as it loads claims nothing.
    const loadedId = rawSaveData.id || null;
    set({ _sessionWorldId: loadedId, _slotSavedAt: loadedId ? slotSavedAt(loadedId) : null });
    if (loadedId) setActiveWorldId(loadedId);

    // What the save was owed for quests that are gone, paid as a claim is, after the load so that the level goes up from the saved one.
    // `_tombstone.migrated` keeps a later load from paying it again.
    const s = get();
    if (owed.xp > 0) s.grantXP(owed.xp, 'Quest Reward');
    if (owed.coins > 0) s.addCoins(owed.coins);
    for (const it of owed.items) s.addToInventory(it.item, it.count);
    // The wisps that hung about as it was saved.
    const wisps = Number(saveData.progression?.lyingXP);
    if (wisps > 0 && wisps < 1e6) s.grantXP(wisps, 'Looted');
    if (owed.paidTitles.length) {
      s.addNotification?.('notice.questRewardFor', 'reward', { vars: { titles: owed.paidTitles, parts: rewardParts(owed.xp, owed.coins, owed.items) }, each: true });
    }
    // A save from before the powers: its talents are runes now, some still to choose. Read after the grants, whose XP can bring a level more.
    const choices = saveData.progression && !liveRunes(saveData.progression.runeBook) ? choicesNow(get().runeBook, get().level) : 0;
    if (choices > 0) s.addNotification?.('notice.powersNew', 'reward', { vars: { n: choices, key: 'K' } });

    // The live body goes there now, leaving any fight behind. Its ground is made again with the save's blocks in it, the old wiped first, so
    // the player is held at the save's place until that column has colliders (player/place.ts).
    const pos = saveData.player_data?.position;
    const rb = get().playerRigidBodyRef;
    if (pos && rb && rb.current && typeof rb.current.setTranslation === 'function') {
      teleportPlayer(rb.current, { x: pos.x, y: pos.y, z: pos.z });
    }
    set({ worldReloading: true, resumeSpawn: pos && Number.isFinite(pos.x) && Number.isFinite(pos.z) ? { x: pos.x, y: pos.y, z: pos.z, ...(pos.stood === true && { stood: true }) } : null });
    get().exitBeastForm(); // a load is always as a person
  },

  // A new world is a load of a save made from the store's first state, so whatever a save holds is reset by the same code that brings it
  // back, and a field added to one is in the other.
  startNewWorld: (id) => {
    const fresh = buildSaveData(store.getInitialState(), { position: { x: 0, y: 18, z: 0 } });
    // Land of its own (world/worldMint.ts): the slot's, when the world was named and made before this page.
    const own = id ? readWorld(id)?.game_state : null;
    Object.assign(fresh.game_state, own?.worldSeed ? { worldSeed: own.worldSeed, landKept: own.landKept === true } : { worldSeed: mintWorldSeed() });
    fresh.game_state.hearthLit = !readPrologueEligible(); // a player still to light their first Hearth finds this one cold
    get().loadWorldData(fresh);
    set({ resumeSpawn: null }); // nobody is held at the made-up place above
    set({ _sessionWorldId: id || null, _slotSavedAt: id ? slotSavedAt(id) : null });
    if (id) setActiveWorldId(id);
  },

  // Another page wrote to this browser's storage (game/autosave.ts): where it saved this tab's slot, or deleted it, that is said now and not
  // at this tab's next save.
  noteStorageWrite: () => {
    const id = get()._sessionWorldId;
    const entry = id && listWorlds().find((w) => w.id === id);
    if (id && !entry && deletedByHand(id) && !get()._slotDeleted) set({ _slotDeleted: true, slotConflict: { id, deleted: true } });
    if (entry && writtenSince(entry.saved_at, get()._slotSavedAt) && !get().slotConflict) set({ slotConflict: { id } });
  },

  // Write the game to the slot this session owns, or to a new one: a save you never opened is not one you may write over. Two tabs can be on
  // one slot, for every plain visit opens the newest world, so a write that finds the slot newer than this tab knows refuses, and says so.
  // Answers whether it wrote.
  saveActiveWorld: (position) => {
    if (get()._slotDeleted) return false;
    if (net.save) return net.save(position); // in a friend's world: the character goes home, the world stays theirs
    // The dead are saved as a rise would leave them, so a reload on the death screen is no way back to life where they fell.
    const dead = get().isAlive === false, rise = dead && position ? GameMethods.wakesAt?.(position) : null;
    GameMethods.ship?.mark();
    const built = buildSaveData(get(), { position, lying: lyingAbout() });
    const data = dead ? asRespawned(built, rise) : built;
    const owned = get()._sessionWorldId;
    const id = owned || mintWorldId();
    if (!owned) {
      set({ _sessionWorldId: id });
      setActiveWorldId(id);
    }
    const existing = listWorlds().find((w) => w.id === id);
    if (!existing && deletedByHand(id)) {
      set({ _slotDeleted: true, slotConflict: { id, deleted: true } });
      return false;
    }
    if (existing && writtenSince(existing.saved_at, get()._slotSavedAt)) {
      if (!get().slotConflict) set({ slotConflict: { id } });
      return false;
    }
    // The name the player chose stays; `save_name` is only a new slot's first one.
    const name = (existing && existing.name) || data.save_name;
    const created_at = (existing && existing.created_at) || new Date().toISOString();
    const saved_at = new Date().toISOString();
    const meta: WorldMeta = { name, created_at, is_owner: true, saved_at };
    if (existing && 'is_public' in existing) meta.is_public = existing.is_public;
    // With no room left, every empty world but this one goes and it tries once more; a new slot leaves the newest few. Only the first
    // failure of a run does that, for it reads and parses every save that has a made-up name.
    let ok = writeWorld(id, meta, data);
    if (!ok && !get()._saveFailing && pruneEmptySlots(id, 0).length) ok = writeWorld(id, meta, data);
    if (ok && !owned) pruneEmptySlots(id);
    if (ok) {
      set({ _slotSavedAt: saved_at, _saveFailing: false });
      if (!emptyPlaceholder({ id, ...meta }, data)) keepStorage();
    } else if (!get()._saveFailing) {
      set({ _saveFailing: true });
      get().addNotification?.('save.failed', 'warning');
    }
    return ok;
  },
}) satisfies Slice;
