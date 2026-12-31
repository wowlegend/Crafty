// codec.js — the state packet: where the players and the mobs near them are, sent about 20 times a second.
//
// It goes over the channel that never resends: a lost packet is replaced by the next, so every packet stands alone. It is
// kept under MAX_BYTES, one network packet, because a split one is lost if either half is. Everything read here came from
// another player's browser: a short, malformed or absurd packet decodes to null, and an absurd player to nobody, never to a NaN in the world.

import { DECOY } from '../game/mobPrey.ts';
import type { Point } from '../types/place.ts';

export const MAX_BYTES = 1150;
const MAGIC = 0xc7;
const HEAD = 28;
const PLAYER = 37;
const MOB = 18;
const BOSS = 16;
const POS = 32; // a mob's place is held to 1/32 m, relative to the packet's origin
const DECK = 512; // a place on a deck, to 1/512 m
const ACT = 16; // how far into a move, to 16 ms
const ANGLE = 65536 / (Math.PI * 2);
const BACKS = [undefined, 'giant', 'isle'] as const satisfies readonly DeckPlace['on'][]; // what a place on a deck is told by, from 1
const LURED = 255; // a mob's prey is a byte: 0 not said, else the player's id and one, or this
/** Mobs a packet can carry beside `n` players. */
export const mobRoom = (n: number) => Math.floor((MAX_BYTES - HEAD - BOSS - n * PLAYER) / MOB);

/** A player in a packet. `swings`, `casts` and `hurts` count, so a lost packet loses no swing. */
export interface PlayerState {
  id: number; x: number; y: number; z: number; yaw: number; pitch: number;
  /** P's bits. */
  flags: number;
  /** 0 to 1. */
  health: number;
  swings: number; /** Of the string, up to 15. */ step: number; /** Their guard: 0 down, 1 up, 2 so freshly up that it turns a blow. */ guard: number; casts: number; spell: number; hurts: number;
  /** Their rod: 0 put away, 1 out over the water, 2 bent by a fish. */
  rod?: number;
  /** On something that carries them: their feet and the way they look in its own space, which is what is true while it moves. */
  deck?: DeckPlace | null;
  /** The move of a fight they are in, which one it is since they came, and how far into it, ms (fight/friendFight.ts). */
  act?: number; acts?: number; actMs?: number;
}
export interface DeckPlace extends Point { yaw: number; /** Whose back it is, the giant's or the Isleback's (world/islebackHere.ts): the ship's decks (ship/ship.ts) for none. */ on?: 'giant' | 'isle' }
/** A mob in a packet; the last three in ms: left of a windup, left of a stagger, since its last strike. */
export interface MobState {
  id: number; x: number; y: number; z: number; rotation: number; health: number;
  /** M's bits. */
  flags: number;
  windup: number; stagger: number; struck: number;
  /** Whom it goes for: a player's id, DECOY, or undefined where it is not said. */
  prey?: number;
}
/** The dragon while it fights, `stagger` and `down` in ms left, and how near its balance is to breaking, 0 to 1. */
export interface BossState extends Point { yaw: number; stagger: number; down: number; strain?: number }
export interface State { seq: number; time: number; world: number; players: PlayerState[]; mobs: MobState[]; boss: BossState | null }

export const P = Object.freeze({ alive: 1, grounded: 2, dodging: 4, away: 16, heavy: 32, playing: 64, gliding: 128 });
/** The rest of a mob's bits count the blows it has taken, so that a page which hears only its health knows one from what burns it. */
export const M = Object.freeze({ aggro: 1, moving: 2, blow: 4 });
export const blowsIn = (flags: number) => flags & 0xfc;

const clamp = (v: number, lo: number, hi: number) => (v > lo ? (v < hi ? v : hi) : lo);
const byte = (v: number) => clamp(Math.round(v) || 0, 0, 255);

/** `state` as a packet, its mobs placed from `origin`. */
export function encodeState({ seq, time, world = 0, origin, players, mobs, boss = null }: Omit<State, 'world' | 'boss'> & { world?: number; origin: Point; boss?: BossState | null }): ArrayBuffer {
  const buf = new ArrayBuffer(HEAD + players.length * PLAYER + mobs.length * MOB + (boss ? BOSS : 0));
  const v = new DataView(buf);
  v.setUint8(0, MAGIC);
  v.setUint8(1, players.length);
  v.setUint8(2, mobs.length);
  v.setUint8(3, boss ? 1 : 0);
  v.setUint16(4, seq & 0xffff);
  // A byte of the head that was free: a page from before it takes no packet that is longer than it knows.
  v.setUint8(6, byte((boss?.strain ?? 0) * 255));
  v.setUint32(8, time >>> 0);
  const ox = Math.round(origin.x), oy = Math.round(origin.y), oz = Math.round(origin.z);
  v.setInt32(12, ox);
  v.setInt32(16, oy);
  v.setInt32(20, oz);
  v.setUint32(24, world >>> 0);
  let o = HEAD;
  for (const p of players) {
    v.setUint8(o, p.id);
    v.setUint8(o + 1, p.flags);
    v.setUint8(o + 2, byte(p.health * 255));
    v.setUint8(o + 3, p.swings & 255);
    v.setFloat32(o + 4, p.x);
    v.setFloat32(o + 8, p.y);
    v.setFloat32(o + 12, p.z);
    v.setInt16(o + 16, wrap(p.yaw) * ANGLE);
    v.setInt16(o + 18, clamp(p.pitch, -1.6, 1.6) * ANGLE);
    v.setUint8(o + 20, (p.step & 15) | (((p.rod ?? 0) & 3) << 4) | ((p.guard & 3) << 6));
    v.setUint8(o + 21, p.casts & 255);
    v.setUint8(o + 22, byte(p.spell));
    v.setUint8(o + 23, p.hurts & 255);
    v.setUint8(o + 24, byte(p.act ?? 0));
    v.setUint8(o + 25, (p.acts ?? 0) & 255);
    v.setUint8(o + 26, byte((p.actMs ?? 0) / ACT));
    if (p.deck) {
      v.setUint8(o + 28, 1 + BACKS.indexOf(p.deck.on));
      v.setInt16(o + 29, clamp(p.deck.x, -60, 60) * DECK);
      v.setInt16(o + 31, clamp(p.deck.y, -60, 60) * DECK);
      v.setInt16(o + 33, clamp(p.deck.z, -60, 60) * DECK);
      v.setInt16(o + 35, wrap(p.deck.yaw) * ANGLE);
    }
    o += PLAYER;
  }
  for (const m of mobs) {
    v.setUint32(o, m.id);
    v.setInt16(o + 4, clamp((m.x - ox) * POS, -32768, 32767));
    v.setInt16(o + 6, clamp((m.y - oy) * POS, -32768, 32767));
    v.setInt16(o + 8, clamp((m.z - oz) * POS, -32768, 32767));
    v.setUint8(o + 10, byte((wrap(m.rotation) + Math.PI) / (Math.PI * 2) * 255));
    v.setUint8(o + 11, m.flags);
    v.setUint16(o + 12, clamp(Math.ceil(m.health), 0, 65535));
    v.setUint8(o + 14, byte(m.windup / 4));
    v.setUint8(o + 15, byte(m.stagger / 16));
    v.setUint8(o + 16, byte(m.struck / 4));
    v.setUint8(o + 17, m.prey === DECOY ? LURED : m.prey !== undefined && m.prey >= 0 && m.prey < LURED - 1 ? m.prey + 1 : 0);
    o += MOB;
  }
  if (boss) {
    v.setFloat32(o, boss.x);
    v.setFloat32(o + 4, boss.y);
    v.setFloat32(o + 8, boss.z);
    v.setInt16(o + 12, wrap(boss.yaw) * ANGLE);
    v.setUint8(o + 14, byte(boss.stagger / 16));
    v.setUint8(o + 15, byte(boss.down / 16));
  }
  return buf;
}

/** An angle in [-pi, pi), 0 for anything that is not one. */
function wrap(a: number) {
  if (!Number.isFinite(a)) return 0;
  const t = (a + Math.PI) % (Math.PI * 2);
  return (t < 0 ? t + Math.PI * 2 : t) - Math.PI;
}

const LIMIT_XZ = 1e6, LIMIT_Y = 4096;
const sane = (x: number, y: number, z: number) => Math.abs(x) < LIMIT_XZ && Math.abs(z) < LIMIT_XZ && Math.abs(y) < LIMIT_Y; // NaN fails each
/** Bring a place that was worked out here to where every page will take it. */
export function hold(p: Point) {
  p.x = clamp(p.x, 1 - LIMIT_XZ, LIMIT_XZ - 1);
  p.y = clamp(p.y, 1 - LIMIT_Y, LIMIT_Y - 1);
  p.z = clamp(p.z, 1 - LIMIT_XZ, LIMIT_XZ - 1);
}

function deckAt(v: DataView, o: number): DeckPlace | null {
  const kind = v.getUint8(o);
  if (kind < 1 || kind > BACKS.length) return null;
  const at: DeckPlace = { x: v.getInt16(o + 1) / DECK, y: v.getInt16(o + 3) / DECK, z: v.getInt16(o + 5) / DECK, yaw: v.getInt16(o + 7) / ANGLE };
  const on = BACKS[kind - 1];
  if (on) at.on = on;
  return at;
}

const preyOf = (b: number) => (b === 0 ? undefined : b === LURED ? DECOY : b - 1);

/** The packet as encodeState took it, or null. */
export function decodeState(buf: unknown): State | null {
  if (!(buf instanceof ArrayBuffer) || buf.byteLength < HEAD || buf.byteLength > MAX_BYTES) return null;
  const v = new DataView(buf);
  const np = v.getUint8(1), nm = v.getUint8(2), nb = v.getUint8(3) === 1 ? 1 : 0;
  if (v.getUint8(0) !== MAGIC || buf.byteLength !== HEAD + np * PLAYER + nm * MOB + nb * BOSS) return null;
  const ox = v.getInt32(12), oy = v.getInt32(16), oz = v.getInt32(20);
  const out: State = { seq: v.getUint16(4), time: v.getUint32(8), world: v.getUint32(24), players: [], mobs: [], boss: null };
  let o = HEAD;
  for (let i = 0; i < np; i++, o += PLAYER) {
    const p = {
      id: v.getUint8(o), flags: v.getUint8(o + 1), health: v.getUint8(o + 2) / 255, swings: v.getUint8(o + 3),
      x: v.getFloat32(o + 4), y: v.getFloat32(o + 8), z: v.getFloat32(o + 12),
      yaw: v.getInt16(o + 16) / ANGLE, pitch: v.getInt16(o + 18) / ANGLE,
      step: v.getUint8(o + 20) & 15, rod: (v.getUint8(o + 20) >> 4) & 3, guard: v.getUint8(o + 20) >> 6, casts: v.getUint8(o + 21), spell: v.getUint8(o + 22), hurts: v.getUint8(o + 23),
      act: v.getUint8(o + 24), acts: v.getUint8(o + 25), actMs: v.getUint8(o + 26) * ACT,
      deck: deckAt(v, o + 28),
    };
    if (sane(p.x, p.y, p.z)) out.players.push(p); // one who makes no sense takes nobody else's place from them
  }
  for (let i = 0; i < nm; i++, o += MOB) {
    const m = {
      id: v.getUint32(o),
      x: ox + v.getInt16(o + 4) / POS, y: oy + v.getInt16(o + 6) / POS, z: oz + v.getInt16(o + 8) / POS,
      rotation: v.getUint8(o + 10) / 255 * Math.PI * 2 - Math.PI,
      flags: v.getUint8(o + 11), health: v.getUint16(o + 12),
      windup: v.getUint8(o + 14) * 4, stagger: v.getUint8(o + 15) * 16, struck: v.getUint8(o + 16) * 4, prey: preyOf(v.getUint8(o + 17)),
    };
    if (!sane(m.x, m.y, m.z)) return null;
    out.mobs.push(m);
  }
  if (nb) {
    out.boss = {
      x: v.getFloat32(o), y: v.getFloat32(o + 4), z: v.getFloat32(o + 8), yaw: v.getInt16(o + 12) / ANGLE,
      stagger: v.getUint8(o + 14) * 16, down: v.getUint8(o + 15) * 16, strain: v.getUint8(6) / 255,
    };
    if (!sane(out.boss.x, out.boss.y, out.boss.z)) return null;
  }
  return out;
}

/** Whether packet `seq` came after `last`, both 16-bit and wrapping. */
export const newer = (seq: number, last: number | null) => last === null || ((seq - last) & 0xffff) - 1 < 0x7fff;
