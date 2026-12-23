import type { ComponentType } from 'react';

/** Where a mission built into the land may stand, in its own local frame (missions/sites.js): metres throughout. */
export interface SitePlan {
  id: string;
  /** Its number in the story: which bearing a world tries first. Never changed once a player has the mission. */
  salt: number;
  /** Distances from the Hearth to try, nearest first. */
  rings: readonly number[];
  /** The land laid flat. */
  box: Readonly<{ x0: number; x1: number; z0: number; z1: number }>;
  /** How far past the box the ground eases back to the land's own. */
  blend: number;
  /** An island: deep water before it rises, and minY and maxY go unread. */
  sea?: boolean;
  /** How high its flat stands over the land round it, or over the sea. */
  rise: number;
  /** A bowl sunk in its middle: exact to `flat`, back at the land by `rim`. */
  bowl?: Readonly<{ depth: number; flat: number; rim: number }>;
  /** Circles, and a margin round the box, where no tree stands. */
  clear: ReadonlyArray<Readonly<{ x: number; z: number; r: number }>>;
  bare: number;
  /** How far the rooms' floor lies under the flat. */
  depth: number;
  /** The heights the flat may have on land. */
  minY?: number;
  maxY?: number;
}

export type Words = Record<'en' | 'zh-CN', Record<string, string>>;
export type Voices = Record<string, (ctx: BaseAudioContext) => AudioBuffer | null>;

/** A mission's run: what missions.js asks of it. Only what it needs, past the first three. */
export interface MissionRun {
  id: string;
  /** The middle of its ground, or null in a world without it. */
  middle(): { x: number; z: number } | null;
  /** Four times a second. */
  tick(): void;
  /** How near its middle the player wakes it, when not the usual distance. */
  wake?: number;
  /** Whether it has the player wherever they go: a ride home, a giant that walks. */
  holds?(): boolean;
  /** The player left its ground. */
  away?(): void;
  /** The next step's line, or null when there is none. */
  goal?(): string | null;
  /** The sunstone's flash went off (missions/sunstone.ts): wake what it falls on. */
  flash?(on: (p: { x: number; y: number; z: number }, more?: number) => boolean): void;
  /** It fell on this creature: true when it is the mission's own, and answered here. */
  flashed?(mob: object): boolean;
}

/** What the game gives a mission to run on (missions.js installMissions); `Game` is the part of the store it reads. */
export interface MissionDeps<Game> {
  getState(): Game;
  setState(patch: object): void;
  /** The world clock, in milliseconds. */
  now(): number;
  [more: string]: unknown;
}

/** What missions/kit.js missionKit answers: a mission's `Story` record and its `Site`, and what it may ask of the game. */
export interface MissionKit<Story, Site> {
  site(): Site | null;
  record(): Story;
  local(x: number, y: number, z: number): { x: number; h: number; z: number };
  here(): boolean;
  hearOfIt(ms?: number): void;
  /** False when the story does not move for it. */
  ask(event: string, arg?: unknown): boolean;
  changed(): void;
  reset(): void;
  pay(reward: { xp?: number; coins?: number; item?: string }): void;
  card(name: string): void;
  say(key: string): void;
  mine(): object[];
  sweep(which: (mob: object) => boolean): void;
  place(type: string, p: { x: number; z: number; h?: number }, tag: object): unknown;
}

export interface Mission {
  id: string;
  make(deps: unknown): MissionRun;
  Scene: ComponentType<{ run: never }>;
  /** What is drawn wherever the player is: a landmark seen from far off. */
  Far?: ComponentType<{ run: never }>;
  words?: Words;
  voices?: Voices;
}
