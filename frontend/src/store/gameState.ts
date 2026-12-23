/**
 * What useGameStore holds. Most of it is read off the store's own first state, so a new field needs nothing here. `Filled` is
 * for what that state cannot say: a field that starts null, empty or as a bare list, and what it holds afterwards. Give yours
 * a line there and every reader of it is checked, in JavaScript too.
 */
import type { Book as RuneBook } from '../powers/book.ts';
import type { Heart, Place as RunePlace, Rune } from '../powers/runes.ts';
import type { ComponentType, RefObject } from 'react';
import type { Camera, Object3D } from 'three';
import type { EntityId, Mob } from '../ecs/entity.ts';
import type { EliteRank } from '../game/eliteRank.ts';
import type { Place, Point, Triple } from '../types/place.ts';
import type { PlaySpatial } from '../audio/voiceNames.ts';
import type { RapierRigidBody } from '@react-three/rapier';
import type { SpellId } from '../game/spells.ts';
import type { Ranks, TalentId } from '../game/talentTree.ts';
import type { Journal } from '../QuestSystem.tsx';
import type { StoreApi, UseBoundStore } from 'zustand';
import type { Tally } from '../game/bloodTally.ts';
import type { BuildMode } from '../game/buildFootprint.ts';
import type { Crates } from '../game/crates.ts';
import type { LootDrop } from '../ecs/entity.ts';
import type { RelicName, RiftPowers } from '../game/relics.ts';
import type { ArrowShot } from '../game/enemyProjectiles.ts';
import type { NeighbourRole } from '../world/hubLayout.ts';
import type { LandWorker } from '../world/landMessages.ts';
import type { Tombstone } from '../game/saveSchema.ts';
import type { WorldSave } from '../game/worldSaves.ts';
import type { DamageKind, DamageSource } from '../GameMethods.ts';
import type { Duel } from '../net/duel.ts';
import type { Fight } from '../missions/giant/moves.ts';
import type { Pup } from '../pets/pup.ts';
import type { CallStone } from '../missions/rematch.ts';
import type { SpawnSource } from '../systems/spawnMob.ts';
import type { Book } from '../fishing/book.ts';
import type { CatchId } from '../fishing/fish.ts';
import type { GiantName, Rarity, WeaponName } from '../game/weapons.ts';
import type { BagKey, BlockKey, ItemName } from '../data/items.ts';
import type { Gear } from '../travel/gear.ts';
import type { Tier } from '../render/tierGovernor.ts';
import type { LookoutWord } from '../travel/lookout.ts';
import type { firstState } from './useGameStore.jsx';
import type { Line } from '../i18n/i18n.ts';
import type { Giver } from '../night/questSpine.ts';
import type { Teller } from '../missions/secrets/tales.ts';
import type { IconName } from '../ui/primitives/Icon.tsx';

export type Element = 'fire' | 'ice' | 'lightning' | 'arcane';
export type Slot = 'head' | 'chest' | 'boots' | 'weapon' | 'offhand' | 'relic';
/** 'x_z', the chunk a shrine stands in (world/shrines.js). */
export type ShrineKey = string;

/** What a notice is, for its colour and its glyph (QuestSystem.jsx NOTIF_STATUS, ui/CombatLog.jsx). */
export const NOTICE_KINDS = ['info', 'success', 'warn', 'warning', 'danger', 'quest', 'reward', 'achievement', 'loot'] as const;
export type NoticeKind = (typeof NOTICE_KINDS)[number];
/** What stands in a notice's `{braces}`: a word or a number, a name by its own line (`or` where its words have not come), or a
 *  list of them (ui/notifications.ts says them in the language shown). */
export type NoticeVar = string | number | { readonly key: Line; readonly vars?: NoticeVars; readonly or?: string } | readonly NoticeVar[];
export interface NoticeVars { readonly [brace: string]: NoticeVar | undefined }
export interface NoticeOptions {
  /** What the words need: `{ title }`, `{ n }`. */
  vars?: NoticeVars;
  /** Show it even where the same one is still on screen. */
  each?: boolean;
  /** One of the dragon's own calls, which a single line shows first. */
  boss?: boolean;
  /** What it is a repeat of, where that is not its words. */
  key?: string;
}
/** A dictionary key or plain words, as a toast: a word written out where it is raised has to be a key. */
export type AddNotification = <K extends string>(message: string extends K ? K : K extends Line ? K : Line, kind?: NoticeKind, options?: NoticeOptions) => void;

/** The input a press or a release came from: only the one that pressed can release. */
export type PressSource = 'mouse' | 'touch' | 'key';
export type Verb = 'attack' | 'cast' | 'mine' | 'place' | 'interact';
/** What a press came to: a verb, the ship's gun with her wheel in hand, or the rod with a line in the water. */
export type Pressed = Verb | 'none' | 'ship' | 'fish' | 'guard';

export interface SpawnOptions {
  /** Makes it a game spawn, held to the budget and written in the log. */
  source?: SpawnSource;
  group?: string | number | null;
  /** Merged onto the mob before it enters the world. */
  tag?: Record<string, unknown>;
  onAdd?: (mob: Mob) => void;
  creatureOnly?: boolean;
}
export interface GroupOptions {
  source: SpawnSource;
  /** At most this many members this tick, and never more than the crowd's cap leaves. */
  tickLeft?: number;
  capFree?: number;
}

export interface Siege {
  night: number;
  bearings: number[];
  halfAngles: number[];
  wave: number;
  captainId: number | null;
  /** The night's idea (night/siegeDirector.ts NIGHTS), whether a blood moon brought it, its count of waves, and how many of
   *  those placed still stand. */
  theme: string;
  blood: boolean;
  waves: number;
  alive: number;
  /** Everyone placed so far, whom each is after, and where each stood up. */
  members: { id: number; wave: number; role: 'wave' | 'lord' | 'captain'; hunts: boolean; x: number; z: number }[];
  /** Till dawn: the night's monsters are its own, and no other comes. */
  placing: boolean;
  /** Its captain fell: the rest flee and the night is won. */
  broken?: boolean;
}
export interface ShrineHold {
  key: ShrineKey;
  x: number;
  y: number | null;
  z: number;
  startedAt: number;
  durationMs: number;
  outsideSince: number | null;
}
export interface QuestSpine { index: number; accepted: boolean; done: boolean }
/** Where the story sends the player: to one of the Hearth's people, the nearest shrine or the dragon. */
export type SpinePlace = { villager: Giver; shrine?: undefined; dragon?: undefined } | { shrine: true; villager?: undefined; dragon?: undefined } | { dragon: true; villager?: undefined; shrine?: undefined };
export interface AbilityCooldown { ready: boolean; remaining: number; duration: number }
/** How many of each a bag or a chest holds. */
export type Counts = Partial<Record<BagKey, number>>;
export interface Chest { inventory: Counts; name?: string }
export interface Ally { type: string; wins?: number }

type Published<F extends (...args: any[]) => unknown> = F | null;

/** The player's body: moved by the game and not by Rapier, so a shove goes into its own velocity (Components.jsx). */
export type PlayerBody = RapierRigidBody & { applyImpulse(shove: Point): void };

interface Filled {
  // The world's slot, and what the page that loaded it says of it
  _sessionWorldId: string | null;
  _slotSavedAt: string | null;
  /** What the loaded save held that this build does not write (game/saveSchema.ts). */
  _tombstone: Tombstone;
  _bootAttempt: string | null;
  _bootNotices: Parameters<AddNotification>[];
  slotConflict: { id: string } | null;
  titleNotice: Line | null;
  continueWorld: { id: string | null; name: string | null; level: number; savedAt: string | null } | null;
  bootHeld: { id: string; name: string | null; reason: 'stopped' | 'unreadable' } | null;
  resumeSpawn: Point | null;

  // The ground
  terrainWorker: LandWorker | null;
  worldBlocks: Map<string, number>;
  /** The loaded chunks' keys, 'x_z'. */
  getGeneratedChunks: Published<() => Set<string>>;
  /** The top of the column, whatever it is of; null before its chunk has a collider. */
  getMobGroundLevel: Published<(x: number, z: number) => number | null>;
  /** The floor under a mover whose feet are at `feet`: Infinity where the column is a wall to it, null with no ground yet. */
  getMobFloor: Published<(x: number, z: number, feet: number, clearance?: number, reach?: number) => number | null>;
  /** A number that goes up whenever any of that ground changes: a chunk lands or goes, a cell is placed (world/groundIndex.js rev). */
  getGroundRev: Published<() => number>;
  /** The loaded chunks by key, for the debug overlay. */
  debugChunks: Record<string, unknown> | null;

  // The player
  playerRigidBodyRef: RefObject<PlayerBody | null> | null;
  playerVisualAnchorRef: RefObject<Object3D | null> | null;
  /** The player's eye is under the sea or a river. */
  submerged: boolean;
  beastGroupRef: RefObject<Object3D | null> | null;
  gameCamera: Camera | null;
  requestPointerLock: Published<() => void>;
  isPlayerInvincible: Published<() => boolean>;
  /** `by` 'use': the hand's own button on a touch screen, which never casts (input/verbRouter.ts routeUse). */
  performVerb: Published<(button: 0 | 2, by?: PressSource | 'use') => Pressed | undefined>;
  pressPrimary: Published<(button: 0 | 2, source: PressSource, at?: number) => Pressed | undefined>;
  releasePrimary: Published<(source: PressSource, at?: number) => void>;
  targetEntity: { id: number; type: string; npcName?: string; nameKey?: Line; role?: string; health: number; maxHealth: number; isAlly: boolean; elite: EliteRank | null } | null;
  /** The last hit taken: where it came from, as an angle to the view, and when. */
  lastHitDir: { angle: number | null; t: number } | null;
  lastHurtAt: number | null;
  damageLockouts: Record<string, number>;

  // What they carry and have learnt
  equipment: Record<Slot, ItemName | null>;
  relicTiers: Partial<Record<RelicName, number>>;
  crates: Crates;
  /** How far each giant weapon is tempered. */
  weaponTemper: Partial<Record<GiantName, number>>;
  inventory: { blocks: Counts; tools: Counts; magic: Counts };
  selectedBlock: BlockKey;
  buildingMode: BuildMode;
  /** Ranks taken, by talent (game/talentTree.js). */
  unlockedTalents: Ranks;
  runeBook: RuneBook;
  wearRune?: (place: RunePlace, rune: Rune | null) => void;
  wearHeart?: (heart: Heart) => void;
  offerRunes?: () => void;
  takeRune?: (rune: Rune) => void;
  gainRune?: (rune: Rune, tiers?: number) => void;
  activeBeastForm: Element | null;
  heldPhantom: { color: string } | null;
  abilityCooldowns: { grab: AbilityCooldown | null; snare: AbilityCooldown | null; roar: AbilityCooldown | null; imbue: AbilityCooldown | null; dodge: AbilityCooldown };
  squad: Ally[];
  /** The storm pup, or null before its mission gave it. */
  pup: Pup | null;
  chests: Map<string, Chest>;
  /** The open chest's key in `chests`, 'x_y_z'. */
  activeChestCoords: string | null;
  selectedVillager: { id: EntityId; type: string; role?: NeighbourRole; npcName?: string; position: Triple } | null;
  /** The treasure in the wild, shut (QuestSystem.jsx); `resolved` once the ground under it was known. */
  treasureChestsList: { id: number; position: Triple; opened?: boolean; resolved?: boolean; shrine?: boolean; shrineKey?: ShrineKey }[];
  openNearbyChest: Published<() => unknown>;

  // Quests, shrines and missions
  /** Rounds beside the vitals (ui/hud/Vitals.tsx). */
  powers: { id: string; icon: IconName; label: string }[];
  /** The Journal as it is saved (QuestSystem.jsx). */
  questState: Partial<Journal> | null;
  questSpine: QuestSpine | null;
  spineCard: { mode: 'offer' | 'taken' | 'done' | 'wait'; index: number; who?: string; at: number; /** A village story's teller, in place of a beat (missions/secrets/tales.ts). */ tale?: Teller } | null;
  /** What the story has to say when the player talks to `who`: it took the talk, it only reminds, or it has nothing. */
  spineTalk: Published<(role: NeighbourRole | undefined, who: string) => 'took' | 'wait' | null>;
  spineViews: { Card: ComponentType; Objective: ComponentType; open(spine: QuestSpine | null): boolean; target(spine: QuestSpine | null): SpinePlace | null } | null;
  reachedShrines: ShrineKey[];
  rewardedShrines: ShrineKey[];
  litShrines: ShrineKey[];
  shrineHold: ShrineHold | null;
  holdShrine: Published<() => unknown>;
  holdViews: { Ring: ComponentType; Bar: ComponentType } | null;
  /** Each mission's own record, by its id; the mission makes it safe where it reads it. */
  missions: Record<string, Record<string, any> | undefined>;
  /** What this player has found or won to travel with, and the powers they hold in any world. */
  travelGear: Gear;
  /** Where the great ring stands in this world (world/ringSpot.ts). */
  ringAt: import('../world/ringSpot.ts').RingSpot;
  missionHere: string | null;
  /** `vars` fill the numbers in its words. */
  missionCard: { id: Line; at: number; title?: Line; text?: Line; over?: Line; vars?: Record<string, string | number>; grand?: boolean } | null;
  missionShot: import('../missions/shot.ts').MissionShot | null;
  /** What a new player's first fight asks of them now, a dictionary key (night/firstFight.ts). */
  coach: Line | null;
  /** The places the missions have mended (missions/mend/mend.ts): where a fall rises. Worked out from the missions' records, never saved. */
  havens: readonly { x: number; y: number; z: number }[];
  riftPowers: RiftPowers | null;
  /** Three powers stand before the player: the hands are out of the way. */
  riftChoosing: boolean;
  /** The place the player is on their way to between mended places (missions/mend/ring.ts), its name and since when. */
  journey: { to: Line; at: number } | null;
  /** The stone the player stands by that calls a fallen boss back (missions/rematch.ts). */
  callStone: CallStone | null;
  missionViews: { Card: ComponentType; Journey: ComponentType; Objective: ComponentType; Scene: ComponentType; Rift: ComponentType; Giant: ComponentType; SeaMap: ComponentType; open(state: GameState): boolean } | null;

  /** The friendly battle, or null. */
  duel: Duel | null;
  /** The giant's fight as it goes (missions/giant/moves.ts), null while it sleeps. */
  giantFight: Fight | null;

  /** What they are told about the kite now. */
  travelHint: LookoutWord | null;

  // Fishing (fishing/fishing.js): the player's catches, and what its chunk shows
  fishBook: Book;
  /** What came up, while its card shows: `coins` what it paid, `cm` 0 for what has no length. */
  fishCard: { id: CatchId; rarity: Rarity; cm: number; coins: number; first: boolean; record: boolean; flotsam: boolean } | null;
  fishViews: Record<'Air' | 'View' | 'Card' | 'Gauge', ComponentType> | null;

  // The player's ship (ship/ship.ts)
  ship: { x: number; z: number; yaw: number } | null;
  /** Who has her wheel: a player's id (net/players.ts), -1 for nobody. */
  helm: number;
  shipState: 'wheel' | 'near' | 'board' | 'join' | 'bell' | 'call' | null;
  shipViews: { Hud: ComponentType; Scene: ComponentType } | null;

  // The night
  siege: Siege | null;
  lastNightfall: { night: number; gameTime: number } | null;
  dawnRush: { night: number; startedAt: number } | null;
  kindleHearth: Published<() => unknown>;
  relightHearth: Published<() => unknown>;
  /** What the player has won from the blood moon that is up. */
  bloodTally: Tally;
  /** Its count on the HUD, and its coins and a lord's crate in the world (night/bloodViews.tsx, night/spoilsViews.tsx). */
  bloodViews: { Tally: ComponentType; Coins: ComponentType; Crate: ComponentType<{ entity: LootDrop }> } | null;
  /** Stands a group from the encounter table at (x, z): how many stood, or null when none did (night/groupPlacement.js). */
  ambientGroups: { place: (x: number, z: number, options: GroupOptions) => number | null } | null;

  // Monsters and the dragon
  /** Stands a mob at (x, z), on the ground unless told a height; its id, or null where nothing would take it. */
  spawnMob: Published<(x: number, z: number, type?: string | null, y?: number | null, options?: SpawnOptions | null) => number | null>;
  recentSpawns: Published<() => { t: number; source: string; group: string | number | null; id: number; type: string; x: number; z: number; elite: string | null; tier: number; isDay: boolean }[]>;
  /** An archer at `from`, a mob's place, looses at `at`: false when solid ground stands in the way or the air is full of arrows. */
  spawnEnemyProjectile: Published<(from: Triple, at: Triple, shot?: ArrowShot) => boolean>;
  /** Whether an arrow from there would get to there. */
  arrowFlies: Published<(from: Triple, at: Triple) => boolean>;
  /** A friend's spell, for show: it flies and bursts and harms nothing. */
  friendSpell: Published<(spell: SpellId, from: Triple, dir: Triple) => void>;
  /** `mine` false: a friend's blow, already worth what their own gear makes it. */
  damageBoss: Published<(amount: number, source?: DamageSource, mine?: boolean) => void>;
  suspendBossEncounter: Published<() => void>;
  getBossPosition: Published<() => Triple | null>;
  forceBossSpawn: Published<(at: Triple | number[]) => unknown>;
  lookbookSpawnDragon: Published<(options?: { position?: Triple | number[] }) => unknown>;
  /** The creature that turns up here now, or null; the roster's chunk brings these three. */
  creatureSpawn: Published<(at: { biome: string; isDay: boolean; rolls: [number, number]; liveTypes?: ReadonlySet<string> }) => string | null>;
  creatureSkillStep: Published<() => void>;
  /** The colour a form of this element burns with while its legendary is bound. */
  legendCrest: Published<(element: Element, bound: string[] | undefined) => string | null>;

  // Spells, sounds and effects
  activeSpell: SpellId;
  castSpell: Published<(spell?: SpellId) => boolean | undefined>;
  /** A sound at a place in the world, muffled by the walls between (render/SpatialAudioController.jsx). */
  playSpatialSound: PlaySpatial | null;
  playAttackSounds: Published<(heavy: boolean) => void>;
  playHitSound: Published<() => void>;
  playDefeatSound: Published<() => void>;
  /** `kind` is the way they fly: a blow's own, or a death's (world/GPUSparkSystem.jsx). */
  triggerGPUSparks: Published<(at: Point, color: string | number, count?: number, kind?: DamageKind | 'death', dir?: Point | Triple | null) => void>;

  // The quest log's ears
  addNotification: AddNotification | null;
  onSpellCast: Published<() => void>;
  onSpellHit: Published<() => void>;
  onBlockPlace: Published<() => void>;
  onBlockBreak: Published<() => void>;
  onChestOpen: Published<() => void>;
  onPlayerDeath: Published<() => void>;
  onNightSurvived: Published<() => void>;
  onLevelChanged: Published<(level: number) => void>;

  qualityTier: Tier;
  /** The best tier this device holds with room to spare (render/deviceTier.ts). */
  qualityCeiling: Tier;
  renderDistancePin: Tier | null;
  /** The player's own say on it; null follows the device. */
  reducedMotionChoice: boolean | null;
}

/** A flag, or what turns the old one into it. */
type Flag = [show: boolean | ((was: boolean) => boolean)];
/** A number, or what turns the old one into it. */
type Amount = [to: number | ((was: number) => number)];

/** What each action takes; what it answers is read off the store. One with no line here takes nothing. */
interface Takes {
  setIsSpawnChunkLoaded: [loaded: boolean];
  setCaptureMode: [on: boolean];
  setHudHidden: [on: boolean];
  setCaptureStudio: [on: boolean];
  setQualityTier: [tier: Tier];
  setDangerLevel: [level: number];
  setWeatherMoodBoost: [boost: number, from?: 'weather' | 'mission'];
  setLocale: [locale: string];
  setIsWebGLContextLost: [lost: boolean];
  setGraphicsReturning: [returning: boolean];
  setTerrainWorker: [worker: LandWorker | null];
  setGetGeneratedChunks: [fn: Filled['getGeneratedChunks']];
  setGetMobGroundLevel: [fn: Filled['getMobGroundLevel']];
  setGetMobFloor: [fn: Filled['getMobFloor']];
  setGetGroundRev: [fn: Filled['getGroundRev']];
  setPlayerPosition: [at: Point];

  /** The whole of it; the tier and the night of the kill only when given, so no other write moves them. */
  setBossEncounter: [now: { health: number; active: boolean; defeated: boolean; tier?: number; killNight?: number }];
  addCoins: [coins: number];
  spendCoins: [coins: number];
  sellToMerchant: [item: ItemName];
  buyForgeOffer: [offer: { id: string }];
  setFrostCharge: [charge: number];
  forgeGiant: [weapon: WeaponName];
  sellSpareWeapon: [weapon: string];
  equipItem: [slot: Slot, item: ItemName];
  unequipItem: [slot: Slot];
  addToInventory: [item: BagKey, quantity?: number];
  removeFromInventory: [item: BagKey, quantity?: number];
  consumeForPlacement: [block: BlockKey];
  transferItem: [chest: string, item: BagKey, quantity: number | undefined, direction: 'to_chest' | 'from_chest'];
  setActiveChestCoords: [chest: string | null];
  setSelectedVillager: [villager: Filled['selectedVillager']];
  spendTalentPoint: [talent: TalentId];
  setQuestState: [journal: Filled['questState']];
  grantXP: [xp: number, reason?: string];
  gainEmber: [ember: number];
  spendEmber: [ember: number];
  grantDawnReward: [night: number];
  noteCreatures: [seen: string[], bound: string[]];

  /** `weight` 1 is a blow; (dirX, dirZ) is the way it throws the view. */
  triggerCameraShake: [weight?: number, dirX?: number, dirZ?: number];
  decayCameraShake: [seconds: number];
  triggerHitstop: [ms: number];
  triggerSlowMo: [at: number];
  triggerBloomSpike: [ms?: number];
  setFrameCap: [fps: number];
  setJuiceIntensity: [share: number];
  applyReducedMotion: [reduced: boolean];
  setReducedMotion: [reduced: boolean];
  setSfxVolume: [share: number];
  setMusicVolume: [share: number];
  setMasterMuted: [muted: boolean];
  setLookSensitivity: [times: number];

  reachShrine: [key: ShrineKey];
  rewardShrine: [key: ShrineKey];
  lightShrine: [key: ShrineKey];
  setGameTime: Amount;
  setTimeOfDay: [share: number];
  setWorldBlocks: [blocks: Map<string, number>];

  setBeastFormActive: [on: boolean, form?: Element | null];
  setBeastCharging: [on: boolean];
  enterBeastForm: [element: Element];
  setVoidhandHeld: [on: boolean];
  setHeldPhantom: [phantom: Filled['heldPhantom']];
  setImbueArmed: [on: boolean];
  setAbilityCooldowns: [cooldowns: Filled['abilityCooldowns']];
  setTargetEntity: [target: Filled['targetEntity']];
  setActiveSpell: [spell: SpellId];
  getSpellStats: [spell: SpellId];
  setBuildingMode: [mode: BuildMode];
  setBuildSize: [size: number];
  setSelectedBlock: [block: BlockKey];

  setMana: Amount;
  /** `source` is told to the player; `from` turns the hurt mark toward it; hits with one `key` are held to its lockout. */
  damagePlayer: [amount: number, source?: string, from?: Place | null, key?: string | null];
  healPlayer: [amount: number];
  restoreMana: [amount: number];
  useMana: [amount: number];

  setShowInventory: Flag;
  setShowQuestLog: Flag;
  setShowCrates: [show: boolean];
  setShowForge: Flag;
  setShowSettings: Flag;
  setShowBuildingTools: Flag;
  setShowWorldManager: Flag;
  setShowFriends: [show: boolean];
  setShowCredits: Flag;
  setShowPowers: Flag;
  setShowAchievements: Flag;
  setShowFieldGuide: Flag;
  setShowTradingInterface: Flag;
  setShowChestInterface: [show: boolean];
  setShowControls: [show: boolean];
  setShowPupName: [show: boolean];
  setShowSeaMap: [show: boolean];
  addControlsCardMs: [ms: number];
  saveActiveWorld: [at: Point];
  /** A save as it was stored, and the slot it is from. */
  loadWorldData: [save: WorldSave];
  startNewWorld: [slot: string | null];
}

/**
 * What the store's first state is held to where it is written: a field to its line in `Filled`, an action to its line in
 * `Takes`, which is where its parameters get their types. `void`, since what an action answers is not asked here: it is read
 * off the store, and asking while the store is being read goes round in a circle.
 */
export type Written = Filled & { [K in keyof Takes]: (...args: Takes[K]) => void } & Record<string, unknown>;

type First = ReturnType<typeof firstState>;
type OnlyIn<All, Part extends keyof All> = Part;
/** A line of `Filled` that names no field of the store is a mistake, and stops here. */
type Named = OnlyIn<First, keyof Filled>;
type Acts = OnlyIn<First, keyof Takes>;
type Answers<F> = F extends (...args: any[]) => infer R ? R : never;

/** A first value that is frozen (`Object.freeze({ opened: 0 })`) is read as holding 0 for ever: this gives it back its kind. */
type Widened<T> = T extends number ? number : T extends string ? string : T extends boolean ? boolean
  : T extends ((...args: never[]) => unknown) | readonly unknown[] | Map<unknown, unknown> | Set<unknown> ? T : T extends object ? { -readonly [K in keyof T]: Widened<T[K]> } : T;

type Actions = { [K in Acts]: (...args: Takes[K]) => Answers<First[K]> };
export interface GameState extends Omit<{ [K in keyof First]: Widened<First[K]> }, Named | Acts>, Filled, Actions {}
export type GameStore = UseBoundStore<StoreApi<GameState>>;
