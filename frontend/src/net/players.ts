// players.js — everyone in this world, for code that asks where "the player" is.
//
// A trigger, a target or a spawn that reads one position belongs to one browser. Read these instead: alone they hold the
// player at this browser, with friends they hold them all, whichever browser asks.
import { here } from '../game/mobPrey.ts';
import { playerPoint } from '../game/playerPoint.js';
import { useGameStore } from '../store/useGameStore.jsx';
import type { Point } from '../types/place.ts';
import { company } from './company.ts';
import type { PlayerId } from './messages.ts';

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
  /** A friend's, as they last said; this browser's own is in the store. */
  level?: number;
  weapon?: string | null;
}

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
