// hero.ts: the player as one who fights: the body that strikes and is struck, what it holds, where it looks and stands, and since when. The parts
// of the fight read and write it (foes.ts, hand.ts, edge.ts, ourBlows.ts, theirBlows.ts); playerFight.ts puts them together and steps them.
import type { RigidBody } from '@dimforge/rapier3d-compat';
import type { Mob } from '../ecs/entity.ts';
import { worldNow } from '../game/worldClock.ts';
import type { Style } from '../game/weapons.ts';
import { Bend } from './bend.ts';
import { filled, stageOf } from './charge.ts';
import { makeFighter, person, wrap, type Fighter } from './fighter.ts';
import type { Kit } from './heroKit.ts';
import { Shake } from './shake.ts';
import { PARRY_MS } from './strike.ts';
import type { Blow, Move, Vec3 } from './types.ts';

/** What the game does for a blow that landed: the damage, the weapon's art, the pay. */
export interface Books {
  /** `share` of the weapon's own damage, on this one. Says whether that killed it, broke its footing or slid off it. */
  hurt(e: Mob, share: number, blow: Blow, move: Move): 'killed' | 'broke' | 'immune' | null;
  /** Would `share` of it be the end of this one? */
  ends?(e: Mob, share: number): boolean;
  /** Whether a blow gets from `from`, the soles, to this one, or a wall stops it. */
  reaches?(e: Mob, from: Vec3): boolean;
  /** The same of a great one, whom an edge met at `met`. */
  reachesGreat?(from: Vec3, met: Vec3): boolean;
  /** Whether open air lies between the eye over `from`, the soles, and this one's head. */
  sees?(e: Mob, from: Vec3): boolean;
  /** The way to a rival near `from`, the soles, no more than `wide` off `way`, as a body yaw: a rival is no monster of `gather`. */
  toward?(from: Vec3, way: number, wide: number): number | null;
  /** Once a swing, as its edge goes live: the dragon, a bell, a friend, the arts that reach past the blade. True where it struck the monsters too. */
  swung(move: Move): boolean;
  /** The hand goes for a new blow: what it threw had better be back in it. */
  takes?(): void;
  /** And once it has gone through all it will. */
  over(): void;
  /** What runs on past the blade of this move, now that it is as far out or as low as it goes, from `at` along `way`: it shows and sounds from here. */
  runs?(move: Move, at: Vec3, way: { x: number; z: number }, soles: number): Runs | null;
}
/** A blow that goes further than its blade: out ahead of a spear's point, `wide` metres across, or all round where a hammer fell. */
export interface Runs { ring: boolean; far: number; wide: number; /** Of what the blade itself does. */ share: number; toss: number; /** Metres a second, where it is no faster than it is seen to go. */ pace?: number; /** Whoever stands within the blade's own reach is the blade's, until it is through. */ blade?: true }
/** What the body is seen to do: a clip by its name. */
export interface Deed { name: string; at: number; until: number; /** Its pace; none is the clip's own (motion/casts.ts). */ rate?: number }

export class Hero {
  readonly me = makeFighter('me', 0, { shape: person(1.65, 0.5), mass: 0.85 });
  readonly shake = new Shake();
  readonly bend = new Bend();
  kit: Kit | null = null;
  books: Books | null = null;
  /** What its upper body wears while its legs do as they will. */
  wears: string | null = null;
  clock = 0;
  /** The last moment it fought, seconds of its own clock: the arms come down some time after. */
  busy = -1e9;
  /** When the player last struck, guarded or was struck. */
  fought = -1e9;
  /** The view's pitch, and the way it looks. */
  pitch = 0;
  look = 0;
  /** The way the player walks, body yaw; null while they stand. */
  going: number | null = null;
  /** The player is seen from behind (fightView.ts): the body turns to whom it fights, wherever the eye looks. */
  behind = false;
  /** The hero stands on their own feet: no saddle, sail, water or beast's body, where the old ways of striking hold. */
  feet = false;
  /** What the body is about while its feet are not on the ground to fight: 'swim', 'hang', 'climb', 'ride', or nothing. */
  doing = '';
  /** Deep water has the body, or its mount's. */
  afloat = false;
  /** The height of the water it swims in where that is no open sea: a flooded room's. */
  pool: number | null = null;
  grounded = true;
  /** The moving body that carries it, a giant's shell. */
  shell: RigidBody | null = null;
  /** How fast it rises, m/s. */
  rises = 0;
  /** The weapon drags the hero down: the controller lets them fall fast. */
  drop = false;
  /** How long the feet have been off the ground, and how long they have run, seconds. */
  airborne = 0;
  ran = 0;
  /** What is left of a dodge, ms. */
  dodging = 0;
  /** The guard's button is down, whoever has the controls. */
  private guardDown = false;
  /** The guard is held, and since when; and when the last blow was begun: the newer of the two wins. */
  guardHeld = false;
  guardAsked = -1e9;
  cutAt = -1e9;
  /** A parry or a slipped blow has left `who` open to this move. */
  open: { until: number; move: string; who: Fighter } | null = null;
  /** What its hands are at that is no blow of the new fight: a spell, a dig, a throw, a swing from the saddle. */
  deed: Deed | null = null;

  get style(): Style { return this.kit?.style ?? 'sword'; }
  /** It has all it needs to fight, on its own feet or not. */
  get able() { return !!this.kit; }
  get ready() { return this.feet && this.able; }
  /** Whether what the last blow did to the hero leaves in their hands what they hold back: a light one does. */
  get steadfast() { return this.ready && (!this.me.reaction || this.me.reaction.kind === 'flinch'); }
  /** Not out on their feet from a blow, or no longer. */
  get free() { const r = this.me.reaction; return !r || r.ms > (r.kind === 'flinch' ? 160 : r.kind === 'stagger' || r.kind === 'reel' ? 620 : 1e9); }
  /** Knocked off their feet, and not up again: a roll is the quick way. */
  get lies() { return this.me.reaction?.kind === 'knockdown'; }
  /** The next light blow is the great answer to one who was left open. */
  get opening() { return !!this.open && this.clock < this.open.until && !this.open.who.dead; }
  /** It ends someone: how far through, 0 to 1 at the blow and on to 2 at the end; 0 while it does not. */
  get ending() { const { move: m, ms } = this.me; return m?.clip !== 'finish' ? 0 : ms < m.live[0][0] ? Math.max(0.01, ms / m.live[0][0]) : 1 + (ms - m.live[0][0]) / (m.end - m.live[0][0]); }
  /** How far the great blow that is held for has come, 0 to 3; and how much of all it can hold is in it, 0 to 1. */
  get stage() { const { move: m, ms } = this.me; return m?.clip === 'charge' ? stageOf(ms) : 0; }
  get filled() { const { move: m, ms } = this.me; return m?.clip === 'charge' ? filled(ms) : 0; }
  /** The guard as a friend's page is told it: 0 down, 1 up, 2 so freshly up that it turns a blow. */
  get guarding(): 0 | 1 | 2 { const { up, since } = this.me.guard; return !up ? 0 : since <= PARRY_MS ? 2 : 1; }

  /** The body does `name`, a clip of the hero's (motion/packs/hero-life, hero-cast), once, or for `ms` where it is a loop. */
  act(name: string, ms = 0, rate?: number) { const at = worldNow(); this.deed = { name, at, until: ms ? at + ms : 0, rate }; }
  /** The way the body faces for whoever watches it, as a camera's yaw: at whom it fights, from behind; else where its player looks. */
  facing(look: number) { return this.ready && this.behind ? wrap(this.me.yaw - Math.PI) : look; }

  /** `fresh`: it is pressed now, and no key that was down already and says so again: a pause would else make a parry of any guard. */
  guard(on: boolean, fresh = true) {
    this.guardDown = on;
    if (on === this.guardHeld) return;
    this.guardHeld = on;
    if (!on) return;
    this.busy = this.fought = this.clock;
    this.guardAsked = fresh ? this.clock : -1e9;
    if (this.me.move?.clip === 'parry') this.me.move = null; // raised anew for the next of them
  }
  /** Nobody is at the controls for a while, in a film or behind a page: the guard waits. */
  waits() { this.guardHeld = false; }
  /** They are back: a guard whose button was never let go goes up again, and is no fresh one. */
  resumes() { if (this.guardDown && !this.guardHeld) { this.guardHeld = true; this.guardAsked = -1e9; } }
  /** The guard that is held goes up, if nothing the hero is about keeps it down; true where it does now. */
  raise(): boolean {
    const { me } = this, m = me.move;
    if (!this.guardHeld || me.guard.up || this.dodging || !this.free || m?.clip === 'parry') return false;
    if (m?.live.length && !(me.ms < m.live[0][0] - 40 && this.guardAsked > this.cutAt) && me.ms < m.out) return false;
    me.guard.up = true; me.guard.since = (this.clock - this.guardAsked) * 1000; me.reaction = null;
    if (m?.live.length || m?.clip === 'charge') me.move = null;
    return true;
  }
}
