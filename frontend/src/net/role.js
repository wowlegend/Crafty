// role.js — who leads the world this browser is playing, and how a player asks the leader to change it.
//
// Friends share one world (docs/superpowers/decisions.d/2026-12-23-coop-shape.md): the browser that opened it is the
// `host` and leads it; a friend's browser is a `guest`; a player on their own is `solo`. The leader decides everything
// the world has one of: the clock, the siege, a mission's stage, the giant's health. Everyone else shows what it decided.
//
// Code that directs the world asks leadsWorld() first and does nothing on a guest. Code that answers a player's press
// on a shared thing (ring the bell, light the shrine) calls act(), which runs the handler on the leader wherever the
// press was made. Alone, both cost a comparison and behave as if this file were not here.

import { me } from './players.js';

let role = 'solo';
let toLeader = null;
const handlers = new Map();

/** Whether this browser decides what happens to the shared world. False only for a guest. */
export const leadsWorld = () => role !== 'guest';
/** Whether friends share this world now. */
export const inSession = () => role !== 'solo';

/**
 * Handle the action `name` on the leader. `fn(args, by)`: `args` came from a friend's browser, so check it before using
 * it; `by` is the player who acted, { id, x, y, z } (net/players.js), whoever that is. Returns the removal.
 * @param {string} name `system.action`, one owner each
 * @param {(args: any, by: object) => void} fn
 */
export function onAct(name, fn) {
  if (handlers.has(name)) throw new Error(`net: "${name}" already has a handler`);
  handlers.set(name, fn);
  return () => { if (handlers.get(name) === fn) handlers.delete(name); };
}

/**
 * Do `name` to the shared world: at once when this browser leads it, by asking the leader when it does not. Nothing
 * comes back; what changed arrives as shared state (net/shared.js).
 * @param {string} name
 * @param {any} [args] plain JSON
 * @param {object} [by] the player acting, when it is not the one at this browser (the leader running a friend's action)
 * @returns {boolean} whether it was run or sent
 */
export function act(name, args = null, by = null) {
  if (role === 'guest') return !!toLeader?.(name, args);
  const fn = handlers.get(name);
  if (!fn) return false;
  fn(args, by ?? me());
  return true;
}

/** The session (net/) sets the role, and for a guest how an action reaches the leader. */
export function setNetRole(next, send = null) {
  role = next;
  toLeader = next === 'guest' ? send : null;
}

/**
 * What the session does for the game's own systems, each null while the player is alone (net/mobSync.js fills them in).
 * A mob another browser runs carries `remote: true`: it is drawn and struck here, and moved, fed and killed there.
 *   hit(entity, damage, type, source): a blow landed here on a remote mob
 *   strike(prey, attack): a mob run here struck the friend `prey`
 *   arrow(from, to, { damage, owner, speed }): an archer run here let fly
 *   hazard(h): a mob run here put a mark on the ground or threw fire (game/mobHazards.js castHazard)
 *   killed(entity, source) -> source: a mob run here died; answers whose kill it is for this browser's player
 *   taken(entity): a mob was bound into this player's squad
 *   spawnsHere() -> boolean: whether this browser fills the land round its player with mobs
 *   retire(entity): take a remote mob out of the world with no kill (game/retireMob.js)
 *   tell(key, kind): show the leader's notice on every friend's screen too
 *   groundFor(x, z) -> boolean: a friend stands near (x, z), so a mob placed there has someone to walk it though the
 *     ground is not loaded here
 *   dragonMove(windup): the dragon the leader flies began a move (render/BossEntity.jsx)
 *   cast(spell, from, dir): a spell left this player's hand
 *   swing(at, dir, range, angle, kind) -> boolean, boltHits(at, r) -> boolean: a blow of this player's met a friend they
 *     are battling (net/duelRun.js)
 *   save(position): the guest's own save, in place of the world's; set for as long as the page shows another's world
 */
export const net = { hit: null, strike: null, arrow: null, hazard: null, killed: null, taken: null, retire: null, tell: null, groundFor: null, spawnsHere: null, dragonMove: null, cast: null, swing: null, boltHits: null, save: null };
