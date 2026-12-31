// vigil.ts: "Hold the night", pure: friends, one fire, and one number. The land, the nights and the lords are the story's own; what is different is that the
// fire is hungry. By day the players bring it what burns, and each time it has had enough it grows and pushes the dark further off; by night
// the dark comes for it. A fire that still burns at dawn is a night held. One that goes out falls back to the last mark, each third night held,
// and nobody loses anything that is theirs.
//
// A world's `Vigil` is plain JSON, shared with friends and saved. A world without one tells the story.
import type { Point } from '../types/place.ts';
import { STEPS, type Dark } from './dark.ts';

/** What the fire eats: a tree whole, the horn of a great beast, what is left of a lord, a fallen star. */
export const FUELS = ['log', 'horn', 'heart', 'star'] as const;
export type Fuel = (typeof FUELS)[number];
export const isFuel = (v: unknown): v is Fuel => (FUELS as readonly unknown[]).includes(v);
/** How much each is to it. */
export const WORTH: Readonly<Record<Fuel, number>> = Object.freeze({ log: 1, horn: 2, heart: 2, star: 3 });

/** One thing to burn in the world: it lies at its place, or player `by` has it. `n` counts how often it was thrown or put down; the last time it left a hand at `from` and was `ms` in the air. */
export interface Load extends Point { readonly id: number; readonly kind: Fuel; readonly by: number | null; readonly n: number; readonly from?: Readonly<Point>; readonly ms?: number }
export interface Vigil {
  /** Nights held, and the most there ever were. */
  readonly held: number; readonly best: number;
  /** How far the fire has grown, 0 to RINGS.length, and what it has had since. */
  readonly step: number; readonly fed: number;
  /** Where the fire falls back to. */
  readonly mark: Readonly<{ held: number; step: number }>;
  readonly loads: readonly Load[]; readonly next: number;
  /** The fire went out tonight, after so many. */
  readonly out: number | null;
  /** The day whose star has fallen, and the one whose great beast has: by the number of the night after it. */
  readonly star: number; readonly beast: number;
  /** How often day broke over it, whether the fire burned or not. */
  readonly dawns: number;
}

/** How far from the fire the light reaches at each step, metres; past the last the dark is gone from the land. */
export const RINGS = Object.freeze([46, 66, 95, 140, 210, 320] as const);
/** What each step asks of one player. */
const NEEDS = Object.freeze([2, 4, 6, 8, 10, 12] as const);
/** And of each more, times that. */
const EACH_MORE = 0.6;
export const ringOf = (step: number): number => RINGS[step] ?? Infinity;
/** What is left of that by night as the fire burns down, by the quarters it still has: the dark comes closer. */
const LEFT = Object.freeze([0.5, 0.58, 0.72, 0.86, 1] as const);
export const lightOf = (step: number, flame: number, isDay: boolean): number => ringOf(step) * (isDay ? 1 : LEFT[Math.max(0, Math.min(4, Math.round(flame * 4)))]);
/** What the fire still has to be given in all at `step` before it grows, with `people` there; 0 once it is whole. */
export const needOf = (step: number, people: number): number => (step >= NEEDS.length ? 0 : Math.ceil(NEEDS[step] * (1 + EACH_MORE * Math.max(0, people - 1))));

/** Each so many nights are a mark. */
export const MARK_EVERY = 3;
/** The most that lies about: a log nobody fetched goes before one that has just fallen. */
export const MOST_LOADS = 14;

/** The day and the night are short, times as fast as the story's: 100 seconds, and 150. */
export const PACE = Object.freeze({ day: 2.4, night: 1.6 });
/** Seconds of the first evening before the dark comes. */
export const FIRST_EVENING_S = 26;

/** By night the fire eats itself: so many quarters of its flame in the whole of night `night`, with `people` there. Four are all it has, so from the third
 *  night on somebody has to go for wood while the others fight. */
export const hungerOf = (night: number, people: number): number => Math.min(10, 2 + 0.75 * Math.max(0, night - 1)) + 0.8 * Math.max(0, people - 1) * Math.min(1, night / 3);
/** What each thing gives back to it by night, for each that it is worth. */
export const WARMS = 0.25;
/** A night's seconds, as PACE has it. */
export const NIGHT_S = 150;

/** A quarter of the flame is what the fire pays to call one back who fell in the night; a friend's hand costs it nothing (net/lift.ts). */
export const RISE_COSTS = 0.25;
/** And what a lord drinks of it that has beaten everybody. */
export const LORD_DRINKS = 0.5;

export const FRESH: Vigil = Object.freeze({ held: 0, best: 0, step: 0, fed: 0, mark: Object.freeze({ held: 0, step: 0 }), loads: Object.freeze([]), next: 1, out: null, star: 0, beast: 0, dawns: 0 });

const count = (v: unknown, most = 1e6) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? Math.min(v, most) : 0);
const place = (v: unknown): Point | null => {
  const { x, y, z } = (v ?? {}) as Partial<Point>;
  return [x, y, z].every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) < 1e5) ? { x: x!, y: y!, z: z! } : null;
};
/** A vigil out of a save or a friend's page, made safe; null when it is none. */
export function sanitize(raw: unknown): Vigil | null {
  if (!raw || typeof raw !== 'object') return null;
  const v = raw as Partial<Record<keyof Vigil, unknown>>, mark = (v.mark ?? {}) as Partial<Vigil['mark']>, held = count(v.held), next = Math.max(1, count(v.next, 1e9));
  const loads = (Array.isArray(v.loads) ? v.loads : []).flatMap((o: Partial<Load> | null): Load[] => {
    const at = place(o), from = place(o?.from);
    return at && isFuel(o?.kind) && count(o?.id, 1e9) ? [{ ...at, id: count(o!.id, 1e9), kind: o!.kind, by: Number.isInteger(o!.by) ? o!.by! : null, n: count(o!.n), ...(from && { from, ms: count(o!.ms, 5000) }) }] : [];
  }).slice(0, MOST_LOADS);
  return {
    held, best: Math.max(held, count(v.best)), step: count(v.step, RINGS.length), fed: count(v.fed, 1000),
    mark: { held: Math.min(held, count(mark.held)), step: count(mark.step, RINGS.length) },
    loads, next: Math.max(next, ...loads.map((o) => o.id + 1)), out: Number.isInteger(v.out) ? count(v.out) : null, star: count(v.star), beast: count(v.beast), dawns: count(v.dawns),
  };
}
/** The same as a save keeps it: what somebody had in hand lies where they stood. */
export const kept = (v: Vigil | null | undefined): Vigil | undefined => (v ? { ...v, loads: v.loads.map(({ from: _from, ms: _ms, ...o }) => ({ ...o, by: null })) } : undefined);

/** The fire eats `fuel`. */
export function feed(v: Vigil, fuel: Fuel, people: number): Vigil {
  let { step } = v, fed = v.fed + WORTH[fuel];
  for (let need = needOf(step, people); need && fed >= need; need = needOf(step, people)) { fed -= need; step += 1; }
  return { ...v, step, fed: step >= RINGS.length ? 0 : fed };
}
/** Day breaks over it. */
export function dawn(v: Vigil): Vigil {
  if (v.out !== null) return { ...v, held: v.mark.held, step: v.mark.step, fed: 0, loads: [], out: null, star: 0, beast: 0, dawns: v.dawns + 1 };
  const held = v.held + 1, mark = held % MARK_EVERY === 0 ? { held, step: v.step } : v.mark;
  return { ...v, held, best: Math.max(v.best, held), mark, dawns: v.dawns + 1 };
}

/** Nights stand still from here on in the story, where the player picks how deep the dark goes. Nobody picks here: it goes one step deeper with each night held. */
const STANDS_FROM = 9;
export const deepAfter = (held: number): Dark => { const step = Math.min(STEPS, Math.max(0, held + 1 - STANDS_FROM)); return { step, open: step, held: [] }; };

/** One more thing to burn, at `at`. */
export function lays(v: Vigil, kind: Fuel, { x, y, z }: Point): Vigil {
  // The oldest log that nobody has goes first, and then the oldest of anything.
  const over = v.loads.length >= MOST_LOADS ? v.loads.find((o) => o.by === null && o.kind === 'log') ?? v.loads.find((o) => o.by === null) : null;
  return { ...v, next: v.next + 1, loads: [...v.loads.filter((o) => o !== over), { id: v.next, kind, x, y, z, by: null, n: 0 }] };
}
/** Player `by` takes `id` up: null when it is in a hand, or theirs is full. */
export function takes(v: Vigil, id: number, by: number): Vigil | null {
  const o = v.loads.find((l) => l.id === id);
  if (!o || o.by !== null || v.loads.some((l) => l.by === by)) return null;
  return { ...v, loads: v.loads.map((l) => (l === o ? { id, kind: o.kind, x: o.x, y: o.y, z: o.z, by, n: o.n } : l)) };
}
/** What `by` has leaves their hand at `from` and comes down at `to`, `ms` later; null when they have nothing. */
export function throws(v: Vigil, by: number, from: Point, to: Point, ms: number): Vigil | null {
  const o = v.loads.find((l) => l.by === by);
  return o ? { ...v, loads: v.loads.map((l) => (l === o ? { id: o.id, kind: o.kind, x: to.x, y: to.y, z: to.z, by: null, n: o.n + 1, from: { x: from.x, y: from.y, z: from.z }, ms } : l)) } : null;
}
export const burnt = (v: Vigil, id: number): Vigil => ({ ...v, loads: v.loads.filter((o) => o.id !== id) });
export const heldBy = (v: Vigil | null | undefined, by: number): Load | null => v?.loads.find((o) => o.by === by) ?? null;

/** The share of a night's monsters that comes for `people`: the story's nights are made for one who has had a day. */
export const shareOf = (people: number): number => Math.min(1.5, 0.5 + 0.2 * Math.max(1, people));

/** In the dark: nothing for as long as a breath, and then it bites, harder the longer. The share of their health it takes in a second, `secs` after they went in. */
export const GRACE_S = 3;
export const biteOf = (secs: number): number => (secs < GRACE_S ? 0 : Math.min(0.22, 0.05 + 0.02 * (secs - GRACE_S)));
