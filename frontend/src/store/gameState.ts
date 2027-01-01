/**
 * What useGameStore holds. Most of it is read off the store's own first state, so a new field needs nothing here. `Filled` is
 * for what that state cannot say: a field that starts null, empty or as a bare list, and what it holds afterwards. Give yours
 * a line there and every reader of it is checked, in JavaScript too.
 */
import type { Mob } from '../ecs/entity.ts';
import type { Point } from '../types/place.ts';
import type { RapierRigidBody } from '@react-three/rapier';
import type { StoreApi, UseBoundStore } from 'zustand';
import type { SpawnSource } from '../systems/spawnMob.ts';
import type { BagKey } from '../data/items.ts';
import type { firstState } from './useGameStore.jsx';
import type { Line } from '../i18n/i18n.ts';
import type { SaveFields, SaveTakes } from './save.ts';
import type { SettingsFields, SettingsTakes } from './settings.ts';
import type { PanelsFields, PanelsTakes } from './panels.ts';
import type { PictureFields, PictureTakes } from './picture.ts';
import type { FeelFields, FeelTakes } from './feel.ts';
import type { HeroFields, HeroTakes } from './hero.ts';
import type { BodyFields, BodyTakes } from './body.ts';
import type { PowersFields, PowersTakes } from './powers.ts';
import type { BagFields, BagTakes } from './bag.ts';
import type { GroundFields, GroundTakes } from './ground.ts';
import type { NightFields, NightTakes } from './night.ts';
import type { RelicPlace } from '../game/relics.ts';
import type { StoryFields, StoryTakes } from './story.ts';
import type { MissionsFields } from './missions.ts';
import type { DragonFields, DragonTakes } from './dragon.ts';
import type { MobsFields, MobsTakes } from './mobs.ts';
import type { TravelFields } from './travel.ts';
import type { FriendsFields } from './friends.ts';

export type Element = 'fire' | 'ice' | 'lightning' | 'arcane';
export type Slot = 'head' | 'chest' | 'boots' | 'weapon' | 'offhand' | 'relic';
/** Where something is worn: its slot, or one of the further places a relic can have (game/relics.ts RELIC_PLACES). */
export type WornPlace = Slot | RelicPlace;
/** 'x_z', the chunk a shrine stands in (world/shrines.js). */
export type ShrineKey = string;

/** What a notice is, for its colour and its glyph (ui/notifications.ts). */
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
  /** Asked when it has had to wait its turn: whether what it speaks of is still there. */
  holds?: () => boolean;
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
  /** Who of the night's plan has fallen, by number: a save keeps them, and nobody comes, or pays, twice. */
  felled: number[];
  /** Its captain fell: the rest flee and the night is won. */
  broken?: boolean;
  /** Its lord put the fire out, and the night waits a while for a shrine's light (game/fireOut.ts darkHour). `broken` too. */
  dark?: boolean;
  /** A save was made in the middle of it, and its director has yet to take it up (game/cutSiege.ts). */
  cut?: boolean;
}
export interface ShrineHold {
  key: ShrineKey;
  x: number;
  y: number | null;
  z: number;
  startedAt: number;
  /** Which of its waves has come, 1 to 3 (0 before the first), and how many are up or on their way. */
  wave: number;
  left: number;
  outsideSince: number | null;
}
/** How the story begins (night/questSpine.ts): how many of its beats are behind the hero, and whether a night is, where they went
 *  through one before the story had got that far. */
export interface QuestSpine { readonly index: number; readonly held?: true }
export interface AbilityCooldown { ready: boolean; remaining: number; duration: number }
/** How many of each a bag or a chest holds. */
export type Counts = Partial<Record<BagKey, number>>;
export interface Chest { inventory: Counts; name?: string }
/** `name`: what its player calls it. */
export interface Ally { type: string; wins?: number; name?: string; starlit?: boolean }

export type Published<F extends (...args: any[]) => unknown> = F | null;

/** The player's body: moved by the game and not by Rapier, so a shove goes into its own velocity (player/Player.tsx). */
export type PlayerBody = RapierRigidBody & { applyImpulse(shove: Point): void };

/** A flag, or what turns the old one into it. */
export type Flag = [show: boolean | ((was: boolean) => boolean)];
/** A number, or what turns the old one into it. */
export type Amount = [to: number | ((was: number) => number)];

/** What the subjects' first values cannot say, and what their actions take: each is beside its subject. */
interface Filled extends SaveFields, SettingsFields, PanelsFields, PictureFields, FeelFields, HeroFields, BodyFields, PowersFields, BagFields, GroundFields, NightFields, StoryFields, MissionsFields, DragonFields, MobsFields, TravelFields, FriendsFields {}
interface Takes extends SaveTakes, SettingsTakes, PanelsTakes, PictureTakes, FeelTakes, HeroTakes, BodyTakes, PowersTakes, BagTakes, GroundTakes, NightTakes, StoryTakes, DragonTakes, MobsTakes {}

/** What the store's first state is held to where it is written: a field to its line in `Filled`, an action to its line in `Takes`.
 *  `void`, since what an action answers is read off the store, and asking while it is being read goes round in a circle. */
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

/** What a subject of the store is written with (store/hero.ts and the rest). */
export type SetState = GameStore['setState'];
export type GetState = () => GameState;
export type Slice = Partial<Written>;
