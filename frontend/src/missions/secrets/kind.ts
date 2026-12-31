// kind.ts: what a kind of statue's secret is made of, and what they all share (secrets.ts gives it).
import type { Cast } from '../../powers/elements.ts';
import type { Mob } from '../../ecs/entity.ts';
import type { Line, Vars } from '../../i18n/i18n.ts';
import type { VoiceName } from '../../audio/voiceNames.ts';
import type { Flat, Point } from '../../types/place.ts';
import type { LandmarkKind } from '../../world/landmarkDesigns.ts';
import { surfaceBlockAt } from '../../world/climate.ts';
import type { Statue } from './statues.ts';

/** A secret's record is a count: how many of its steps are done. From OPEN on it is out: OPEN gave a rune, OPEN + 1 coins. */
export const OPEN = 4;
/** A saved count, made safe. */
export const foundOf = (raw: unknown): number => (Number.isInteger(raw) && (raw as number) >= 0 ? Math.min(raw as number, OPEN + 1) : 0);

export interface Shared {
  found(key: string): number;
  /** Milliseconds since this browser saw the count of `key` last move; a very long time for one it loaded so. */
  since(key: string): number;
  /** The leader moves the count. */
  move(key: string, n: number): void;
  /** Ask the leader to: `step` says which of the kind's own steps. */
  ask(s: Statue, step?: string): boolean;
  /** The count a secret of this kind ends at: the first of its kind a world gives up holds a rune, those after it coins. */
  last(kind: LandmarkKind): number;
  away(p: Flat, q: Flat): number;
  /** Whether this player is by the statue, `within` metres and not in some hall under it: a friend who is off about something else is paid, and
   *  told in a line, but keeps their eyes, their hands and the card they were reading. */
  sees(s: Statue, within?: number): boolean;
  say(key: Line, vars?: Vars): void;
  sound(name: VoiceName, at: Point, rate?: number, reach?: number): void;
  /** Once until another world is loaded: true the first time it is asked of `what`. */
  once(what: string): boolean;
  /** `then` in `ms` of the world's clock. */
  later(ms: number, then: () => void): void;
  /** Dark enough for what wakes at night. */
  night(): boolean;
  mobs(): readonly Mob[];
  /** Takes a creature out of the world with no kill. */
  remove(mob: Mob): void;
  /** Stands one of a secret's own up on the ground at a place. The leader only. */
  spawn(x: number, z: number, type: string, tag: Partial<Mob>): void;
  /** The way this player looks, along the ground: 1 long. */
  look(): Flat;
  /** Whether what carries people may take this player now: it has them off the pup and the kite, and leaves whoever wears another body alone. */
  boards(): boolean;
  /** Throws this player, m/s. */
  push(by: Point): void;
}

export interface Kind {
  readonly kind: LandmarkKind;
  /** Four times a second for each in sight of this player. */
  tick(s: Statue, away: number): void;
  /** The same on the leader, for each with any player near it. */
  lead?(s: Statue): void;
  /** Its count moved; `here` is whether this player is near enough to hear it and be paid. */
  changed(s: Statue, n: number, here: boolean): void;
  /** A player at `by` asked for `step`: the count it goes to, or null for no. */
  asked(s: Statue, n: number, by: Flat, step: string | undefined): number | null;
  /** How long after its secret is out the player is told of the prize, ms: they have had it from the start. */
  readonly prizeIn?: number;
  readonly prize: { readonly rune: Line; readonly coins: Line };
  use?(s: Statue): boolean;
  offer?(s: Statue): Line | null;
  /** This player cast `el` from `from` along `dir`. */
  cast?(s: Statue, el: Cast, from: Point, dir: Point): void;
}

/** A place in a statue's own frame (x right, z front), in the world. */
export function fromStatue({ x, z, yaw }: Statue, at: Flat): Flat {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return { x: x + at.x * c + at.z * s, z: z - at.x * s + at.z * c };
}
/** And back: a place in the world, in the statue's own frame. */
export function toStatue({ x, z, yaw }: Statue, p: Flat): Flat {
  const c = Math.cos(yaw), s = Math.sin(yaw), dx = p.x - x, dz = p.z - z;
  return { x: dx * c - dz * s, z: dx * s + dz * c };
}
/** Whether what goes from `from` along `dir` passes within `near` metres of `at`, no further off than `reach`. */
export function aimedAt(at: Point, from: Point, dir: Point, reach: number, near: number): boolean {
  const dx = at.x - from.x, dy = at.y - from.y, dz = at.z - from.z, along = dx * dir.x + dy * dir.y + dz * dir.z;
  return along > 0 && along < reach && Math.hypot(dx - dir.x * along, dy - dir.y * along, dz - dir.z * along) < near;
}
/** Where a camera stands to film a statue: a place in its frame, and never in the hillside. */
export function eyeAt(s: Statue, x: number, up: number, z: number): Point {
  const p = fromStatue(s, { x, z });
  return { ...p, y: Math.max(s.y + up, surfaceBlockAt(p.x, p.z).groundY + 1.8) };
}
