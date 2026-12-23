// role.js — who leads the world this browser is playing, and how a player asks the leader to change it.
//
// Friends share one world (docs/superpowers/decisions.d/2026-12-23-coop-shape.md): the browser that opened it is the
// `host` and leads it; a friend's browser is a `guest`; a player on their own is `solo`. The leader decides everything
// the world has one of: the clock, the siege, a mission's stage, the giant's health. Everyone else shows what it decided.
//
// Code that directs the world asks leadsWorld() first and does nothing on a guest. Code that answers a player's press
// on a shared thing (ring the bell, light the shrine) calls act(), which runs the handler on the leader wherever the
// press was made. Alone, both cost a comparison and behave as if this file were not here.

import type { DamageKind, DamageSource } from '../GameMethods.ts';
import type { Mob } from '../ecs/entity.ts';
import type { ArrowShot } from '../game/enemyProjectiles.ts';
import type { Hazard } from '../game/mobHazards.ts';
import type { Point, Triple } from '../types/place.ts';
import { inCompany, me } from './players.ts';
import type { Player } from './players.ts';
import type { Line } from '../i18n/i18n.ts';

export type Role = 'solo' | 'host' | 'guest';
/** The player who acted: whoever pressed, at this browser or a friend's. */
export type Actor = Pick<Player, 'id' | 'x' | 'y' | 'z'>;
/** What an action was asked with. It may come from a friend's browser, so nothing is known of a field until it is checked. */
export type Asked = { readonly [field: string]: unknown } | null | undefined;
/** A number out of what was asked, and one that can be reckoned with. */
export const isNumber = (v: unknown): v is number => Number.isFinite(v);
type Handler = (args: Asked, by: Actor) => void;
type Send = (name: string, args: unknown) => boolean;

let role: Role = 'solo';
let toLeader: Send | null = null;
/** How far the leader's world clock stands ahead of this browser's, ms, as its last packets had it; 0 on the leader's own. */
let ahead = 0;
const handlers = new Map<string, Handler>();

/** Whether this browser decides what happens to the shared world. False only for a guest. */
export const leadsWorld = () => role !== 'guest';
/** Whether friends share this world now, so it stops for nobody. A host whose door is open and whose house is empty is alone. */
export const inSession = () => role === 'guest' || inCompany();

/**
 * Handle the action `name`, `system.action`, on the leader; one owner each. `args` came from a friend's browser, so check it
 * before using it. Returns the removal.
 */
export function onAct(name: string, fn: Handler) {
  if (handlers.has(name)) throw new Error(`net: "${name}" already has a handler`);
  handlers.set(name, fn);
  return () => { if (handlers.get(name) === fn) handlers.delete(name); };
}

/**
 * Do `name` to the shared world: at once when this browser leads it, by asking the leader when it does not. Nothing
 * comes back but whether it was run or sent; what changed arrives as shared state (net/shared.ts).
 * @param args plain JSON
 * @param by the player acting, when it is not the one at this browser (the leader running a friend's action)
 */
export function act(name: string, args: unknown = null, by: Actor | null = null): boolean {
  if (role === 'guest') return !!toLeader?.(name, args);
  const fn = handlers.get(name);
  if (!fn) return false;
  fn(args as Asked, by ?? me());
  return true;
}

export const leaderAhead = () => ahead;
export const setLeaderAhead = (ms: number) => { ahead = ms; };

/** The session (net/) sets the role, and for a guest how an action reaches the leader. */
export function setNetRole(next: Role, send: Send | null = null) {
  role = next;
  ahead = 0;
  toLeader = next === 'guest' ? send : null;
}

/**
 * What the session does for the game's own systems, each null while the player is alone (net/mobSync.ts fills most in).
 * A mob another browser runs carries `remote: true`: it is drawn and struck here, and moved, fed and killed there.
 */
interface Session {
  /** A blow landed here on a remote mob. */
  hit(mob: Mob, damage: number, type: DamageKind, source?: DamageSource): void;
  /** A mob run here struck the friend `prey`. */
  strike(prey: number, attack: { id: number; type: string; damage: number; position: Triple }): void;
  /** An archer run here let fly. */
  arrow(from: Triple, to: Triple, shot?: ArrowShot): void;
  /** A mob run here put a mark on the ground or threw fire (game/mobHazards.ts castHazard). */
  hazard(h: Hazard): void;
  /** A mob run here died; answers whose kill it is for this browser's player. */
  killed(mob: Mob, source?: DamageSource): DamageSource | undefined;
  /** A hanging mob another browser runs is thrown from here (powers/bodies.ts). */
  throws(mob: Mob, way: { x: number; z: number }, size: number): void;
  /** This player's hand would close on a mob another browser runs: it is asked for, and run here once it comes. */
  takes(mob: Mob): void;
  /** A mob was bound into this player's squad. */
  taken(mob: Mob): void;
  /** Take a remote mob out of the world with no kill (game/retireMob.js). */
  retire(mob: Mob): void;
  /** Show the leader's notice on every friend's screen too. */
  tell(key: Line, kind: string): void;
  /** Whether a friend stands near (x, z), so a mob placed there has someone to walk it though the ground is not loaded here. */
  groundFor(x: number, z: number): boolean;
  /** Whether this browser fills the land round its player with mobs. */
  spawnsHere(): boolean;
  /** The dragon the leader flies began a move, `ms` before it lands (render/BossEntity.jsx). */
  dragonMove(move: string, at: Triple, ms: number): void;
  /** A spell left this player's hand. */
  cast(spell: string, from: Point, dir: Point): void;
  /** Whether a blow of this player's met a friend they are battling (net/duelRun.ts). */
  swing(at: Point, dir: Point, range: number, angle: number, kind: string): boolean;
  boltHits(at: Point, r: number): boolean;
  /** The middles of the friends this player is battling now, for a click to be aimed at (input/aimContext.ts). */
  rivals(): readonly Point[];
  /** The guest's own save, in place of the world's; set for as long as the page shows another's world. */
  save(position: Point): boolean;
}
export const net: { [K in keyof Session]: Session[K] | null } = {
  hit: null, strike: null, arrow: null, hazard: null, killed: null, taken: null, retire: null, tell: null, groundFor: null, spawnsHere: null,
  dragonMove: null, cast: null, swing: null, boltHits: null, rivals: null, throws: null, takes: null, save: null,
};
