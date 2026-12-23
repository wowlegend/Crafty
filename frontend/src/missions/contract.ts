/** What a mission is to the rest of the game: every missions/<id>/run.js returns a MissionRun, and missions.js answers for all. */
import type { Mob } from '../ecs/entity.ts';
import type { Flat, Point } from '../types/place.ts';
import type { castBuildRay } from '../world/buildRay.js';

/** What a cell of a mission is to a pick: never, by a heavy blow, or by hand. */
export type Ward = 'stone' | 'crack' | 'soft';
/** What the build ray found (world/buildRay.js), or null for nothing in reach. */
export type BuildHit = ReturnType<typeof castBuildRay>;
export type PlacedBlocks = ReadonlyMap<string, number>;

/** Where the player rises after a fall inside it. */
export interface Rise extends Point { kind: 'mission' }
/** Its needle on the compass; `key` is a line in missions/strings.js. */
export interface CompassMark extends Flat { key: string; hideWithin?: number }

export interface MissionRun {
  id: string;
  /** Its middle in the world, or null in a world that has no ground for it. */
  middle(): Flat | null;
  /** What to do next, as a line key, or null when nothing is left. */
  goal(): string | null;
  /** The height of its water's face over a point, or null where it holds none. */
  waterFace(x: number, y: number, z: number): number | null;
  /** A spell reached `p`. True when something of the mission stopped it. */
  struckBySpell(p: Point): boolean;
  /** Whether a swing from `at` along `dir` would reach a thing of the mission and not a block. */
  bellAhead(at: Point, dir: Point): unknown;
  /** The player swung. True when the blow landed on the mission. */
  swing(at: Point, dir: Point, heavy?: boolean): boolean;
  /** A blow met a guardian nothing gets through yet. */
  clang(mob: Mob, source?: string): void;
  /** Talk, or the action key. True when it did something. */
  use(): boolean;
  riseAt(fell: Point): Rise | null;
  mark(): CompassMark | null;
  killed(mob: Mob): void;
  /** Four times a second, near or far. */
  tick(): void;
  /** Its record in the store changed, here or in a friend's browser. */
  changed(): void;
  /** Another world was loaded. */
  reset(): void;
}

/** GameMethods.mission: the first mission with an answer gives it. */
export interface MissionDoor extends Pick<MissionRun, 'waterFace' | 'struckBySpell' | 'swing' | 'clang' | 'use' | 'riseAt' | 'mark'> {
  ward(x: number, y: number, z: number): Ward | null;
  /** Whether the player aims at a mission's own thing, so the click is a blow and not a mine. */
  aimsPast(at: Point, dir: Point, hit: BuildHit, blocks?: PlacedBlocks | null): boolean;
  /** The packed sand that falls with `cell`, itself first. */
  softCells(cell: Point, blocks?: PlacedBlocks | null): Point[];
}

