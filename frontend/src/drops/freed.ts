// freed.ts: the light that was in one who falls and goes home. A Husk is somebody whose fire was taken, and a Bonepicker carries one that it stole (scripts/art/
// sculpt/cast/husk.py, bonepicker.py): as they fall it rises out of the breast, turns from cold to gold, and flies to the last fire. Where it is; view.ts draws it.
import type { Point } from '../types/place.ts';
import { HEARTH_BRAZIER, HEARTH_Y } from '../world/homeAnchor.ts';
import { TAU, clamp01, smoothstep } from '../utils/maths.ts';

/** Who has a light in them, and whether the dark had it cold. */
const HOLDS: Readonly<Record<string, 'cold' | 'warm'>> = { zombie: 'cold', skeleton: 'warm', emberhusk: 'warm' };
/** The heart of the fire it goes to. */
export const HOME: Readonly<Point> = Object.freeze({ x: HEARTH_BRAZIER.x, y: HEARTH_Y + 1.7, z: HEARTH_BRAZIER.z });
/** It gathers itself over the body this long, seconds, and rises this high, metres. */
const RISES_S = 1.25, RISES_M = 1.5;
/** How fast it goes on the whole, m/s, and between which two times whatever the way. */
const GOES = 34, SOONEST_S = 0.8, LATEST_S = 3.4;
/** In a hall there is no way out for it that anybody would see: it rises and is gone. */
const FADES_S = 1.1;

export interface Freed { readonly from: Point; readonly at: Point; readonly cold: boolean; readonly turn: number; /** Seconds it flies, or 0: it stays. */ readonly flies: number; age: number }

export interface Fallen { position: Point; bodyTop?: number; type?: string; isAlly?: boolean; passive?: boolean; mission?: unknown }
const fliesFor = (p: Point) => Math.min(LATEST_S, Math.max(SOONEST_S, Math.hypot(HOME.x - p.x, HOME.y - p.y, HOME.z - p.z) / GOES));
/** Seconds from the fall of one at `p` until the fire has its light: the first of them lights it (night/firstFight.ts). */
export const homeIn = (p: Point): number => RISES_S + fliesFor(p);

/** The light of `body`, or null where it had none. An ally's stays with whoever it followed. While the fire is out, `first`, whoever falls has the one that lights it. */
export function freedFrom({ position: p, bodyTop = 1.1, type = '', isAlly, passive, mission }: Fallen, first = false, turn = Math.random() * TAU): Freed | null {
  const held = HOLDS[type] ?? (first && !passive ? 'cold' : null);
  if (!held || isAlly) return null;
  const from = { x: p.x, y: p.y + bodyTop * 0.45, z: p.z };
  return { from, at: { ...from }, cold: held === 'cold', turn, flies: mission ? 0 : fliesFor(p), age: 0 };
}

/** `dt` seconds on. True once it is over: at home, or gone. */
export function stepFreed(f: Freed, dt: number): boolean {
  f.age += dt;
  const { from, at, age, turn, flies } = f, up = 1 - (1 - clamp01(age / RISES_S)) ** 2.4, curl = 0.24 * Math.sin(Math.PI * clamp01(age / RISES_S)), a = turn + age * 5.2;
  at.x = from.x + Math.cos(a) * curl; at.y = from.y + RISES_M * up; at.z = from.z + Math.sin(a) * curl;
  if (age <= RISES_S) return false;
  if (!flies) { at.y += (age - RISES_S) * 1.1; return age > RISES_S + FADES_S; }
  const u = clamp01((age - RISES_S) / flies), s = u ** 2.1, over = 4 * s * (1 - s) * Math.min(16, 1 + 0.16 * Math.hypot(HOME.x - from.x, HOME.z - from.z));
  at.x += (HOME.x - at.x) * s; at.y += (HOME.y - at.y) * s + over; at.z += (HOME.z - at.z) * s;
  return u >= 1;
}
/** How much of the cold is still in it, 1 to 0, and how plainly it is seen. */
export const chillOf = (f: Freed): number => (f.cold ? 1 - smoothstep(0.35, RISES_S, f.age) : 0);
export const seenOf = (f: Freed): number => smoothstep(0, 0.3, f.age) * (f.flies ? 1 : 1 - smoothstep(RISES_S, RISES_S + FADES_S, f.age));
