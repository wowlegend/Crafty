import type { Mend } from './mend/mend.ts';
import type { HomeRing } from './mend/ring.ts';
import type { Caves } from './caves/caves.ts';
import type { LawLantern } from './lanterns/lawLantern.ts';
import type { Secrets } from './secrets/secrets.ts';
import type { ComponentType } from 'react';
import type { Quaternion, Vector3 } from 'three';
import type { Ally, Mob } from '../ecs/entity.ts';
import type { DeckPlace } from '../net/codec.ts';
import type { Flat, Point } from '../types/place.ts';
import type { makeRematches } from './rematch.ts';
import type { castBuildRay } from '../world/buildRay.js';
import type { GameMethods } from '../GameMethods.ts';
import type { DenyKind } from '../game/deniedReason.ts';
import type { Line, Vars } from '../i18n/i18n.ts';
import type { missionKit } from './kit.ts';
import type { Sunstone } from './sunstone.ts';

/** A point or a way in a site's own frame (missions/sites.ts): h is metres over its rooms' floor. */
export interface Local { x: number; h: number; z: number }
/** Where a mission stands in this world: `y` is the land laid flat round it, `floor` its rooms' own h = 0, `turn` quarter turns. */
export interface Placed extends Flat { y?: number; floor?: number; turn?: number }
/** One with rooms built into the land. */
export type BuiltSite = Required<Placed>;

/** Where a mission built into the land may stand, in its own local frame (missions/sites.ts): metres throughout. */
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
  /** How high its flat stands over the land round it. */
  rise: number;
  /** A bowl sunk in its middle: exact to `flat`, back at the land by `rim`. */
  bowl?: Readonly<{ depth: number; flat: number; rim: number }>;
  /** Where its great stone stands (missions/mend), on a level round of bare earth. */
  seal?: Readonly<{ x: number; z: number }>;
  /** Circles, and a margin round the box, where no tree stands. */
  clear: ReadonlyArray<Readonly<{ x: number; z: number; r: number }>>;
  bare: number;
  /** How far the rooms' floor lies under the flat. */
  depth: number;
  /** The heights the flat may have on land. */
  minY?: number;
  maxY?: number;
}

/** A mission's record from a save or a friend: anything may stand in it. */
export type Unread<Story> = { readonly [K in keyof Story]?: unknown } | null | undefined;

/** A card's title, whose words are the line `<id>.text`. */
export type CardId<L = Line> = L extends `${infer Card extends Line}.text` ? Card : never;

export type Words = Record<'en' | 'zh-CN', Record<string, string>>;
export type Voices = Record<string, (ctx: BaseAudioContext) => AudioBuffer | null>;

/** Where the player rises after a fall inside it. */
export interface Rise extends Point { kind: string }
/** Its needle on the compass; `key` is a line of the interface's (i18n) or of its own words. */
export interface CompassMark extends Flat { key: Line; hideWithin?: number }

/** A mission by its id: one with no name to show does not compile. */
export type MissionId<L = Line> = L extends `mission.${infer Id}.title` ? Id : never;

/** A mission's run: what missions.ts asks of it. Only what it needs, past the first three. */
export interface MissionRun {
  id: string;
  /** Where it stands, or null in a world without it. */
  site(): Placed | null;
  /** Whether a player at `p` (world) is in its rooms, where it has any. */
  inside?(p: Point): boolean;
  /** The middle of its ground, or null in a world without it. */
  middle(): Flat | null;
  /** Its story so far, made safe. */
  record?(): { readonly heard?: boolean; readonly seen?: boolean; readonly done?: boolean };
  /** Four times a second, near or far. */
  tick(): void;
  /** How near its middle the player wakes it, when not the usual distance. */
  wake?: number;
  /** Whether it has the player wherever they go: a ride home, a giant that walks. */
  holds?(): boolean;
  /** It is no part of the story and is never done: the road and the needle go by it, but for whoever is in it. */
  aside?: true;
  /** Whether the player is somewhere only it can have them, whatever other ground is near. */
  claims?(): boolean;
  /** Whether the player is where nothing of the open land is to be seen, when that is not what `claims` and `inside` say. */
  apart?(): boolean;
  /** Whether the ground it sleeps under is still another mission's to tell of. */
  mapped?(): boolean;
  /** The player left its ground. */
  away?(): void;
  /** Whether a block set down in this cell would not stay there (world/placeAtHit.ts). */
  sheds?(x: number, y: number, z: number): boolean | Shed;
  /** The next step's line, or null when there is none. */
  goal?(): Line | null;
  /** Whether it is done and its line still has to say how the player gets away from here: before that the road's "go home" is no help. */
  leaving?(): boolean;
  /** The height of its water's face over a point, or null where it holds none. */
  waterFace?(x: number, y: number, z: number): number | null;
  /** Whether `p` is in the mouth of a hole that is the way down: its far edge is no step and no ledge for whoever ran over it (player/footing.ts). */
  dropsAt?(p: Point): boolean;
  /** A spell reached `p`, as hard as `weight` quick ones, 0 for one that only asks whether it stops there. True when something of the mission took it; 'wall' when it only stopped it. */
  struckBySpell?(p: Point, weight?: number): boolean | 'wall';
  /** Whether a swing from `at` along `dir` would reach a thing of the mission and not a block. */
  bellAhead?(at: Point, dir: Point): unknown;
  /** This player cast a spell from `at` along `dir`, whatever it reaches. */
  cast?(at: Point, dir: Point): void;
  /** The player swung. True when the blow landed on the mission. */
  swing?(at: Point, dir: Point, heavy?: boolean): boolean;
  /** A blow met a guardian nothing gets through yet. */
  clang?(mob: Mob, source?: string): void;
  /** Talk, or the action key. True when it did something. */
  use?(): boolean;
  /** The line for what `use` would do from here, or null: a thumb screen's only button for it (ui/hud/ActPrompt.tsx). */
  offer?(): Line | null;
  riseAt?(fell: Point): Rise | null;
  /** The same, asked once no mission has said that the fall was on its own ground, and no light but the Hearth's is near. */
  riseLate?(fell: Point): Rise | null;
  /** They rise there now. `riseAt` only answers: a save asks it too, of one who still lies there. */
  rose?(fell: Point): void;
  /** The blow that would fell the player: true when the mission takes the fall instead, and answers for their health. */
  /** `key` is whose blow it was (game/mobDamage.ts). */
  catches?(key: string): boolean;
  mark?(): CompassMark | null;
  /** When it last caught a fall, or a second wind rose, on the world's clock; and the powers that stand before the player to choose from. */
  flashAt?(): number;
  offers?(): readonly unknown[];
  killed?(mob: Mob): void;
  /** The sunstone's flash went off (missions/sunstone.ts): wake what it falls on. */
  flash?(on: (p: Point, more?: number) => boolean): void;
  /** It fell on this creature: true when it is the mission's own, and answered here. */
  flashed?(mob: Mob): boolean;
  /** Its record in the store changed, here or in a friend's browser. */
  changed?(): void;
  /** Another world was loaded. */
  reset?(): void;
  /** The height of what it has laid on the land and a creature may walk on, Infinity for a wall, null for nothing there. */
  stepsAt?(x: number, z: number, feet: number): number | null;
  /** Whether it has the player by their hands, and moves them (missions/lanterns/). */
  slings?(): boolean;
  waits?(): (Flat & { fresh: boolean; others: boolean }) | null;
  /** Itself, where it is something that moves with players on its back. */
  deck?: Deck;
  /** Its boss can be called back once the game is won (missions/rematch.ts). It calls the kit's beaten() when it falls again. */
  rematch?: Rematch;
}

/** What carries players, as the ship does (ship/ship.ts shipDoor): friends are drawn by their place on it. */
export interface Deck {
  /** Where this browser's player is on it, or null. */
  deckPlace(): DeckPlace | null;
  onShip(p: Readonly<Point>, out: Vector3): Vector3;
  hull(): { readonly yaw: number; readonly rudder: number };
  readonly turn: Quaternion;
}

/** A boss that can be fought again, in its own place. */
export interface Rematch {
  /** Its name, a line key or one with its vars. */
  readonly name: Line | { key: Line; vars?: Vars };
  /** Where its stone stands, or null while there is no ground there. */
  at(): Point | null;
  /** Whether it is up now. */
  live(): boolean;
  /** Bring it back, `tier` times as strong as rematch.ts strength says: the leader only. */
  start(tier: number): void;
}

/** Why a block set down does not stay (game/deniedReason.ts). */
type Shed = 'tower-sheds' | 'rift-sheds' | 'road-sheds';
/** What a cell of a mission is to a pick: never, by a heavy blow, or by hand. */
export type Ward = 'stone' | 'crack' | 'soft';
/** What the build ray found (world/buildRay.ts), or null for nothing in reach. */
export type BuildHit = ReturnType<typeof castBuildRay>;
export type PlacedBlocks = ReadonlyMap<string, number>;

/** GameMethods.mission, the missions as the rest of the game asks them: the first with an answer gives it. */
export interface MissionDoor extends Required<Pick<MissionRun, 'waterFace' | 'dropsAt' | 'struckBySpell' | 'clang' | 'use' | 'offer' | 'riseAt' | 'riseLate' | 'rose' | 'catches'>> {
  ward(x: number, y: number, z: number): Ward | null;
  /** A pat for one of the player's own creatures (pets/creaturePat.ts): what it is called where one stands at the hand, and the pat. */
  pat: { offer(): string | null; use(): boolean; /** Whom it is that comes to the hand now, and where that is. */ comes(look: Flat | null): (Flat & { id: Ally['id'] }) | null };
  /** Whether its stone or sand stands at this point. */
  fills(x: number, y: number, z: number): boolean;
  /** Whether the mission the player is at has them in a place of its own, in its rooms or up in the sky, and not only near it: what walks the land is not seen from there. */
  apart(): boolean;
  /** Whether the day waits for the players. */
  holdsDay(): boolean;
  /** The player swung; `clearTo` is how far something may fly that way before it meets a wall. */
  swing(at: Point, dir: Point, heavy: boolean, clearTo?: (dir: Point, reach: number) => number, turned?: Point): boolean;
  sheds(x: number, y: number, z: number): Shed | null;
  /** The sunstone's flash, for the scene that draws it. */
  flashFx: Sunstone['fx'];
  /** Whether the player aims at a mission's own thing, so the click is a blow and not a mine. */
  /** Where bosses can be called back, once the game is won (missions/rematch.ts). */
  stones: ReturnType<typeof makeRematches>['stones'];
  /** The broken places and their mending. */
  mend: Mend;
  /** The great ring at the Hearth, and the ways between mended places. */
  ring: HomeRing;
  /** What the statues between the missions hold. */
  secrets: Secrets;
  /** The pale lantern by the gate, to the lands under a law. */
  pale: LawLantern;
  /** Who lives in the caves, and which are won. */
  caves: Caves;
  /** This player cast a spell of `el` from `at` along `dir`. */
  cast: Secrets['cast'];
  /** How fast the air rises at a point, m/s, where something of the missions breathes. */
  air: Secrets['air']; lift: Secrets['lift']; soft: Secrets['soft']; carry: Secrets['carry']; leave: Secrets['leave'];
  /** Whether the player hangs from something that moves them itself. */
  slings(): boolean;
  /** The villager of `role` was talked to: true when a story of theirs was the whole of it (missions/secrets/tales.ts). */
  tell: Secrets['tales']['talk'];
  /** Where the village story under way leads. */
  tale: Secrets['tales']['leads']; untold: Secrets['tales']['untold'];
  /** The way out of a place that is done, while the player is still in it. */
  out?(): Flat | null;
  /** Where the lantern of the Lantern Road waits by the village, and whether today's islands still have something for this player. */
  lantern(): (Flat & { fresh: boolean; others: boolean }) | null;
  /** How high the steps under a great stone, or the sleeping giant, stand over a point: Infinity for the stone itself and for what
   *  is too high to step up from `feet`, null off them. */
  stepsAt(x: number, z: number, feet: number): number | null;
  deck(on: NonNullable<DeckPlace['on']>): Deck | null;
  mark(): CompassMark | null;
  road(): { id: MissionId; at: CompassMark | null } | null;
  /** The middles of the places whose missions are done. */
  mended(): Flat[];
  /** The missions whose ground begins within `m` metres of `p`, told of or not. */
  nearing(p: Readonly<Flat>, m: number): MissionId[];
  aimsPast(at: Point, dir: Point, hit: BuildHit, blocks?: PlacedBlocks | null): boolean;
  /** The packed sand that falls with `cell`, itself first. */
  softCells(cell: Point, blocks?: PlacedBlocks | null): Point[];
}

/** What the game gives a mission to run on (missions.ts installMissions); `Game` is the part of the store it reads. */
export interface MissionDeps<Game> {
  getState(): Game;
  setState(patch: object): void;
  /** The world clock, in milliseconds. */
  now(): number;
  /** Where each mission stands in this world, by id. */
  sites(): Readonly<Record<string, Placed | null | undefined>>;
  mobs(): readonly Mob[];
  /** Takes a creature out of the world with no kill. */
  remove(mob: Mob): void;
  methods: Partial<typeof GameMethods>;
  /** Tells the player why a press did nothing (store/denyToast.ts). */
  deny?(reason: DenyKind): void;
}

/** What missions/kit.ts gives a mission's run. */
export type MissionKit<Story extends object, Site extends Placed, Event extends string = string> = ReturnType<typeof missionKit<Story, Site, Event>>;

export interface Mission {
  id: MissionId;
  make(deps: MissionDeps<any>): MissionRun;
  Scene: ComponentType<{ run: never }>;
  /** What is drawn wherever the player is: a landmark seen from far off. */
  Far?: ComponentType<{ run: never }>;
  /** The mission in whose land this one stands: its scene stays up round it. */
  within?: MissionId;
  words?: Words;
  voices?: Voices;
}
