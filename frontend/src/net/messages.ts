/**
 * Every message friends' browsers send each other over the pipe that loses nothing (net/link.ts), by its `t`. Keys are a letter
 * or two because a busy fight sends hundreds a second. The state packet, which may be lost, is net/codec.ts.
 *
 * What is sent is typed whole. What arrives is `Heard`: it came from another player's browser, so each part is unknown until
 * the handler has looked at it, and one that is used unlooked at does not compile.
 */
import type { DamageKind } from '../GameMethods.ts';
import type { SHARED_MOMENTS, SHARED_STATE } from './shared.ts';
import type { GameState, Chest } from '../store/gameState.ts';
import type { HazardKind } from '../game/mobHazards.ts';
import type { Triple } from '../types/place.ts';
import type { Way, WayName } from './ways.ts';

/** What both browsers must speak: a build that changes a message's meaning adds one, and the two are told to reload. What
 *  else must agree is worked out from the game itself (net/sameGame.ts). */
export const SPEAKS = 5;

/** A player: 0 leads the world, a friend is 1 to 255. */
export type PlayerId = number;
export type NamePair = [adjective: number, noun: number];
export interface Card { name: NamePair; colour: number }
/** Somebody in the world; `a`: a program plays them (src/open/body.ts), and everybody is shown so. */
export type Named = { id: PlayerId; a?: true } & Card;
/** A cell of the world, 'x_y_z', and the block now there; null for the ground as it was made. */
export type CellEntry = [key: string, block: number | null];
/** A mob as another browser needs it, to draw it or to run it (net/mobSync.ts packMob). */
export interface PackedMob { id: number; y: string; f: Record<string, unknown> }
export type PackMember = [type: string, at: Triple, yaw: number, struck?: number, /** How much larger than its kind, when a Heart has made it so. */ size?: number, /** 1: a starlit one. */ starlit?: number];
export type SharedState = Pick<GameState, typeof SHARED_STATE[number]>;

export interface Messages {
  // Coming in and going out
  /** The friend's: what it speaks, and the game it holds (net/sameGame.ts). */
  hello: { v: number; g: string; /** To a world that leads itself (src/open/), which has no door that asked: whose they are, told to nobody, and their card. */ who?: string; card?: Card };
  welcome: { v: number; id: PlayerId; colour: number; players: Named[]; state: SharedState; world: object; at: { x: number; y: number; z: number } | null; /** That is on the ship. */ aboard?: boolean; slot: string | null; level: number; /** The world leads itself, and is open to strangers (src/open/). */ led?: boolean; /** Such a world's own name. */ name?: string; /** How much they built stands there on ground of theirs. */ mine?: number; /** They started this village: the hours of its copies, and how many blocks stood. */ copies?: [at: number, blocks: number][]; /** Some of what others built there is not told, as this player asked. */ less?: true };
  /** 'gone', 'removed': of a village, whose link is an old one, or that they were put out of. */
  no: { why: 'version' | 'full' | 'gone' | 'removed' };
  /** Their world stands and they are in it. */
  here: object;
  join: { f: Named };
  left: { i: PlayerId; /** Their line broke: they did not go home. */ l?: boolean; /** Their page went, and may only be loading again. */ p?: boolean };
  /** Why; 'back': the host's page goes and may be here again in a moment, at the door `c` (net/leftOpen.ts); 'page': a friend's does. */
  bye: { r: string; c?: string };
  /** The host's, to whoever is in: its door has a new code from here on. */
  door: { c: string };

  // How a player looks and what they show; `i` is whose, which a friend leaves out of their own
  look: { i?: PlayerId; w: string | null; l: number; b: string | null; /** How much stronger their weapon was made (game/plus.ts). */ p?: number; /** Which hero they are (game/heroes.ts). */ h?: number; /** What of their armour is seen (game/armour.ts). */ a?: string; /** The colours of their cloth, skin and hair (game/looks.ts). */ c?: string };
  /** Their page went out of sight, or is back. A phone stops it whole a moment later, so it is no matter for the state packets, which may be lost. */
  away: { v: boolean };
  emote: { i?: PlayerId; k: string };
  ping: { i?: PlayerId; p: Triple };
  pack: { i: PlayerId; a: PackMember[] };
  /** What they do beside walking and fighting (net/ways.ts), null once it is over. */
  way: { i: PlayerId; k: WayName; a: Way | null };
  /** In a world open to strangers, to its server alone: what this player does about another. From it, 'hide': somebody they hid is back. */
  about: { i: PlayerId; /** With `copies`: the hours of a village's copies, and how many blocks stood in each. */ c?: [at: number, blocks: number][]; y: 'hide' | 'show' | 'report' | 'copies' | /** Who built the block nearest to them is reported, and none of it is to be seen. */ 'builds' | /** All that is built is to be seen again. */ 'allBuilds'
    | /** Of whoever started a village: `i` goes and stays away; a new link; it is again as in the copy of the hour `i`; and it goes for good. */ 'out' | 'link' | 'back' | 'end'; /** The village's new link, to all in it. */ n?: string };
  /** Somebody has just come in: say again what stands and is worn. */
  again: object;
  /** What this player's powers and weapons put on stage (powers/mirror.ts): the notes, and the place they are counted from. */
  fx: { i: PlayerId; o: Triple; a: (readonly number[])[] };

  // The world
  // `p`: where the friend stood, by a line that may bring it late (net/relay.ts).
  /** Do `n` to it, on the leader (net/role.ts act). */
  act: { n: string; a: unknown; p?: Triple };
  /** `w`: what each cell held when they struck it. */
  dig: { c: CellEntry[]; w?: (number | null)[]; p?: Triple };
  /** Cells as the leader has them; `b` is whose change it was. `x`, to the friend `b` alone: those that stand as they asked and yet not by
   *  their hand, since somebody was there first, so that what their page paid them for it goes back. */
  cells: { c: CellEntry[]; b: PlayerId; x?: string[] };
  /** A chest put down, `r`, taken away, null, or what each item in it changed by, `d`. */
  stow: { k: string; r?: Chest | null; d?: Record<string, number>; p?: Triple };
  /** The chest as the leader has it. `x`, to the friend `b` alone: what their bag gave for each item that the chest did not
   *  take, or, below 0, took that the chest did not hold. */
  chest: { k: string; r: Chest | null; b: PlayerId; x?: Record<string, number> };
  clock: { v: number };
  world: { v: Partial<SharedState> };
  notice: { k: string; y: string };
  moment: { n: typeof SHARED_MOMENTS[number]; a: unknown[] };
  /** The dragon began move `m` at `a`, `w` ms before it lands. */
  dragon: { m: string; a: Triple; w: number };

  // The mobs: `o` runs it
  mob: { o: PlayerId; m: PackedMob; p: Triple };
  gone: { id: number };
  /** Run it from here on: its turn `r`, health, whether it is after someone, ms left of its windup. */
  give: { to: PlayerId; m: PackedMob; p: Triple; r: number; h: number; a: boolean; w: number };
  /** The leader's word on what it is here for. */
  lead: { id: number; f: Record<string, unknown> };
  retire: { id: number };
  /** A blow: damage, kind, whether the player's own, shove, ms of stagger, whether that broke its windup, [slow, ms]; `b` whose;
   *  `a` when it was made to turn on someone; `h` whether it was a great one, where that was asked, `n` that they would have it (GameMethods Judged); `p` they parried it. */
  hit: { id: number; d: number; y: DamageKind; o?: boolean; q?: boolean; a?: boolean; k: [x: number, z: number] | null; g?: [x: number, z: number] | null; s: number; w: boolean; l: [mult: number, ms: number] | null; h?: boolean; n?: boolean; p?: boolean | undefined; b?: PlayerId };
  /** What its body holds: ms left of each element (net/holdSync.ts HELD), its size, the share of its health its ice takes when it
   *  breaks, which way it was thrown, if it was, and `u` when what lifted it was a blade and not the void. */
  holds: { id: number; h: number[]; z: number; i: number; f: [x: number, z: number, size: number] | null; u?: boolean };
  /** It died: `b` killed it, -1 for nobody. */
  kill: { id: number; b: PlayerId; p: Triple };
  /** It struck player `to`, from `p`. */
  strike: { id: number; to: PlayerId; y: string; d: number; p: Triple };
  /** An archer let fly from `p` at `q`: damage, the archer, metres a second. */
  arrow: { p: Triple; q: Triple; d?: number; o?: number; v?: number };
  /** A mob put a mark on the ground or threw fire (game/mobHazards.ts), `k` at `p`: reach, ms to its strike, damage, the mob;
   *  where it comes from, ms its fire burns, ms between burns, how high it flies, what a burn costs. */
  hazard: { k: HazardKind; p: Triple; r?: number; w?: number; d?: number; o: number | null; f: Triple | null; l?: number; i?: number; h?: number; b?: number };
  /** All that a page has to say of blows for a moment, to a server that leads the world and counts every word. */
  blows: { a: ({ t: 'hit' } & Messages['hit'] | { t: 'holds' } & Messages['holds'])[] };
  /** It was bound into the squad of whoever says so, or of `b` when the leader passes it on. */
  bound: { id: number; b?: PlayerId };
  /** The leader's word to the others that player `b` bound it: whoever fought it too has its twin (net/twins.ts). */
  twin: { id: number; b: PlayerId };
  /** Not so: somebody else had bound it first. To its runner's leader, `b` is whose word that answers. */
  lost: { id: number; b?: PlayerId };
  /** A player's hand is to carry it, so give it to them: `b` whose, when the leader passes it on. */
  take: { id: number; b?: PlayerId };
}

export type Kind = keyof Messages;
export type Message = { [T in Kind]: { t: T } & Messages[T] }[Kind];
/** A message as it arrived. */
export type Heard<T extends Kind> = { [K in keyof Messages[T]]?: unknown };
export type Handlers = { [T in Kind]?: (from: PlayerId, msg: Heard<T>) => void };

/** Hand `msg` to the handler of its kind; false when `handlers` has none. */
export function dispatch(handlers: Handlers, from: PlayerId, msg: { t: string }): boolean {
  if (!Object.hasOwn(handlers, msg.t)) return false;
  (handlers[msg.t as Kind] as (from: PlayerId, msg: object) => void)(from, msg);
  return true;
}

/** Whether `p` is a place in the world: three numbers, none of them absurd. */
export const isPlace = (p: unknown): p is Triple => Array.isArray(p) && p.length === 3 && p.every((v) => Number.isFinite(v) && Math.abs(v) < 1e6);
export const isInt = (v: unknown): v is number => Number.isInteger(v);
export const isNumber = (v: unknown): v is number => Number.isFinite(v);
export const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
