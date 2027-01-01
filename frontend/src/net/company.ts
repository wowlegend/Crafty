// company.ts: what the rest of the game may know of the session without the session: whether friends share this world, who leads it, and what
// the session lends. It asks nothing of anybody, so the store and the rules may read it; role.ts and players.ts write it.
import type { DamageKind, DamageSource, Judged } from '../GameMethods.ts';
import type { EntityId, Mob } from '../ecs/entity.ts';
import type { ArrowShot } from '../game/enemyProjectiles.ts';
import type { Hazard } from '../game/mobHazards.ts';
import type { Line } from '../i18n/i18n.ts';
import type { Point, Triple } from '../types/place.ts';

export type Role = 'solo' | 'host' | 'guest';
/** Who this browser is in the world, and how many friends are in it or on their way. */
export const company = { role: 'solo' as Role, friends: 0,
  /** What a server that leads this world for strangers hears of a press (net/shared.ts LED_ACTS); null where a player leads it, who hears all. */
  hears: null as ReadonlySet<string> | null,
  /** A guest who has never played: their own first night is still ahead of them (net/boot.tsx). */
  firstGame: false,
  /** What a guest's title says instead of Continue: whose world it is, null where it is open to all, and who this player is in it. */
  visit: null as { to: string | null; as: string } | null,
  /** A guest who was in this world a moment ago and is stood where they were: on their feet somewhere, or aboard the ship, wherever she lies by now. */
  cameBack: null as 'ashore' | 'aboard' | null,
  /** A guest who comes in for the first time while the host is on the ship: she may be a hundred metres up, and a long way on by the time they are there. */
  toShip: false };

/** Whether this browser decides what happens to the shared world. False only for a guest. */
export const leadsWorld = () => company.role !== 'guest';
/** Whether this world answers the action `name`, or any that starts `name.`: what it does not hear is neither offered nor pointed at. */
export const worldHears = (name: string) => !company.hears || company.hears.has(name) || [...company.hears].some((n) => n.startsWith(`${name}.`));
/** Whether this browser visits a world that a server leads for strangers. */
export const amongStrangers = () => company.role === 'guest' && !!company.hears;
/** Whether friends share this world now, so it stops for nobody. A host whose door is open and whose house is empty is alone. */
export const inSession = () => company.role === 'guest' || company.friends > 0;

/**
 * What the session does for the game's own systems, each null while the player is alone (net/mobSync.ts fills most in).
 * A mob another browser runs carries `remote: true`: it is drawn and struck here, and moved, fed and killed there.
 */
interface Session {
  /** A blow landed here on a remote mob. */
  hit(mob: Mob, damage: number, type: DamageKind, source?: DamageSource, seeps?: boolean, how?: Judged): void;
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
  /** Whether the mob of this id lives and another browser runs it, near this player or far. */
  runs(id: EntityId): boolean;
  /** Show the leader's notice on every friend's screen too. */
  tell(key: Line, kind: string): void;
  /** Whether a friend stands near (x, z), so a mob placed there has someone to walk it though the ground is not loaded here. */
  groundFor(x: number, z: number): boolean;
  /** Whether this browser fills the land round its player with mobs. */
  spawnsHere(): boolean;
  /** The dragon the leader flies began a move, `ms` before it lands (dragon/Dragon.tsx). */
  dragonMove(move: string, at: Triple, ms: number): void;
  /** Whether a blow of this player's met a friend they are battling (net/duelRun.ts). */
  swing(at: Point, dir: Point, range: number, angle: number, kind: string): boolean;
  boltHits(at: Point, r: number): boolean;
  /** The middles of the friends this player is battling now, for a click to be aimed at (input/aimContext.ts). */
  rivals(): readonly Point[];
  /** Whether the ground at (x, z) is everybody's, in a world open to strangers, so that nobody builds or digs there; with `y`, whether that cell is
   *  land that stays whole too (world/common.ts). */
  common(x: number, z: number, y?: number): boolean;
  /** The guest's own save, in place of the world's; set for as long as the page shows another's world. */
  save(position: Point): boolean;
  /** That save's world, once it has one. */
  home(): string | null;
}
export const net: { [K in keyof Session]: Session[K] | null } = {
  hit: null, strike: null, arrow: null, hazard: null, killed: null, taken: null, retire: null, runs: null, tell: null, groundFor: null, spawnsHere: null,
  dragonMove: null, swing: null, boltHits: null, rivals: null, throws: null, takes: null, common: null, save: null, home: null,
};
