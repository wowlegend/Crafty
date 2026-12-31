// stage.ts: what the powers have on stage. Records in module state, on the world's clock: things flying, things on the
// ground, one-off pictures, and what is due later. powers/spells.ts and deeds.ts write them, PowersRig.tsx steps and draws
// them; nothing here touches React.
import { reportIsolatedFailure } from '../game/isolatedEffects.ts';
import type { EntityId, Mob } from '../ecs/entity.ts';
import type { Flat, Point } from '../types/place.ts';
import { worldNow } from '../game/worldClock.ts';
import type { Element, Tint } from './elements.ts';
import type { By } from './states.ts';
import type { PlayerId } from '../net/messages.ts';
import { mayFlash, mayLightHere } from '../net/gentle.ts';
import { me } from '../net/players.ts';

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
/** What another player puts up stands at least so long: gone sooner, and there again, it would flicker. */
export const STANDS_MS = 1000;
/** Put `it` on `list`; past `most` its owner's oldest makes way, and nobody else's: not one that `stays`, while there is another. */
export function stand<T extends Mirrored>(list: T[], most: number, it: T, stays?: (o: T) => boolean) {
  const own = list.filter((o) => o.theirs === it.theirs);
  if (own.length >= most) {
    const out = own.find((o) => !stays?.(o)) ?? own[0], { from, at } = out as { from?: number; at?: number };
    if (it.theirs !== undefined && worldNow() - (from ?? at ?? -Infinity) < STANDS_MS) return;
    list.splice(list.indexOf(out), 1);
  }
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
  /** How much light it may throw (net/gentle.ts): `faint` none on the land, and `dark` one, the player's own that came too soon after
   *  others, is its sparks alone. */
  calm?: 'whole' | 'faint' | 'dark';
}
/** The light of a Heart that wakes, ms and metres. A friend's page knows it by them: no other lasts as long (mirror.ts). */
export const WAKING = { ms: 700, m: 5.5 } as const;
/** What throws no light: dust, and what drifts or falls. And what is a flash even of the player's own. */
const DULL: ReadonlySet<Picture['kind']> = new Set(['motes', 'steam', 'grow']);
const FLASHES: ReadonlySet<Picture['kind']> = new Set(['flash', 'burst', 'bolt', 'arrive', 'shards']);
/** A light no wider than this leaves the hand, and is the least of them. */
const IN_HAND_M = 0.5;
/** How far another player's flash reaches at most, and how long their lightning stands. */
const THEIR_FLASH_M = 6, THEIR_BOLT_MS = 500;
/** The player's own on `list` are gone at once; what friends put there stays. */
export function clearOwn(list: Mirrored[]) { for (let i = list.length - 1; i >= 0; i--) if (list[i].theirs === undefined) list.splice(i, 1); }
const CAP = 96;
export const pictures: Picture[] = [];
/** Handed to the drawing once each, for what is thrown out and forgotten (sparks, smoke, debris). */
export const fresh: Picture[] = [];
/** Where a bolt from `a` to `b` comes nearest to this player. */
function nearestOn(a: Point, b: Point): Point {
  const m = me(), x = b.x - a.x, y = b.y - a.y, z = b.z - a.z;
  const k = Math.min(1, Math.max(0, ((m.x - a.x) * x + (m.y - a.y) * y + (m.z - a.z) * z) / (x * x + y * y + z * z || 1)));
  return { x: a.x + x * k, y: a.y + y * k, z: a.z + z * k };
}
export function show(kind: Picture['kind'], el: Tint, at: Point, life: number, r: number, to?: Point) {
  const p: Picture = { kind, el, x: at.x, y: at.y, z: at.z, at: worldNow(), life, r, seed: Math.random(), told: stage.hush, ...(to && { tx: to.x, ty: to.y, tz: to.z }) };
  if (stage.theirs) {
    if (kind !== 'ring' && kind !== 'steam') p.r = Math.min(r, THEIR_FLASH_M);
    if (kind === 'bolt') p.life = Math.min(life, THEIR_BOLT_MS);
    if (el !== 'dust' && !DULL.has(kind)) {
      const near = kind === 'bolt' && to ? nearestOn(at, to) : at, may = mayFlash(near, Math.max(1, p.r));
      if (!may) return p;
      p.calm = may;
    }
  } else if (el !== 'dust' && FLASHES.has(kind) && !mayLightHere(r < IN_HAND_M ? 'glint' : 'own', kind === 'bolt' && to ? nearestOn(at, to) : at, Math.max(1, r))) p.calm = 'dark';
  if (pictures.length >= CAP) pictures.shift();
  pictures.push(p);
  if (fresh.length < CAP) fresh.push(p);
  return p;
}

/** A spell on its way. */
export interface Flight extends Point, Mirrored {
  kind: 'ball' | 'spear' | 'star' | 'crescent' | 'rock' | 'seed' | 'beast' | 'wheel';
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
  /** Another player's shows once there is room for its light (net/gentle.ts). */
  shown?: boolean;
  /** The speed a friend's wheel left with: it comes back the way it went. */
  out?: Flat;
  /** There was room for its light as it left the hand. */
  quick?: boolean;
}
export const flights: Flight[] = [];
/** How far the light of one that flies has come up, 0 to 1: at once where nothing else has just lit up, or one that bursts at arm's length would
 *  never light the land; else slowly, since thrown three a second they would blink on the ground at the hero's feet. */
export function glows(f: Flight, now: number) {
  f.quick ??= f.theirs === undefined && mayLightHere('glint', f, f.size);
  return Math.min(1, (now - f.born) / (f.quick ? 40 : 300));
}

/** An element on the ground. */
export interface Patch extends Point { el: Element; r: number; from: number; until: number; by: By; seed: number; tick: number; theirs?: PlayerId; /** How long friends were told that it lies there. */ toldTill?: number }
export const patches: Patch[] = [];
const PATCHES = 28;
export function lay(el: Element, at: Point, r: number, ms: number, by: By, theirs?: PlayerId) {
  const now = worldNow();
  const same = patches.find((p) => p.el === el && p.theirs === theirs && Math.hypot(p.x - at.x, p.z - at.z) < p.r * 0.7 && Math.abs(p.y - at.y) < 1.5);
  if (same) { same.until = Math.max(same.until, now + ms); same.r = Math.max(same.r, r); return same; }
  const own = patches.filter((p) => p.theirs === theirs);
  // One of another player's that is put out for the next would flicker: theirs burn down first.
  if (theirs !== undefined && own.length >= PATCHES / 2) return own[0];
  if (own.length >= PATCHES) patches.splice(patches.indexOf(own.reduce((o, p) => (p.until < o.until ? p : o))), 1);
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
    // One that fails takes nothing with it: neither what is due after it, nor the frame it was due in.
    try { d.act(); } catch (err) { reportIsolatedFailure('what is due', err); }
  }
}

export function clearStage() { pictures.length = fresh.length = flights.length = patches.length = due.length = asides.list.length = 0; }
/** Its middle: a body's fields are at its feet. */
export const middle = (e: Mob, h: number): Point => ({ x: e.position.x, y: e.position.y - 0.5 + h * 0.6, z: e.position.z });
