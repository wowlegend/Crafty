// stage.ts: what the powers have on stage. Records in module state, on the world's clock: things flying, things on the
// ground, one-off pictures, and what is due later. powers/spells.ts and deeds.ts write them, PowersRig.tsx steps and draws
// them; nothing here touches React.
import type { EntityId, Mob } from '../ecs/entity.ts';
import type { Point } from '../types/place.ts';
import { worldNow } from '../game/worldClock.ts';
import type { Element, Tint } from './elements.ts';
import type { By } from './states.ts';
import type { PlayerId } from '../net/messages.ts';

/** What anything on stage says of friends (mirror.ts). */
export interface Mirrored {
  /** The friend whose browser put it here: it is seen here and does nothing, for theirs does it. */
  theirs?: PlayerId;
  /** Friends have been told of it, or their own pages make it. */
  told?: boolean;
}
/** `hush`: what is shown and heard now, every friend's page makes for itself. `theirs`: it is a friend's doing, so it moves this player's view less. */
export const stage = { hush: false, theirs: false };
/** Sounds, and ice on the sea, still to be told to friends; mirror.ts empties it, and keeps it shut while there are none. */
export const asides: { open: boolean; list: (readonly number[])[] } = { open: false, list: [] };
export function aside(make: () => readonly number[]) { if (asides.open && !stage.hush && asides.list.length < 40) asides.list.push(make()); }
/** Put `it` on `list`; past `most` its owner's oldest makes way, and nobody else's: not one that `stays`, while there is another. */
export function stand<T extends Mirrored>(list: T[], most: number, it: T, stays?: (o: T) => boolean) {
  const own = list.filter((o) => o.theirs === it.theirs);
  if (own.length >= most) list.splice(list.indexOf(own.find((o) => !stays?.(o)) ?? own[0]), 1);
  list.push(it);
}

export interface Picture extends Point, Mirrored {
  kind: 'bolt' | 'ring' | 'flash' | 'burst' | 'steam' | 'shards' | 'splash' | 'implode' | 'arrive' | 'depart' | 'crescent' | 'spike' | 'grow' | 'motes';
  el: Tint;
  at: number;
  life: number;
  /** Its reach, or its size. */
  r: number;
  /** Where a bolt ends; which way a blade goes. */
  tx?: number; ty?: number; tz?: number;
  seed: number;
}
/** The player's own on `list` are gone at once; what friends put there stays. */
export function clearOwn(list: Mirrored[]) { for (let i = list.length - 1; i >= 0; i--) if (list[i].theirs === undefined) list.splice(i, 1); }
const CAP = 96;
export const pictures: Picture[] = [];
/** Handed to the drawing once each, for what is thrown out and forgotten (sparks, smoke, debris). */
export const fresh: Picture[] = [];
export function show(kind: Picture['kind'], el: Tint, at: Point, life: number, r: number, to?: Point) {
  const p: Picture = { kind, el, x: at.x, y: at.y, z: at.z, at: worldNow(), life, r, seed: Math.random(), told: stage.hush, ...(to && { tx: to.x, ty: to.y, tz: to.z }) };
  if (pictures.length >= CAP) pictures.shift();
  pictures.push(p);
  if (fresh.length < CAP) fresh.push(p);
  return p;
}

/** A spell on its way. */
export interface Flight extends Point, Mirrored {
  kind: 'ball' | 'spear' | 'star' | 'crescent' | 'rock' | 'seed' | 'beast';
  el: Tint;
  vx: number; vy: number; vz: number;
  born: number;
  life: number;
  /** Metres it reaches round its middle. */
  r: number;
  hit: Set<EntityId>;
  dragon?: boolean;
  /** A mission's own thing has taken its blow. */
  rang?: boolean;
  /** It has met the other player of a friendly battle, and counts once. */
  rival?: boolean;
  /** What it is worth, on the caster's light blow; 0 for a friend's, which only shows. */
  worth: number;
  by: By;
  size: number;
  /** The way a crescent leans: 0 lies flat, a quarter turn stands. */
  tilt?: number;
  over?: boolean;
}
export const flights: Flight[] = [];

/** An element on the ground. */
export interface Patch extends Point { el: Element; r: number; from: number; until: number; by: By; seed: number; tick: number; theirs?: PlayerId; /** How long friends were told that it lies there. */ toldTill?: number }
export const patches: Patch[] = [];
const PATCHES = 28;
export function lay(el: Element, at: Point, r: number, ms: number, by: By, theirs?: PlayerId) {
  const now = worldNow();
  const same = patches.find((p) => p.el === el && p.theirs === theirs && Math.hypot(p.x - at.x, p.z - at.z) < p.r * 0.7 && Math.abs(p.y - at.y) < 1.5);
  if (same) { same.until = Math.max(same.until, now + ms); same.r = Math.max(same.r, r); return same; }
  const own = patches.filter((p) => p.theirs === theirs);
  if (own.length >= (theirs === undefined ? PATCHES : PATCHES / 2)) patches.splice(patches.indexOf(own.reduce((o, p) => (p.until < o.until ? p : o))), 1);
  const p: Patch = { el, x: at.x, y: at.y, z: at.z, r, from: now, until: now + ms, by, seed: Math.random(), tick: 0, theirs };
  patches.push(p);
  return p;
}

const due: { at: number; act: () => void }[] = [];
export function later(ms: number, act: () => void) { due.push({ at: worldNow() + ms, act }); }
/** The most a frame does of what is due: a long chain goes on in the next. */
const A_FRAME = 10;
export function runDue() {
  const now = worldNow();
  for (let n = 0, i = 0; i < due.length && n < A_FRAME;) {
    if (due[i].at > now) { i += 1; continue; }
    const [d] = due.splice(i, 1);
    n += 1;
    d.act();
  }
}

export function clearStage() { pictures.length = fresh.length = flights.length = patches.length = due.length = asides.list.length = 0; }
/** Its middle: a body's fields are at its feet. */
export const middle = (e: Mob, h: number): Point => ({ x: e.position.x, y: e.position.y - 0.5 + h * 0.6, z: e.position.z });
