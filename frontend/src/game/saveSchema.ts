/**
 * saveSchema.ts — the ONE save-payload serializer (schema source of truth) + a
 * version-gated migration seam. Local-first. Replaces the 4 duplicated inline payload
 * literals (store.saveGame + WorldManager x3). Pure: takes a state snapshot, returns a
 * JSON-safe object (Maps -> entry arrays). No store/React/axios imports.
 */
import { normalizeInventoryKeys } from './invNormalize.js';
import { serializeBossState } from './bossPersistence.js';
import { questRewards } from './questRewards.js';
import { resolveWorldSeed } from '../world/worldSeed.js';
import { BASE_CAPSULE } from './beasts.js';
import { asTalents } from './soulbind.ts';
import { CRATE, SURE_MOST } from './crates.js';
import { keptSiege } from './cutSiege.ts';
import { deeds } from './playerDeeds.ts';
import type { Lying } from '../ecs/lying.ts';
import type { Chest, GameState, QuestSpine } from '../store/gameState.ts';
import type { SavedSpot } from '../types/place.ts';
import type { BagKey } from '../data/items.ts';
import { cellKeyParts } from '../utils/cellKey.ts';
import { builtAt } from '../utils/builtAt.ts';
import { kept } from './vigil.ts';

type Items = Record<string, number>;
/** What a save may hold and nobody has looked at yet. */
type Bag = Record<string, unknown>;

/** A save as this build writes it. */
export type SaveData = ReturnType<typeof buildSaveData>;
type Loose<T> = T extends object ? { [K in keyof T]?: T[K] } : T;
/**
 * A save as it comes back from storage: the same names, any of them missing, and what older builds wrote beside them. A
 * name not in here is one that nothing ever saved.
 */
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

// THE TOMBSTONE PASS-THROUGH (plan row 20; DECISIONS 2026-10-28 W1-H items 4 and 10). A key under `progression` or
// `game_state` that this build does not write is kept as loaded (the store's `_tombstone`) and written back on every
// save, so a build that stops writing a field, or one rolled back behind a build that added one, loses nothing. It
// holds for one SAVE_VERSION: a save stamped older than this build carries nothing forward, so bumping SAVE_VERSION is
// the act that closes these doors. Live keys are spread after the bag, so a tombstoned value never shadows one.
const TOMBSTONE_SLICES = ['progression', 'game_state'] as const;

/** An object that is not an array or null: the shape of every save slice and record read here and in game/ember.js. */
export const isPlainObject = (v: unknown): v is Bag => !!v && typeof v === 'object' && !Array.isArray(v);

// The placement-count quests no longer offered (DECISIONS 2026-10-28 W1-H item 10), with the rewards their QUEST_LIST
// rows paid on a claim. A save's active entry for one is held in the tombstone like an unknown key, so a rollback finds
// its progress where it was. One the save holds completed and unclaimed is paid on load (`migrateRetired`) and becomes
// claimed, as the claim the player could no longer make would have left it.
export const RETIRED_QUESTS: Readonly<Record<string, QuestDef>> = Object.freeze({
  builder: Object.freeze({ id: 'builder', title: 'Builder', xpReward: 50, itemReward: Object.freeze({ item: 'wood', count: 24 }) }),
  architect: Object.freeze({ id: 'architect', title: 'Architect', xpReward: 150 }),
  world_builder: Object.freeze({ id: 'world_builder', title: 'World Builder', xpReward: 400 }),
  // The first kill is the quest spine's gate beat, which pays its own reward; a counter quest beside it paid the same
  // kill twice. A save that claimed it starts the spine at the Forge (night/questSpine.js sanitizeSpine).
  first_blood: Object.freeze({ id: 'first_blood', title: 'First Blood', xpReward: 30 }),
  // Breaking thirty blocks was a chore: the caves' own quest is in its place (quests/list.ts ore_heart).
  miner: Object.freeze({ id: 'miner', title: 'Miner', xpReward: 60, itemReward: Object.freeze({ item: 'Iron Helmet', count: 1 }) }),
});
export const RETIRED_QUEST_IDS = new Set(Object.keys(RETIRED_QUESTS));
const isRetiredQuest = (q: unknown): q is Quest => isPlainObject(q) && typeof q.id === 'string' && RETIRED_QUEST_IDS.has(q.id);

/**
 * `questState` with the retired quests taken out of its active list, and the ids in `claimedIds` (paid on this load)
 * added to its claimed set: what the quest hook is seeded from. Pure.
 */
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

// THE MIGRATION RECORD. The tombstone writes a retired key back on every save, so a migration that reads one would run
// again on every load. Each migration has a name, and a save lists the names it has run (top-level `migrated`). The list
// is read whatever the save's version, and every migration reads the save itself rather than the tombstone: bumping
// SAVE_VERSION stops carrying held keys, but must neither re-run a migration nor skip one that a pre-bump save is owed.
const questMigration = (def: QuestDef): Migration => ({
  name: `quests.${def.id}`,
  run(saveData) {
    const quests: unknown[] = Array.isArray(saveData?.questState?.quests) ? saveData.questState.quests : [];
    const q = quests.filter(isPlainObject).find((e) => e.id === def.id);
    if (!q || !q.completed || q.claimed) return null;
    return { reward: questRewards(def), claimQuestId: def.id, title: def.title };
  },
});
// THE CUT'S TALENT REFUND (DECISIONS 2026-10-28 W1-H item 6). A level paid five attribute points and one talent point;
// now it pays the talent point alone and the level supplies the stats. A save whose progression holds `attributes` was
// written before the Cut (no later build writes the key; the tombstone only carries it back), so it is owed:
//   - floor(P / ATTRIBUTE_POINTS_PER_TALENT) talent points, P being its unspent attribute points plus every point it
//     allocated (strength, agility and intellect above their base, armour above 0), and
//   - every talent rank it holds back as a point, because each tree's nodes changed meaning (a free respec).
export const ATTRIBUTE_POINTS_PER_TALENT = 5;
const PRE_CUT_ATTRIBUTE_BASE = Object.freeze({ strength: 10, agility: 10, intellect: 10, armor: 0 });

/** The attribute points a pre-Cut `attributes` record holds, spent and unspent; a non-finite or negative field adds 0. */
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

/** The name the Cut's talent refund is recorded under. A store that has loaded nothing starts with it recorded too. */
export const TALENT_CUT = 'talents.cut';

/** The talents a save's `progression` holds and its points unspent, after the Cut's refund where it is owed one. */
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
    // A save with no `attributes` holds a post-Cut build and is owed nothing, and is recorded all the same: a build from
    // before the Cut writes `attributes` into every save it touches, so after a rollback the record is the only thing
    // that keeps the next load here from respeccing the player's post-Cut choices.
    if (!isPlainObject(prog) || !isPlainObject(prog.attributes)) return {};
    return { talentPoints: Math.floor(attributePointsHeld(prog.attributes) / ATTRIBUTE_POINTS_PER_TALENT), respec: true };
  },
});

// THE RESUME WIPE'S DRAGON (DECISIONS 2026-10-31 item 250). In the builds deployed from 2026-10-28T10:41:29Z to
// 2026-10-31T07:09:42Z the context-loss resume loaded its world after the dragon hook had mounted, and the hook wrote its
// mount-time encounter over the loaded one: health 700 (those builds' initial bossHealth), inactive, not defeated, with
// the tier and the kill night left as loaded. A tier of 1 or more is written only by a kill, and a return wakes at its
// tier's maximum (1050 and up), so that shape on a tier of 1 or more is the wipe of a slain dragon (or of a return fight
// it reset), and it loads slain, its return due as the kill set it. A slot created after the window cannot hold the wipe.
// The literals are the window's facts, not the current tuning.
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

/**
 * What loading `saveData` owes for retired keys whose migration it has not run, and the record once paid. Pure.
 * `talentPoints` and `respec` are the Cut's talent refund (above): points to add, and whether every held rank comes back.
 * `bossState` is the resume wipe's repair (above): the encounter to load in place of the save's, or null.
 */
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

// The quest spine (night/questSpine.js) rides in the quest log's record as `spine`. The store holds it apart from the log
// the quest hook mirrors, so it joins here; a world with no spine record writes the log as it was.
const withSpine = (questState: Bag | null, spine: QuestSpine | null | undefined): (Bag & { spine?: QuestSpine }) | null => (spine ? { ...questState, spine } : questState);

// Inventory keys no build spends any more: the crystal currency and the wand it bought (DECISIONS 2026-10-28 W1-H item
// 6), the pickaxe, a weapon below the sword every profile holds, whose line the Forge's blades replace (2026-10-29
// item 66), and the five foods, whose use was to fill the hunger meter that left the game (2026-10-29 item 72). They
// leave every live container on load, each bag of the inventory and each chest, so nothing shows a dead item and no
// chest can hand one back to the bag, and ride the tombstone back into the same container in the save, for one
// SAVE_VERSION like the progression keys.
export const RETIRED_INVENTORY_KEYS: readonly string[] = Object.freeze([
  'crystals', 'wand', 'pickaxe',
  'Raw Porkchop', 'Raw Beef', 'Cooked Porkchop', 'Cooked Beef', 'Rotten Flesh',
  // No path gave either scroll and no effect read one (TRIAGE:item-economy-after-the-cut).
  'Damage Scroll', 'Shield Scroll',
  // The first worlds' bags had some, and for two days a boulder of a reef paid one beside its stone. Set down it was never seen.
  'water',
]);

/**
 * `equipment` with a retired pickaxe in hand replaced by the sword, the first blade of the Forge's line (damage 8 to 10,
 * so no hand gets weaker); the same object when the hand holds anything else. Pure.
 */
export function liveEquipment(equipment: GameState['equipment']): GameState['equipment'] {
  // A save's hand may name what is gone.
  return isPlainObject(equipment) && (equipment.weapon as string | null) === 'pickaxe' ? { ...equipment, weapon: 'sword' } : equipment;
}

const holdsRetired = (items: unknown): items is Items => isPlainObject(items) && RETIRED_INVENTORY_KEYS.some((k) => Object.prototype.hasOwnProperty.call(items, k));
const withoutRetired = (items: Items): Items => Object.fromEntries(Object.entries(items).filter(([k]) => !RETIRED_INVENTORY_KEYS.includes(k)));
const onlyRetired = (items: Items): Items => Object.fromEntries(Object.entries(items).filter(([k]) => RETIRED_INVENTORY_KEYS.includes(k)));
const chestEntries = (chests: unknown): [string, Chest][] => (Array.isArray(chests) ? chests.filter((e) => Array.isArray(e) && e.length === 2) : []);

/** `inventory` with the retired keys taken out of every bag (the same object when it holds none). Pure. */
export function liveInventory(inventory: GameState['inventory']): GameState['inventory'] {
  if (!isPlainObject(inventory) || !Object.values(inventory).some(holdsRetired)) return inventory;
  return Object.fromEntries(Object.entries(inventory).map(([bag, items]) => [bag, holdsRetired(items) ? withoutRetired(items) : items])) as GameState['inventory'];
}

/**
 * The block edits of a save that name a cell: its [key, block] pairs whose key is `x_y_z`. A save comes from
 * localStorage and may hold anything, and a key the terrain worker's message cannot split (store
 * loadModificationsMessage) throws when Terrain mounts, outside the boot's guard, so every reload of the tab would boot
 * into the same throw. What each cell holds is taken as it was saved, but for a hole dug through the world's last layer, which closes,
 * and water set down as a block (9), which nobody saw and nothing else could be put in the place of.
 */
export function liveBlocks(blocks: unknown): [string, number][] {
  return Array.isArray(blocks) ? blocks.filter((e) => Array.isArray(e) && e.length === 2 && cellKeyParts(e[0]) !== null && e[1] !== 9 && !(e[1] === 0 && e[0].includes('_0_'))) : [];
}

// A shrine's key: its chunk's integer cx_cz (world/shrines.js landmarkAt, the same place in every world).
const SHRINE_KEY = /^-?\d+_-?\d+$/;
const shrineKeys = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((k) => typeof k === 'string' && SHRINE_KEY.test(k)))] : []);

/**
 * A save's shrine record: the shrines its world has reached, the shrines whose reward chest has been opened and the
 * shrines relit (W3-B), each a list of chunk keys. A save from before the record, or one holding anything else, has
 * reached none and lit none. Pure.
 */
export function liveShrines(saved: unknown) {
  const shrines = isPlainObject(saved) ? saved : null;
  return { reached: shrineKeys(shrines?.reached), rewarded: shrineKeys(shrines?.rewarded), lit: shrineKeys(shrines?.lit) };
}

/**
 * A save's missions: each mission's own record by its id, as saved, for missions/ to make safe when it reads one. A save
 * from before them has begun none. Pure.
 */
export function liveMissions(missions: unknown): GameState['missions'] {
  return isPlainObject(missions) ? Object.fromEntries(Object.entries(missions).filter((e): e is [string, Bag] => isPlainObject(e[1]))) : {};
}

/**
 * A save's chest entries ([coords, chest]) with the retired keys taken out of each chest's inventory. An entry that is
 * no pair, or chests that are no list, are dropped, as liveBlocks drops its: a hand-edited blob threw in the load's
 * reducer (the deep audit's ultra-state-saves-input-2). Pure.
 */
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

/**
 * What `saveData` holds that this build does not write:
 * `inventory` maps a bag to its retired keys and `chests` maps a chest's coords to its own. A retired quest in
 * `paidQuestIds` is not held, since this load has claimed it. Pure.
 */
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

/**
 * The store keys a save records: exactly the keys buildSaveData reads,
 * the boss fight's through serializeBossState and the loaded save's own carry, `_tombstone`, among them. A change to
 * any of them schedules an autosave (game/autosave.js).
 */
export const PERSISTED_KEYS = Object.freeze([
  '_tombstone', 'worldBlocks', 'chests', 'inventory', 'questState',
  'level', 'currentXP', 'totalXP', 'equipment', 'relicTiers', 'crates', 'sureCrates', 'weaponTemper', 'wonders', 'cratesOut', 'bloodTally', 'sevenHeld', 'skinHeld', 'trophies', 'roadPaid', 'binds', 'runeBook', 'coins', 'flasks', 'fellTo',
  'nightCount', 'lastRewardedNight', 'ember', 'emberBuildDay', 'squad', 'home', 'fieldGuide', 'pup',
  'worldSeed', 'landKept', 'ringAt', 'cavesShut', 'landSeen', 'landMark', 'selectedBlock', 'activeSpell', 'isDay', 'gameTime', 'gameWon', 'hearthLit', 'hearthFlame', 'fireOutOn', 'siege', 'lords', 'dark', 'vigil', 'sentNight', 'reachedShrines', 'rewardedShrines', 'firstChestOpened', 'litShrines',
  'questSpine', 'missions', 'travelGear', 'fishBook', 'ship',
  'bossActive', 'bossHealth', 'bossDefeated', 'bossTier', 'bossKillNight', 'dragonCalled',
  'playerHealth', 'maxHealth', 'mana', 'maxMana',
] as const);
/** What buildSaveData may read: a field not listed above would be saved and never cause a save. */
type Persisted = Partial<Pick<GameState, (typeof PERSISTED_KEYS)[number]>>;

// A vital as a save records it: the value when it is below the maximum, and nothing at full, so a load stands a player
// saved at full at the maximum it derives (a new world's placeholder 100 is not a wound of a level-1 maximum of 150).
const wound = (v: number | undefined, max: number | undefined) => (v !== undefined && max !== undefined && Number.isFinite(v) && v < max ? v : undefined);

/**
 * A vital as a load restores it: the save's, under the maximum the load derives, or that maximum when the save holds
 * none, or nothing a living player can have (`min` is the least a living player holds: health above 0, mana from 0).
 * A refresh is then no heal (DECISIONS 2026-10-31 item 330). Pure.
 */
export const loadedVital = (v: unknown, max: number, min: number) => (typeof v === 'number' && Number.isFinite(v) && v >= min ? Math.min(v, max) : max);

/**
 * Where a save stands the player when it is loaded: the centre of the BASE capsule over the body's lower end (a load
 * restores the base shape, and a form's capsule is centred lower or higher: the comet's 0.18 m under the base's stood the
 * loaded capsule 0.13 m into the floor). Never the store's playerPosition, which is the camera (0.67 m up at the eye)
 * rounded to whole metres (systems/PositionTracker.jsx): loaded as the body's centre, it stood the player up to half a
 * metre into a wall they had stood beside, or with the head in the ceiling of a two-high tunnel
 * (tests/integration/chaos-play-loads.test.jsx). That is the fallback only with no body.
 * While a load's spot is pending (`resumeSpawn`, until the Player places the body there), the save keeps that spot: the
 * body is in the sky freeze over the origin until the world is built, then held, and a save then wrote the freeze over
 * the place the world was saved at.
 */
export function savePosition(state: Pick<GameState, 'playerRigidBodyRef' | 'playerPosition' | 'resumeSpawn'>): SavedSpot {
  const r = state.resumeSpawn;
  if (r && [r.x, r.y, r.z].every(Number.isFinite)) return { ...r };
  const rb = state.playerRigidBodyRef && state.playerRigidBodyRef.current;
  const t = rb && rb.translation ? rb.translation() : null;
  if (!t) return state.playerPosition;
  const c = rb && typeof rb.collider === 'function' ? rb.collider(0) : null;
  const lift = c ? BASE_CAPSULE.halfHeight + BASE_CAPSULE.radius - c.halfHeight() - c.radius() : 0;
  return { x: t.x, y: t.y + lift, z: t.z, ...(deeds.firm && { stood: true }) };
}

/** The bag as a save records it: a crate or a drop that lies in the world is the player's already. */
function withWhatLies({ inventory, cratesOut = 0 }: Persisted, items: Lying['items'] = []) {
  if (!inventory || (!(cratesOut > 0) && !items.length)) return inventory;
  const blocks: GameState['inventory']['blocks'] = { ...inventory.blocks };
  if (cratesOut > 0) blocks[CRATE] = (blocks[CRATE] || 0) + cratesOut;
  for (const item of items) blocks[item] = (blocks[item] || 0) + 1;
  return { ...inventory, blocks };
}

/** `lying`: what lies about and is not in the bag yet (ecs/lying.ts), where the page that saves has a world. */
export function buildSaveData(state: Persisted, { position, lying }: { position?: SavedSpot; lying?: Lying } = {}) {
  const tomb: Tombstone = state._tombstone ?? {};
  return {
    version: SAVE_VERSION,
    built: builtAt(), // by which game, for an older one to see (game/newerSave.ts)
    migrated: Array.isArray(tomb.migrated) ? [...tomb.migrated] : [],
    save_name: `Save_${new Date().toISOString().slice(0, 19)}`, // nobody reads it, and a date in a language took a quarter of a second of the first visit
    world_data: { blocks: mapEntries(state.worldBlocks) },
    chests: withHeldChests(mapEntries(state.chests), tomb.chests),
    player_data: {
      position: position || { x: 0, y: 18, z: 0 },
      inventory: withHeldInventory(withWhatLies(state, lying?.items), tomb.inventory),
      health: wound(state.playerHealth, state.maxHealth),
      mana: wound(state.mana, state.maxMana),
      // `stats` DELETED 2026-08-11: setPlayerStats had zero callers, so this wrote four zeros into every
      // save. The real counters ride in questState. Old saves keep the key; nothing reads it, and
      // migrateSaveData does not need to strip it -- an ignored extra key costs nothing.
    },
    // S2a: quest progress + achievements mirror (the gameplay hook keeps Sets in
    // working state and mirrors them to arrays here, so this is already JSON-safe).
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
      // `attributes` and `spellLevels` are not written: stats and spell tiers derive from the level (DECISIONS
      // 2026-10-28 W1-H item 6). A save that holds them keeps them in the tombstone for one SAVE_VERSION.
      equipment: state.equipment,
      // The tier Mara's Forge tempered each relic to (game/relics.js).
      relicTiers: state.relicTiers,
      // The crates opened and the run since each guarantee (game/crates.js), and how far each giant is tempered.
      crates: state.crates,
      // What the crates in the bag are sure to hold (game/crates.ts Sure), with those that lie in the world: they are in the bag too, above. Not in
      // `crates`, so that a build from before it carries it back (the tombstone).
      sureCrates: [...state.sureCrates ?? [], ...lying?.sure ?? []].slice(0, SURE_MOST),
      weaponTemper: state.weaponTemper,
      // The wonders found, and those in each weapon (game/wonders.ts).
      wonders: state.wonders,
      bloodTally: state.bloodTally,
      // The day of the seven's last rescue, once a day for each player (missions/secrets/stands.ts), and of the Second Skin's.
      sevenHeld: state.sevenHeld,
      skinHeld: state.skinHeld,
      // Whose each piece of the lords' suits was (game/sets.ts).
      trophies: state.trophies,
      // The lanterns of today's road this player has lit (missions/lanterns/run.ts).
      roadPaid: state.roadPaid,
      // The binding and its places, as the version before keeps them: talents, with none left to spend.
      talentPoints: 0,
      unlockedTalents: asTalents(state.binds ?? 0),
      // The runes, the Heart and the choices still to make (powers/book.ts).
      runeBook: state.runeBook,
      coins: lying?.coins ? (state.coins ?? 0) + lying.coins : state.coins,
      // The experience that hung about in wisps: a load pays it, since it may bring a level (store/save.ts).
      lyingXP: lying?.xp || undefined,
      // The flasks still full, and how often each great one has beaten them (game/flasks.ts).
      flasks: state.flasks,
      fellTo: state.fellTo,
      // Siege progression: nightCount drives siege intensity AND dawn-reward scaling;
      // lastRewardedNight is the once-per-night reward guard. Both must persist so the
      // "harder every night" loop + its reward guard survive a reload (the coins it
      // grants already persist above — these keep the producer durable too).
      nightCount: state.nightCount,
      lastRewardedNight: state.lastRewardedNight,
      // The one Aspect meter and the day's building allowance it has used (game/ember.js). The four banks it replaced
      // are not written: a save that holds them keeps them in the tombstone, and loading it sums them into `ember`.
      ember: state.ember,
      emberBuildDay: state.emberBuildDay,
      // The bound squad's roster (game/squadRoster.js): the types, never the positions; it comes back at the player.
      squad: state.squad,
      // And those who stay in the village (game/homeRoster.ts).
      home: state.home,
      // The creatures this world has seen and bound (game/fieldGuide.js).
      fieldGuide: state.fieldGuide,
      // The storm pup and what the player called it (pets/pup.ts).
      pup: state.pup,
    },
    game_state: {
      ...tomb.game_state,
      // The world's terrain seed. In game_state so a build that does not know the field carries it back (the tombstone).
      worldSeed: resolveWorldSeed(state.worldSeed),
      landKept: state.landKept,
      landAsked: true, // whether an old world was carved rightly was settled as it was loaded (world/worldMint.ts)
      springsAsked: true, // and whether it has warm springs
      ringAt: state.ringAt,
      cavesShut: state.cavesShut,
      // What of it the player has seen, and their mark on its map (game/seenLand.ts).
      landSeen: state.landSeen || undefined,
      landMark: state.landMark ?? undefined,
      selectedBlock: state.selectedBlock,
      activeSpell: state.activeSpell,
      isDay: state.isDay,
      gameTime: state.gameTime,
      // `achievements` DELETED 2026-08-11: setAchievements had zero callers and the array zero readers,
      // so this wrote an empty list into every save. the quest log's achievements ride in questState.
      gameWon: state.gameWon, // S9c: the win-state survives a reload
      // Whether the Hearth has been kindled (W3-A). A save from before the field loads it lit (store loadWorldData).
      hearthLit: state.hearthLit,
      // What the night's marchers have left of its flame: a siege goes on where a reload cut it, and so does the fire it was at.
      hearthFlame: state.hearthFlame,
      fireOutOn: state.fireOutOn || undefined,
      // How far tonight's siege had come (game/cutSiege.ts).
      siege: keptSiege(state.siege),
      // The lords of the dark (night/lords/rules.ts Book): who comes tonight, and whose stones stand by the fire. The night's chunk checks it.
      lords: state.lords ?? undefined,
      // The night is held here by friends round one fire (game/vigil.ts); absent in a world that tells the story.
      vigil: kept(state.vigil),
      sentNight: state.sentNight || undefined,
      // How deep the dark goes, and how deep it may (game/dark.ts).
      dark: state.dark,
      // The frontier shrines this world has reached, and those whose reward chest has been opened (drops/useTreasureChests.ts).
      shrines: { reached: state.reachedShrines, rewarded: state.rewardedShrines, lit: state.litShrines },
      firstChestOpened: state.firstChestOpened,
      // Each mission's record (missions/): its puzzles, and the power it gave.
      missions: state.missions,
      // Where the ship was left (ship/ship.ts checks it when it reads it).
      ship: state.ship ?? undefined, // a save from before she was ever sailed stays as it was
      // A-bis B2g: the boss FIGHT survives a reload too, not just the win. gameWon alone only stopped a
      // slain dragon respawning; a fight in progress was hook-local React state, so a refresh at 5% HP
      // restored the dragon to all 700. Phase is not stored — it re-derives from health on load.
      bossState: serializeBossState(state),
    },
  };
}

/**
 * The save of a player who is dead: the world as a rise leaves it (HUD.jsx: respawn, then the quest system's onPlayerDeath). It stands them
 * where they would rise (`at`, player/place.ts wakesAt), or with none at home, as a save with no position does; no health or mana, which a
 * load reads as full; and the death counted in the quest stats. Without it a refresh on the death screen resumes the player alive where
 * they fell.
 */
export function asRespawned(saveData: SaveData, at: SavedSpot | null = null) {
  const { position: _fell, health: _hp, mana: _mana, ...player } = saveData.player_data || {};
  const qs = saveData.questState;
  const stats = isPlainObject(qs) && isPlainObject(qs.stats) ? qs.stats : null;
  return {
    ...saveData,
    player_data: at ? { ...player, position: at } : player,
    questState: stats ? { ...qs, stats: { ...stats, deaths: (Number(stats.deaths) || 0) + 1 } } : qs,
  };
}

/** Forward-compat: normalize legacy inventory keys; tolerate versionless/progression-less saves. */
export function migrateSaveData(saveData: Stored): Stored {
  if (!saveData || typeof saveData !== 'object') return saveData;
  const out = { ...saveData };
  if (out.player_data?.inventory) {
    out.player_data = { ...out.player_data, inventory: normalizeInventoryKeys(out.player_data.inventory) };
  }
  return out;
}
