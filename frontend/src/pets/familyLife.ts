// familyLife.ts: Tansy's mother and father, and their day. Fern is the village's carpenter: she knocks the cart and the garden fence true, looks
// the woodpile over and stands by while Tansy fights the barrel. Odo feeds the hens, hangs the washing out and has a word with her before the
// door. Toward dusk he goes to the step and calls, and nobody is left outside when he goes in. By the clock of the world, so friends find them at
// the same thing; plain records moved each frame, as Tansy is (pets/childLife.ts).
import type { Flat } from '../types/place.ts';
import { CHEERS_M } from '../world/hubErrands.ts';
import { nearestRoom } from '../world/villageGround.ts';
import { BARREL, DOOR, type Around } from './childLife.ts';
import { off, stroll, wrap, type Walker } from './stroll.ts';

export type ParentMove = 'call' | 'nod' | 'cheer';
export interface Parent extends Walker {
  readonly isNPC: true;
  readonly id: 'mother' | 'father';
  /** The one who begins when the two talk (render/folk.ts). */
  readonly first: boolean;
  out: boolean; y: number;
  met: boolean; plays: ParentMove | null; playsFrom: number; speaksUntil: number;
  /** How long yet they stand for somebody they meet on the way, seconds. */
  patience: number;
  /** At the step of an evening he has called, so long ago, seconds; and before that -1. */
  called: number;
}
const make = (id: Parent['id']): Parent => ({ isNPC: true, id, first: id === 'mother', out: false, x: 0, y: NaN, z: 0, v: 0, toward: 0, doing: undefined, way: [], goal: null, busy: 0,
  met: false, plays: null, playsFrom: 0, speaksUntil: 0, patience: 7, called: -1 });
export const makeParents = (): readonly [Parent, Parent] => [make('mother'), make('father')];

/** Where he scatters the grain: between the fire and his own door, on trodden earth. */
export const FEED: Flat = { x: 5.5, z: 1.4 };
interface Deed { from: number; at: Flat; /** What they look at there. */ to: Flat; does: string | undefined }
export const ROUND_S = 240;
const CART: Deed = { from: 0, at: { x: 6.25, z: 3.65 }, to: { x: 5.2, z: 4.9 }, does: 'work' };
const LINE: Omit<Deed, 'from'> = { at: { x: 14.9, z: 5.95 }, to: { x: 15.4, z: 6.2 }, does: 'work' };
/** Their day, each from so many seconds into the round. @internal */
export const FAMILY_DAY: Readonly<Record<Parent['id'], readonly Deed[]>> = {
  mother: [
    CART,
    { from: 72, at: { x: 8.6, z: -1.7 }, to: BARREL, does: 'watch' },
    { from: 104, at: { x: 7.5, z: 0.4 }, to: { x: 7.5, z: -0.8 }, does: 'talk' },
    { from: 142, at: { x: 15.45, z: 1.2 }, to: { x: 16.4, z: 1.2 }, does: 'work' },
    { from: 205, at: { x: 14.5, z: -10.6 }, to: { x: 15.6, z: -11.2 }, does: 'fidget' },
  ],
  father: [
    { from: 0, at: FEED, to: { x: 4, z: 0.2 }, does: 'feed' },
    { from: 56, ...LINE },
    { from: 104, at: { x: 7.5, z: -0.8 }, to: { x: 7.5, z: 0.4 }, does: 'talk' },
    { from: 140, at: FEED, to: { x: 4, z: 0.2 }, does: 'feed' },
    { from: 192, ...LINE },
  ],
};
/** What `id` is at, `t` seconds on the world's clock. @internal */
export function familyDeed(id: Parent['id'], t: number): Deed {
  const at = ((t % ROUND_S) + ROUND_S) % ROUND_S, day = FAMILY_DAY[id];
  let now = day[0];
  for (const d of day) if (d.from <= at) now = d;
  return now;
}

export interface FamilyNow {
  /** The world's clock as the leader has it, seconds; this page's own, ms; and the step, seconds. */
  t: number; wnow: number; dt: number;
  /** There is a fight, or it is night: indoors at once. Or it is getting dark: he calls the others in first. */
  indoors: boolean; dusk: boolean;
  /** Whether somebody would see them come out or go in. */
  watched: (p: Flat) => boolean;
  people: readonly Around[];
  /** Tansy is still out. */
  child: boolean;
  /** Since when each cheers for whoever held the night, ms; null when there is nothing to cheer. */
  cheers?: (p: Parent) => number | null;
  /** Hears him call. */
  heard?: (p: Parent) => void;
}

const PACE = { mother: 1.3, father: 1.2 } as const, HURRY = 1.9;
const MEETS_M = 3.4, PASS_M = 2.2, PART_M = 6, PATIENCE_S = 7;
/** Each has a side of the step. */
const STEP: Readonly<Record<Parent['id'], Flat>> = { mother: { x: DOOR.x - 0.2, z: DOOR.z - 0.2 }, father: { x: DOOR.x - 0.75, z: DOOR.z + 0.6 } };
/** His call, and how long he waits for whoever is slow; seconds. */
const CALL_S = 2.6, WAITS_S = 24;

/** Whether he has called them in this evening. */
export const hasCalled = (all: readonly Parent[]): boolean => all.some((p) => p.called >= 1);
/** Where he feeds the hens now, for them to come to; null while he does not. */
export const grainAt = (all: readonly Parent[], t: number): Flat | null => {
  const him = all.find((p) => p.id === 'father');
  return him?.out && him.doing === 'feed' && familyDeed('father', t).does === 'feed' ? him : null;
};

/** One frame of both. `dt` in world seconds, above 0. */
export function stepFamily(all: readonly Parent[], n: FamilyNow): void {
  if (!(n.dt > 0)) return;
  for (const p of all) stepParent(p, n, all.find((q) => q !== p)!);
}

function stepParent(p: Parent, n: FamilyNow, mate: Parent) {
  const { dt } = n, home = n.indoors || n.dusk;
  if (!p.out) {
    if (home || n.watched(DOOR)) return;
    Object.assign(p, { ...nearestRoom(STEP[p.id].x, STEP[p.id].z), y: NaN, out: true, v: 0, toward: DOOR.yaw, way: [], goal: null, busy: 0.6, doing: undefined, plays: null, called: -1 });
  }
  p.busy = Math.max(0, p.busy - dt);
  if (home) {
    const caller = p.id === 'father' && !n.indoors, step = STEP[p.id], there = off(p, step) < 0.6;
    p.met = false;
    if (p.called >= 0) p.called += dt;
    // The one who calls looks out over the square; the others go straight in.
    const free = stroll(p, step, caller ? DOOR.yaw : DOOR.yaw + Math.PI, n.indoors ? HURRY : PACE[p.id], dt);
    if (free) p.doing = undefined;
    if (!there) return;
    if (caller) {
      if (p.called < 0) { if (!free) return; p.called = 0; p.plays = 'call'; p.playsFrom = n.wnow; p.busy = CALL_S; n.heard?.(p); return; }
      if (p.called < CALL_S || ((n.child || mate.out) && p.called < WAITS_S)) return;
    }
    if (!n.watched(p)) p.out = false;
    return;
  }
  p.called = -1;

  const deed = familyDeed(p.id, n.t), walks = p.way.length > 0;
  let near = Infinity, who: Around | null = null;
  for (const q of n.people) if (q.alive !== false && off(q, p) < near) { near = off(q, p); who = q; }
  if (near > PART_M) p.patience = PATIENCE_S;
  const kneels = p.doing === 'feed', cheers = n.cheers?.(p) ?? null;
  if (cheers !== null && who && near < CHEERS_M) {
    p.met = true;
    if (p.plays !== 'cheer' || p.playsFrom !== cheers) { p.plays = 'cheer'; p.playsFrom = cheers; }
    stroll(p, p, Math.atan2(who.x - p.x, who.z - p.z), 0, dt);
    return;
  }
  p.met = near < (walks ? PASS_M : MEETS_M) && (!walks || p.patience > 0);
  if (p.met && walks) p.patience -= dt;
  const to = p.met && who && !kneels ? who : deed.to, yaw = Math.atan2(to.x - p.x, to.z - p.z);
  if (p.met && walks) { // stands for them where they met
    p.v = Math.max(0, p.v - 5 * dt);
    p.toward += Math.max(-4 * dt, Math.min(4 * dt, wrap(yaw - p.toward)));
    return;
  }
  if (!stroll(p, deed.at, yaw, PACE[p.id], dt)) return;
  const alone = deed.does === 'talk' && !(mate.out && !mate.way.length && off(mate, deed.to) < 0.6);
  p.doing = alone ? undefined : deed.does;
  // She has something to say about every fifth blow of her girl's.
  if (deed.does === 'watch' && !p.met && Math.floor(n.t / 8.5) !== Math.floor((n.t - dt) / 8.5)) { p.plays = 'nod'; p.playsFrom = n.wnow; }
}
