// players.js — everyone in this world, for code that asks where "the player" is.
//
// A trigger, a target or a spawn that reads one position belongs to one browser. Read these instead: alone they hold the
// player at this browser, with friends they hold them all, whichever browser asks.
import { useOwnHero } from '../game/heroes.ts';
import { here } from '../game/mobPrey.ts';
import { playerPoint } from '../game/playerPoint.js';
import { useGameStore } from '../store/useGameStore.jsx';
import type { Point } from '../types/place.ts';
import { company } from './company.ts';
import type { Card, PlayerId } from './messages.ts';
import type { Ways } from './ways.ts';

/** Someone in this world, at eye height. Read one, never keep it: it moves. */
export interface Player extends Point {
  id: PlayerId;
  /** The one at this browser. */
  self: boolean;
  alive: boolean;
  /** Their page is out of sight, so it runs nothing. */
  away?: boolean;
  dodging?: boolean;
  /** Which way they face, as a camera does, and their guard: 0 down, 1 up, 2 so freshly up that it turns a blow. */
  yaw?: number;
  guard?: number;
  /** What is left of it, 0 to 1. */
  health?: number;
  /** A friend's, as they last said. */
  level?: number;
  weapon?: string | null;
  name?: Card['name'];
  colour?: number;
  /** The colours they chose, a friend's as they last said (game/looks.ts lookCode). */
  dyes?: string;
  /** Which hero they are (game/heroes.ts). */
  hero?: number;
  /** A program plays them. */
  agent?: boolean;
  /** What a friend does beside walking and fighting. */
  ways?: Ways;
  /** This player does not want to see them. */
  hidden?: boolean;
  /** False for a friend whose page has not said yet where they are: it is still loading the world. */
  seen?: boolean;
}
/** A friend as a map shows them. */
export type Mate = Player & Card;

const self: Player = { id: 0, self: true, x: 0, y: 0, z: 0, alive: true };
let alone = [self];
let all = alone;
/** Nobody plays at this browser: it is a server that leads a world for others (src/open/leader.ts). */
export const leadWithNoBody = () => { all = alone = []; };

function readSelf() {
  const s = useGameStore.getState();
  const p = playerPoint(s.gameCamera?.position ?? s.playerPosition);
  self.id = here.id;
  self.x = p.x;
  self.y = p.y;
  self.z = p.z;
  self.alive = s.isAlive !== false;
  self.level = s.level;
  self.hero = useOwnHero.getState().hero;
  self.health = s.maxHealth > 0 ? s.playerHealth / s.maxHealth : 1;
  return self;
}

/** The page of the player at this browser went out of sight, or is back. */
export const setAway = (v: boolean) => { self.away = v; };

/** The player at this browser. */
export const me = () => readSelf();

/** Every player in this world, this browser's first when it has one. */
export function players(): readonly Player[] {
  readSelf();
  return all;
}

/** The friends a map shows, wherever they are. */
export const mates = () => (company.friends ? players().filter((p): p is Mate => !p.self && !p.hidden && p.seen !== false && p.name !== undefined && p.colour !== undefined) : NOBODY);
const NOBODY: Mate[] = [];

/** How near a friend who fell one stands to help them up (net/lift.ts), metres. */
export const LIFT_M = 2.8;
/** The friend who lies within reach of `p`, or null: one whose page is put away gets up when it is back. */
export function fallenBy(p: Readonly<Point>): Mate | null {
  let near: Mate | null = null, best = LIFT_M;
  for (const f of mates()) {
    const d = f.alive || f.away ? Infinity : Math.hypot(f.x - p.x, f.y - p.y, f.z - p.z);
    if (d < best) { near = f; best = d; }
  }
  return near;
}

/** The living player nearest (x, z) on the ground plane, and how far; null when none lives. */
export function nearestPlayer(x: number, z: number): { player: Player | null; dist: number } {
  let player: Player | null = null;
  let dist = Infinity;
  for (const p of players()) {
    if (!p.alive) continue;
    const d = Math.hypot(p.x - x, p.z - z);
    if (d < dist) { dist = d; player = p; }
  }
  return { player, dist };
}

/** Nobody counts as more than this over the least of them, for a level is only what a friend's page says. */
const APART_LEVELS = 20;
/**
 * What the levels of `here`, whoever is in a fight, ask of it: it takes as much as suits their mean, and strikes as hard as suits the least
 * of them, so a friend on their first day is not killed by what suits their host. With nobody there it is made for everyone.
 */
export function levelsOf(here: readonly Pick<Player, 'level'>[]): { mean: number; least: number } {
  const levels = (here.length ? here : players()).map((p) => Math.max(1, p.level || 1));
  if (!levels.length) return { mean: 1, least: 1 };
  const least = Math.min(...levels), most = least + APART_LEVELS;
  return { mean: Math.round(levels.reduce((n, l) => n + Math.min(l, most), 0) / levels.length), least };
}

/** Whether a friend is in this world, or on their way into it. */
export const inCompany = () => company.friends > 0;
const hears = new Set<() => void>();
/** Calls `fn` when the first friend comes and when the last has gone. Returns what stops it. */
export const onCompany = (fn: () => void) => { hears.add(fn); return () => { hears.delete(fn); }; };

/** Whether any living player stands within `r` metres of (x, z). */
export const anyPlayerWithin = (x: number, z: number, r: number) => nearestPlayer(x, z).dist <= r;

/** The session's friends, records it moves in place, and this browser's own id among them. */
export function setFriends(friends: Player[], id: PlayerId = 0) {
  here.id = id;
  all = friends.length ? [...alone, ...friends] : alone;
  const had = inCompany();
  company.friends = friends.length;
  if (had !== inCompany()) for (const fn of hears) fn();
}
