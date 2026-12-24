// saveSchema.ts: what a save holds and how an old one is read. It takes the store's state and gives an object that JSON can hold.
import { normalizeInventoryKeys } from './invNormalize.js';
import { serializeBossState } from './bossPersistence.js';
import { questRewards } from './questRewards.js';
import { resolveWorldSeed } from '../world/worldSeed.js';
import { BASE_CAPSULE } from './beasts.js';
import { asTalents } from './soulbind.ts';
import { CRATE } from './crates.js';
import { keptSiege } from './cutSiege.ts';
import type { Chest, GameState, QuestSpine } from '../store/gameState.ts';
import type { Point } from '../types/place.ts';
import type { BagKey } from '../data/items.ts';

type Items = Record<string, number>;
/** What a save may hold and nobody has looked at yet. */
type Bag = Record<string, unknown>;

/** A save as this build writes it. */
export type SaveData = ReturnType<typeof buildSaveData>;
type Loose<T> = T extends object ? { [K in keyof T]?: T[K] } : T;
/** A save as it comes back from storage: the same names, any of them missing, and what older builds wrote beside them. */
export type Stored = { [K in keyof SaveData]?: Loose<SaveData[K]> } & {
  created_at?: string;
  progression?: { attributes?: Bag };
};

/** What a save held that this build does not write (splitTombstone), and the migrations it has run. */
export interface Tombstone {
  progression?: Bag;
  game_state?: Bag;
  quests?: Quest[];
  inventory?: Record<string, Items>;
  chests?: Record<string, Items>;
  migrated?: string[];
}
interface Quest { id: string; completed?: boolean; claimed?: boolean; [more: string]: unknown }
interface QuestDef { readonly id: string; readonly title: string; readonly xpReward: number; readonly itemReward?: { readonly item: BagKey; readonly count: number } }

export const SAVE_VERSION = 2; // 1 = pre-A3 (no progression); 2 = A3 progression slice

const mapEntries = <V>(m: Map<string, V> | [string, V][] | undefined): [string, V][] => (m instanceof Map ? Array.from(m.entries()) : Array.isArray(m) ? m : []);

// What this build does not write. A key under `progression` or `game_state` that it does not know is kept as loaded (the store's `_tombstone`) and written
// back on every save, so that a build that stops writing a field, or one rolled back behind a build that added one, loses nothing. That holds for one
// SAVE_VERSION: a save stamped older carries nothing forward. The live keys are spread after these, so an old value never shadows one.
const TOMBSTONE_SLICES = ['progression', 'game_state'] as const;

export const isPlainObject = (v: unknown): v is Bag => !!v && typeof v === 'object' && !Array.isArray(v);

// Quests that are offered no longer, with what they paid. A save's active entry for one is held like an unknown key; one it holds done and unclaimed is paid
// on load (migrateRetired) and becomes claimed.
export const RETIRED_QUESTS: Readonly<Record<string, QuestDef>> = Object.freeze({
  builder: Object.freeze({ id: 'builder', title: 'Builder', xpReward: 50, itemReward: Object.freeze({ item: 'wood', count: 24 }) }),
  architect: Object.freeze({ id: 'architect', title: 'Architect', xpReward: 150 }),
  world_builder: Object.freeze({ id: 'world_builder', title: 'World Builder', xpReward: 400 }),
  // The first kill is the story's own beat now. A save that claimed this one starts the story at the Forge (night/questSpine.ts).
  first_blood: Object.freeze({ id: 'first_blood', title: 'First Blood', xpReward: 30 }),
  // Breaking thirty blocks was a chore: the caves' own quest is in its place (quests/list.ts ore_heart).
  miner: Object.freeze({ id: 'miner', title: 'Miner', xpReward: 60, itemReward: Object.freeze({ item: 'Iron Helmet', count: 1 }) }),
});
export const RETIRED_QUEST_IDS = new Set(Object.keys(RETIRED_QUESTS));
const isRetiredQuest = (q: unknown): q is Quest => isPlainObject(q) && typeof q.id === 'string' && RETIRED_QUEST_IDS.has(q.id);

/** What the quest log starts from: `questState` without the retired quests, and with the `claimedIds` this load has paid. */
export function liveQuestState(questState: unknown, claimedIds: string[] = []) {
  if (!isPlainObject(questState)) return questState;
  const retiredActive = Array.isArray(questState.quests) && questState.quests.some(isRetiredQuest);
  if (!retiredActive && !claimedIds.length) return questState;
  const out = { ...questState };
  if (Array.isArray(out.quests)) out.quests = out.quests.filter((q) => !isRetiredQuest(q));
  if (claimedIds.length) {
    const prior = Array.isArray(questState.completedQuestIds) ? questState.completedQuestIds : [];
    out.completedQuestIds = [...new Set([...prior, ...claimedIds])];
  }
  return out;
}

/** What one migration pays or repairs. */
interface Owed {
  reward?: ReturnType<typeof questRewards>;
  claimQuestId?: string;
  title?: string;
  talentPoints?: number;
  respec?: boolean;
  bossState?: Bag;
}
/** Named in every save it has run on, so it runs once. Null: this save is not owed it, now or later. */
interface Migration { name: string; run(saveData: Stored | null | undefined): Owed | null }

// The unknown keys are written back on every save, so what reads one would run on every load: a save lists what has run (`migrated`). The list is read
// whatever the save's version, and each migration reads the save itself, so a new SAVE_VERSION neither runs one twice nor skips one that is owed.
const questMigration = (def: QuestDef): Migration => ({
  name: `quests.${def.id}`,
  run(saveData) {
    const quests: unknown[] = Array.isArray(saveData?.questState?.quests) ? saveData.questState.quests : [];
    const q = quests.filter(isPlainObject).find((e) => e.id === def.id);
    if (!q || !q.completed || q.claimed) return null;
    return { reward: questRewards(def), claimQuestId: def.id, title: def.title };
  },
});
// The talents' refund. A level once paid five attribute points and one talent point. A save whose progression holds `attributes` is from then, and is owed a
// talent point for every five attribute points, spent or not, and every talent rank back as a point.
export const ATTRIBUTE_POINTS_PER_TALENT = 5;
const PRE_CUT_ATTRIBUTE_BASE = Object.freeze({ strength: 10, agility: 10, intellect: 10, armor: 0 });

/** The attribute points such a record holds, spent and unspent. */
export function attributePointsHeld(attributes: unknown): number {
  if (!isPlainObject(attributes)) return 0;
  const pos = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
  let points = pos(attributes.attributePoints);
  for (const [stat, base] of Object.entries(PRE_CUT_ATTRIBUTE_BASE)) {
    const held = attributes[stat];
    if (typeof held === 'number') points += pos(held - base);
  }
  return Math.floor(points);
}

/** The name this refund is recorded under. A store that has loaded nothing starts with it recorded too. */
export const TALENT_CUT = 'talents.cut';

/** The talents a save's `progression` holds and its points unspent, after the refund. */
export function talentsOf(prog: Bag, owed: { readonly talentPoints: number; readonly respec: boolean }): { talents: Record<string, number>; points: number } {
  const talents: Record<string, number> = {};
  for (const [id, held] of Object.entries(isPlainObject(prog.unlockedTalents) ? prog.unlockedTalents : {})) {
    const rank = Math.floor(Number(held));
    if (rank > 0 && Number.isFinite(rank)) talents[id] = rank;
  }
  const points = (Number(prog.talentPoints) || 0) + owed.talentPoints;
  return owed.respec ? { talents: {}, points: Object.values(talents).reduce((sum, rank) => sum + rank, points) } : { talents, points };
}

const talentCutMigration: Migration = Object.freeze({
  name: TALENT_CUT,
  run(saveData: Stored | null | undefined) {
    const prog = saveData?.progression;
    // A save with no `attributes` is owed nothing and is recorded all the same: a build from before writes them into every save it touches, and after a
    // rollback the record alone keeps the next load from taking the player's choices back.
    if (!isPlainObject(prog) || !isPlainObject(prog.attributes)) return {};
    return { talentPoints: Math.floor(attributePointsHeld(prog.attributes) / ATTRIBUTE_POINTS_PER_TALENT), respec: true };
  },
});

// A slain dragon that came back. Builds of three days in October 2026 wrote the dragon as the page starts it (health 700, inactive, not defeated) over the
// loaded one, but for its tier. A tier is only written by a kill, and a dragon that returns wakes at 1050 or more, so that shape on a tier of 1 or more is a
// slain one. No world made after those days can hold it. The numbers are theirs, not today's.
export const BOSS_WIPE_REPAIR = 'boss.resumeWipe';
const WIPE_HEALTH = 700;
const WIPE_WINDOW_END = Date.parse('2026-10-31T07:09:42Z');
const bossWipeRepair: Migration = Object.freeze({
  name: BOSS_WIPE_REPAIR,
  run(saveData: Stored | null | undefined) {
    const created = Date.parse(saveData?.created_at ?? '');
    if (Number.isFinite(created) && created >= WIPE_WINDOW_END) return {};
    const b = saveData?.game_state?.bossState;
    if (!isPlainObject(b) || !(typeof b.tier === 'number' && Number.isFinite(b.tier) && b.tier >= 1)) return {};
    if (b.health !== WIPE_HEALTH || b.active !== false || b.defeated !== false) return {};
    return { bossState: { ...b, health: 0, active: false, defeated: true } };
  },
});

export const RETIRED_MIGRATIONS = Object.freeze([...Object.values(RETIRED_QUESTS).map(questMigration), talentCutMigration, bossWipeRepair]);

const readMigrated = (saveData: unknown): string[] => (isPlainObject(saveData) && Array.isArray(saveData.migrated)
  ? saveData.migrated.filter((name) => typeof name === 'string')
  : []);

/** What loading `saveData` owes for what has not been paid yet, and the record once it is. `talentPoints` and `respec` are the talents' refund, `bossState` the
 *  dragon's repair, or null. */
export function migrateRetired(saveData: Stored | null | undefined, migrations: readonly Migration[] = RETIRED_MIGRATIONS) {
  const migrated = [...new Set(readMigrated(saveData))];
  const owed: {
    xp: number; coins: number; items: { item: BagKey; count: number }[]; claimedQuestIds: string[]; paidTitles: string[];
    talentPoints: number; respec: boolean; bossState: Bag | null; migrated: string[];
  } = { xp: 0, coins: 0, items: [], claimedQuestIds: [], paidTitles: [], talentPoints: 0, respec: false, bossState: null, migrated };
  for (const m of migrations) {
    if (migrated.includes(m.name)) continue;
    const r = m.run(saveData);
    if (!r) continue;
    if (r.reward) {
      owed.xp += r.reward.xp;
      owed.coins += r.reward.coins;
      if (r.reward.item) owed.items.push(r.reward.item);
    }
    if (r.talentPoints) owed.talentPoints += r.talentPoints;
    if (r.respec) owed.respec = true;
    if (r.bossState) owed.bossState = r.bossState;
    if (r.claimQuestId) owed.claimedQuestIds.push(r.claimQuestId);
    if (r.title) owed.paidTitles.push(r.title);
    migrated.push(m.name);
  }
  return owed;
}

const withHeldQuests = (questState: Bag | null, held: Quest[] | undefined): Bag | null => {
  if (!Array.isArray(held) || !held.length) return questState;
  const base = isPlainObject(questState) ? questState : {};
  return { ...base, quests: [...(Array.isArray(base.quests) ? base.quests : []), ...held] };
};

// The story's record rides in the quest log's as `spine`; the store holds them apart, so they are joined here.
const withSpine = (questState: Bag | null, spine: QuestSpine | null | undefined): (Bag & { spine?: QuestSpine }) | null => (spine ? { ...questState, spine } : questState);

// Things no build uses any more: they leave the bag and every chest on load, and are written back to the same place in the save, for one SAVE_VERSION, like the
// unknown keys.
export const RETIRED_INVENTORY_KEYS: readonly string[] = Object.freeze([
  'crystals', 'wand', 'pickaxe',
  'Raw Porkchop', 'Raw Beef', 'Cooked Porkchop', 'Cooked Beef', 'Rotten Flesh',
  // Two scrolls that nothing gave.
  'Damage Scroll', 'Shield Scroll',
]);

/** `equipment` with a pickaxe in hand, which is no more, replaced by the first sword. */
export function liveEquipment(equipment: GameState['equipment']): GameState['equipment'] {
  // A save's hand may name what is gone.
  return isPlainObject(equipment) && (equipment.weapon as string | null) === 'pickaxe' ? { ...equipment, weapon: 'sword' } : equipment;
}

const holdsRetired = (items: unknown): items is Items => isPlainObject(items) && RETIRED_INVENTORY_KEYS.some((k) => Object.prototype.hasOwnProperty.call(items, k));
const withoutRetired = (items: Items): Items => Object.fromEntries(Object.entries(items).filter(([k]) => !RETIRED_INVENTORY_KEYS.includes(k)));
const onlyRetired = (items: Items): Items => Object.fromEntries(Object.entries(items).filter(([k]) => RETIRED_INVENTORY_KEYS.includes(k)));
const chestEntries = (chests: unknown): [string, Chest][] => (Array.isArray(chests) ? chests.filter((e) => Array.isArray(e) && e.length === 2) : []);

/** `inventory` with the retired keys taken out of every bag. */
export function liveInventory(inventory: GameState['inventory']): GameState['inventory'] {
  if (!isPlainObject(inventory) || !Object.values(inventory).some(holdsRetired)) return inventory;
  return Object.fromEntries(Object.entries(inventory).map(([bag, items]) => [bag, holdsRetired(items) ? withoutRetired(items) : items])) as GameState['inventory'];
}

// A block edit's key: the cell's integer x_y_z (the store's worldBlocks).
const CELL_KEY = /^-?\d+_-?\d+_-?\d+$/;

/** The block edits of a save whose key names a cell. One that does not would throw as the land mounts, on every reload. */
export function liveBlocks(blocks: unknown): [string, number][] {
  return Array.isArray(blocks) ? blocks.filter((e) => Array.isArray(e) && e.length === 2 && typeof e[0] === 'string' && CELL_KEY.test(e[0])) : [];
}

// A shrine's key: its chunk's cx_cz.
const SHRINE_KEY = /^-?\d+_-?\d+$/;
const shrineKeys = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((k) => typeof k === 'string' && SHRINE_KEY.test(k)))] : []);

/** The shrines a save's world has reached, those whose chest was opened, and those lit: none in a save from before they were kept. */
export function liveShrines(saved: unknown) {
  const shrines = isPlainObject(saved) ? saved : null;
  return { reached: shrineKeys(shrines?.reached), rewarded: shrineKeys(shrines?.rewarded), lit: shrineKeys(shrines?.lit) };
}

/** A save's missions, each one's record by its id; missions/ makes each safe when it reads it. */
export function liveMissions(missions: unknown): GameState['missions'] {
  return isPlainObject(missions) ? Object.fromEntries(Object.entries(missions).filter((e): e is [string, Bag] => isPlainObject(e[1]))) : {};
}

/** A save's chests, without the retired keys; what is no chest is dropped. */
export function liveChests(chests: unknown): [string, Chest][] {
  return chestEntries(chests).map((e): [string, Chest] => (isPlainObject(e[1]) && holdsRetired(e[1].inventory)
    ? [e[0], { ...e[1], inventory: withoutRetired(e[1].inventory) }]
    : e));
}

// The held keys go under the live ones of the same bag or chest, so a live key of the same name always wins.
type Inventory = GameState['inventory'];
const withHeldInventory = (inventory: Inventory | undefined, held: Tombstone['inventory']): Inventory | undefined => {
  if (!held || !inventory) return inventory;
  const out: Record<string, Items> = { ...inventory };
  for (const [bag, items] of Object.entries(held)) out[bag] = { ...items, ...out[bag] };
  return out as Inventory;
};
const withHeldChests = (entries: [string, Chest][], held: Tombstone['chests']): [string, Chest][] => {
  if (!held) return entries;
  return entries.map(([coords, chest]) => (Object.prototype.hasOwnProperty.call(held, coords) && isPlainObject(chest)
    ? [coords, { ...chest, inventory: { ...held[coords], ...(isPlainObject(chest.inventory) ? chest.inventory : {}) } }]
    : [coords, chest]));
};

/** What `saveData` holds that this build does not write: `inventory` by the bag, `chests` by the chest's coords. A retired quest in `paidQuestIds` has been
 *  claimed, so it is not held. */
export function splitTombstone(saveData: Stored, paidQuestIds: string[] = []): Tombstone {
  const bag: Tombstone = {};
  if (!isPlainObject(saveData) || !(Number(saveData.version) >= SAVE_VERSION)) return bag;
  const inventory = saveData.player_data?.inventory;
  if (isPlainObject(inventory)) {
    const held = Object.entries(inventory).filter(([, items]) => holdsRetired(items));
    if (held.length) bag.inventory = Object.fromEntries(held.map(([b, items]) => [b, onlyRetired(items)]));
  }
  const chests = chestEntries(saveData.chests).filter(([, chest]) => isPlainObject(chest) && holdsRetired(chest.inventory));
  if (chests.length) bag.chests = Object.fromEntries(chests.map(([coords, chest]) => [coords, onlyRetired(chest.inventory)]));
  const written = buildSaveData({});
  for (const slice of TOMBSTONE_SLICES) {
    const held = saveData[slice];
    if (!isPlainObject(held)) continue;
    const unknown = Object.entries(held).filter(([key]) => !Object.prototype.hasOwnProperty.call(written[slice], key));
    if (unknown.length) bag[slice] = Object.fromEntries(unknown);
  }
  const held = Array.isArray(saveData.questState?.quests)
    ? saveData.questState.quests.filter((q) => isRetiredQuest(q) && !paidQuestIds.includes(q.id))
    : [];
  if (held.length) bag.quests = held;
  return bag;
}

/** The store's keys that buildSaveData reads: a change to any of them asks for an autosave (game/autosave.ts). */
export const PERSISTED_KEYS = Object.freeze([
  '_tombstone', 'worldBlocks', 'chests', 'inventory', 'questState',
  'level', 'currentXP', 'totalXP', 'equipment', 'relicTiers', 'crates', 'weaponTemper', 'cratesOut', 'bloodTally', 'binds', 'runeBook', 'coins',
  'nightCount', 'lastRewardedNight', 'ember', 'emberBuildDay', 'squad', 'fieldGuide', 'pup',
  'worldSeed', 'ringAt', 'cavesShut', 'selectedBlock', 'activeSpell', 'isDay', 'gameTime', 'gameWon', 'hearthLit', 'siege', 'reachedShrines', 'rewardedShrines', 'litShrines',
  'questSpine', 'missions', 'travelGear', 'fishBook', 'ship',
  'bossActive', 'bossHealth', 'bossDefeated', 'bossTier', 'bossKillNight', 'dragonCalled',
  'playerHealth', 'maxHealth', 'mana', 'maxMana',
] as const);
/** What buildSaveData may read: a field not listed above would be saved and never cause a save. */
type Persisted = Partial<Pick<GameState, (typeof PERSISTED_KEYS)[number]>>;

// Nothing at full, so that a load stands the player at the maximum it works out.
const wound = (v: number | undefined, max: number | undefined) => (v !== undefined && max !== undefined && Number.isFinite(v) && v < max ? v : undefined);

/** A vital as a load restores it: the save's, or the maximum when it holds none or one that nobody living has (`min` is the least). So a refresh heals
 *  nobody. */
export const loadedVital = (v: unknown, max: number, min: number) => (typeof v === 'number' && Number.isFinite(v) && v >= min ? Math.min(v, max) : max);

/**
 * Where a save stands the player: the centre of the base capsule over the body's lowest point, for a load restores the base shape. Not the store's
 * playerPosition, which is the camera's, rounded: that stood them in a wall they had been beside. Until a loaded world has put the body in its place
 * (`resumeSpawn`) the save keeps that place, for the body is held up in the sky.
 */
export function savePosition(state: Pick<GameState, 'playerRigidBodyRef' | 'playerPosition' | 'resumeSpawn'>): Point {
  const r = state.resumeSpawn;
  if (r && [r.x, r.y, r.z].every(Number.isFinite)) return { x: r.x, y: r.y, z: r.z };
  const rb = state.playerRigidBodyRef && state.playerRigidBodyRef.current;
  const t = rb && rb.translation ? rb.translation() : null;
  if (!t) return state.playerPosition;
  const c = rb && typeof rb.collider === 'function' ? rb.collider(0) : null;
  const lift = c ? BASE_CAPSULE.halfHeight + BASE_CAPSULE.radius - c.halfHeight() - c.radius() : 0;
  return { x: t.x, y: t.y + lift, z: t.z };
}

/** The bag as a save records it: a crate that has dropped and lies in the world is the player's already. */
function withCratesOut({ inventory, cratesOut = 0 }: Persisted) {
  if (!inventory || !(cratesOut > 0)) return inventory;
  return { ...inventory, blocks: { ...inventory.blocks, [CRATE]: (inventory.blocks?.[CRATE] || 0) + cratesOut } };
}

export function buildSaveData(state: Persisted, { position }: { position?: Point } = {}) {
  const tomb: Tombstone = state._tombstone ?? {};
  return {
    version: SAVE_VERSION,
    migrated: Array.isArray(tomb.migrated) ? [...tomb.migrated] : [],
    save_name: `Save_${new Date().toISOString().slice(0, 19)}`, // nobody reads it, and a date in a language took a quarter of a second of the first visit
    world_data: { blocks: mapEntries(state.worldBlocks) },
    chests: withHeldChests(mapEntries(state.chests), tomb.chests),
    player_data: {
      position: position || { x: 0, y: 18, z: 0 },
      inventory: withHeldInventory(withCratesOut(state), tomb.inventory),
      health: wound(state.playerHealth, state.maxHealth),
      mana: wound(state.mana, state.maxMana),
    },
    questState: withSpine(withHeldQuests(state.questState || null, tomb.quests), state.questSpine),
    progression: {
      ...tomb.progression,
      // What the player found to travel with (travel/gear.js).
      travelGear: state.travelGear,
      // Their catches (fishing/book.js).
      fishBook: state.fishBook,
      level: state.level,
      currentXP: state.currentXP,
      totalXP: state.totalXP,
      // Stats and spell tiers follow from the level.
      equipment: state.equipment,
      // The tier Mara's Forge tempered each relic to (game/relics.js).
      relicTiers: state.relicTiers,
      // The crates opened and the run since each guarantee (game/crates.js), and how far each giant is tempered.
      crates: state.crates,
      weaponTemper: state.weaponTemper,
      bloodTally: state.bloodTally,
      // The binding and its places, as the version before keeps them: talents, with none left to spend.
      talentPoints: 0,
      unlockedTalents: asTalents(state.binds ?? 0),
      // The runes, the Heart and the choices still to make (powers/book.ts).
      runeBook: state.runeBook,
      coins: state.coins,
      // How many nights, for the siege and the dawn's reward, and the last one paid.
      nightCount: state.nightCount,
      lastRewardedNight: state.lastRewardedNight,
      // One bar and the day's building allowance it has used. A save that holds the four bars it replaced has them summed into it.
      ember: state.ember,
      emberBuildDay: state.emberBuildDay,
      // The squad's types; it comes back at the player.
      squad: state.squad,
      // The creatures this world has seen and bound (game/fieldGuide.js).
      fieldGuide: state.fieldGuide,
      // The storm pup and what the player called it (pets/pup.ts).
      pup: state.pup,
    },
    game_state: {
      ...tomb.game_state,
      // The world's terrain seed. In game_state so a build that does not know the field carries it back (the tombstone).
      worldSeed: resolveWorldSeed(state.worldSeed),
      ringAt: state.ringAt,
      cavesShut: state.cavesShut,
      selectedBlock: state.selectedBlock,
      activeSpell: state.activeSpell,
      isDay: state.isDay,
      gameTime: state.gameTime,
      gameWon: state.gameWon,
      // A save from before this loads it lit (store/load.ts).
      hearthLit: state.hearthLit,
      // How far tonight's siege had come (game/cutSiege.ts).
      siege: keptSiege(state.siege),
      // The frontier shrines this world has reached, and those whose reward chest has been opened (drops/useTreasureChests.ts).
      shrines: { reached: state.reachedShrines, rewarded: state.rewardedShrines, lit: state.litShrines },
      // Each mission's record (missions/): its puzzles, and the power it gave.
      missions: state.missions,
      // Where the ship was left (ship/ship.ts checks it when it reads it).
      ship: state.ship ?? undefined, // a save from before she was ever sailed stays as it was
      // The dragon's fight, and not its phase, which follows from its health.
      bossState: serializeBossState(state),
    },
  };
}

/** The save of a player who is dead, as Respawn leaves the world: no place, no health and no mana, so the load stands them at the start and at full, and the
 *  death counted. Without it a refresh on the death screen brought them back alive where they fell. */
export function asRespawned(saveData: SaveData) {
  const { position: _fell, health: _hp, mana: _mana, ...player } = saveData.player_data || {};
  const qs = saveData.questState;
  const stats = isPlainObject(qs) && isPlainObject(qs.stats) ? qs.stats : null;
  return {
    ...saveData,
    player_data: player,
    questState: stats ? { ...qs, stats: { ...stats, deaths: (Number(stats.deaths) || 0) + 1 } } : qs,
  };
}

/** Older names for what is in the bags, made today's. */
export function migrateSaveData(saveData: Stored): Stored {
  if (!saveData || typeof saveData !== 'object') return saveData;
  const out = { ...saveData };
  if (out.player_data?.inventory) {
    out.player_data = { ...out.player_data, inventory: normalizeInventoryKeys(out.player_data.inventory) };
  }
  return out;
}
