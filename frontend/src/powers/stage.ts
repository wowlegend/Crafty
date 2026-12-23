// stage.ts: what the powers have on stage. Records in module state, on the world's clock: things flying, things on the
// ground, one-off pictures, and what is due later. powers/spells.ts and deeds.ts write them, PowersRig.tsx steps and draws
// them; nothing here touches React.
import type { EntityId, Mob } from '../ecs/entity.ts';
import type { Point } from '../types/place.ts';
import { worldNow } from '../game/worldClock.ts';
import type { Element, Tint } from './elements.ts';
import type { By } from './states.ts';

export interface Picture extends Point {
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
const CAP = 96;
export const pictures: Picture[] = [];
/** Handed to the drawing once each, for what is thrown out and forgotten (sparks, smoke, debris). */
export const fresh: Picture[] = [];
export function show(kind: Picture['kind'], el: Tint, at: Point, life: number, r: number, to?: Point) {
  const p: Picture = { kind, el, x: at.x, y: at.y, z: at.z, at: worldNow(), life, r, seed: Math.random(), ...(to && { tx: to.x, ty: to.y, tz: to.z }) };
  if (pictures.length >= CAP) pictures.shift();
  pictures.push(p);
  if (fresh.length < CAP) fresh.push(p);
  return p;
}

/** A spell on its way. */
export interface Flight extends Point {
  kind: 'ball' | 'spear' | 'star' | 'crescent' | 'rock' | 'seed' | 'beast';
  el: Tint;
  vx: number; vy: number; vz: number;
  born: number;
  life: number;
  /** Metres it reaches round its middle. */
  r: number;
  hit: Set<EntityId>;
  dragon?: boolean;
  /** It has struck the friend it is thrown at in a duel. */
  duelled?: boolean;
  /** What it is worth, on the caster's light blow; 0 for a friend's, which only shows. */
  worth: number;
  by: By;
  size: number;
  /** The way a crescent leans: 0 lies flat, a quarter turn stands. */
  tilt?: number;
  over?: boolean;
}
/** How far from `a` a house or a landmark stands on the way to `b`, metres, or null: the ground the bodies read knows none of them (PowersRig.tsx). */
export const walls: { met: ((a: Point, b: Point) => number | null) | null } = { met: null };

export const flights: Flight[] = [];

/** An element on the ground. */
export interface Patch extends Point { el: Element; r: number; from: number; until: number; by: By; seed: number; tick: number }
export const patches: Patch[] = [];
const PATCHES = 28;
export function lay(el: Element, at: Point, r: number, ms: number, by: By) {
  const now = worldNow();
  const same = patches.find((p) => p.el === el && Math.hypot(p.x - at.x, p.z - at.z) < p.r * 0.7 && Math.abs(p.y - at.y) < 1.5);
  if (same) { same.until = Math.max(same.until, now + ms); same.r = Math.max(same.r, r); return same; }
  if (patches.length >= PATCHES) patches.splice(patches.reduce((o, p, i) => (p.until < patches[o].until ? i : o), 0), 1);
  const p: Patch = { el, x: at.x, y: at.y, z: at.z, r, from: now, until: now + ms, by, seed: Math.random(), tick: 0 };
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

export function clearStage() { pictures.length = fresh.length = flights.length = patches.length = due.length = 0; }
/** Its middle: a body's fields are at its feet. */
export const middle = (e: Mob, h: number): Point => ({ x: e.position.x, y: e.position.y - 0.5 + h * 0.6, z: e.position.z });
