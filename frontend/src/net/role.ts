// role.js — who leads the world this browser is playing, and how a player asks the leader to change it.
//
// Friends share one world (docs/superpowers/decisions.d/2026-12-23-coop-shape.md): the browser that opened it is the
// `host` and leads it; a friend's browser is a `guest`; a player on their own is `solo`. The leader decides everything
// the world has one of: the clock, the siege, a mission's stage, the giant's health. Everyone else shows what it decided.
//
// Code that directs the world asks leadsWorld() first and does nothing on a guest. Code that answers a player's press
// on a shared thing (ring the bell, light the shrine) calls act(), which runs the handler on the leader wherever the
// press was made. Alone, both cost a comparison and behave as if this file were not here.

import { company, worldHears, type Role } from './company.ts';
import { story } from '../game/road.ts';
import { me, type Player } from './players.ts';

export { inSession, leadsWorld, net, worldHears, type Role } from './company.ts';

/** The player who acted: whoever pressed, at this browser or a friend's. */
export type Actor = Pick<Player, 'id' | 'x' | 'y' | 'z'>;
/** What an action was asked with. It may come from a friend's browser, so nothing is known of a field until it is checked. */
export type Asked = { readonly [field: string]: unknown } | null | undefined;
/** A number out of what was asked, and one that can be reckoned with. */
export const isNumber = (v: unknown): v is number => Number.isFinite(v);
type Handler = (args: Asked, by: Actor) => void;
type Send = (name: string, args: unknown) => boolean;

let toLeader: Send | null = null;
/** How far the leader's world clock stands ahead of this browser's, ms, as its last packets had it; 0 on the leader's own. */
let ahead = 0;
const handlers = new Map<string, Handler>();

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
 * comes back but whether it was run or sent, which it is not in a world that does not hear it; what changed arrives as shared state (net/shared.ts).
 * @param args plain JSON
 * @param by the player acting, when it is not the one at this browser (the leader running a friend's action)
 */
export function act(name: string, args: unknown = null, by: Actor | null = null): boolean {
  if (company.role === 'guest') return worldHears(name) && !!toLeader?.(name, args);
  const fn = handlers.get(name);
  if (!fn) return false;
  fn(args as Asked, by ?? me());
  return true;
}

export const leaderAhead = () => ahead;
export const setLeaderAhead = (ms: number) => { ahead = ms; };

/** The session (net/) sets the role, and for a guest how an action reaches the leader, and which it hears where not all. */
export function setNetRole(next: Role, send: Send | null = null, hears: ReadonlySet<string> | null = null) {
  company.role = next;
  company.hears = hears;
  story.told = worldHears('missions');
  ahead = 0;
  toLeader = next === 'guest' ? send : null;
}
