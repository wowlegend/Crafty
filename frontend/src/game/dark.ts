// dark.ts: how deep the dark goes, which the player picks by day at the Hearth (ui/DarkPage.tsx). Nothing out there grows with whoever fights it past
// their first days (night/might.ts MET), so a better sword is felt; what a night asks stands still on a step. Twenty of them, each one plain rule more on top
// of all those before it. A night held on a step, its lord beaten with the fire still burning, opens the next one, and one that hardly touched the fire the next three; whoever
// grows past the nights they hold has steps opened by their strength alone (night/deep.ts); a step can be taken back on any day.
//
// The world has one: its leader writes it, its friends are told, and a save keeps it.
import type { Rarity } from './weapons.ts';

/** `step`: tonight's, 0 for the dark as it comes. `open`: the deepest one that may be picked. `held`: those a night was held on, each of which has paid its prize. */
export interface Dark { readonly step: number; readonly open: number; readonly held: readonly number[] }
export const STEPS = 20;
export const FIRST_DARK: Dark = Object.freeze({ step: 0, open: 0, held: Object.freeze([]) });
/** Every fifth step is a mark: once it is held, the fire burns another way for good (render/hearthFireNode.ts). */
export const MARK_EVERY = 5;

/** What the steps come to: each a factor, a count, or whether it is so. */
export interface Depth {
  /** The night's monsters: how hard they hit, how long they stand, and the share of them with an answer of their own (game/traits.ts). */
  fierce: number; tough: number; gifts: number;
  /** How fast they take the fire, the breath between two waves, and groups more in them. */
  drains: number; breath: number; more: number;
  /** How many come of each group, times what would: every step brings more of them, for what a strong hero wants of a night is a crowd. */
  crowd: number;
  /** How many more of them may strike at one player at a time (systems/AIWorkerSystem.tsx): a crowd that waits its turn is none. */
  turns: number;
  /** One in ember at the head of each wave; captains more in the middle of the night; captains that come with its lord. */
  heads: boolean; captains: number; guards: number;
  /** Its lord: how long it stands, how hard it hits, and natures more. */
  lordTough: number; lordFierce: number; natures: number;
  /** What a flask gives back after dark. */
  flasks: number;
  /** The wild is as strong as the night. */
  wild: boolean;
  /** One fall and the night is lost. */
  fall: boolean;
}
/** The share of them who have an answer of their own, with no step taken. */
export const GIFTS = 0.24;
const FLAT: Depth = Object.freeze({ fierce: 1, tough: 1, gifts: GIFTS, drains: 1, breath: 1, more: 0, crowd: 1, turns: 0, heads: false, captains: 0, guards: 0, lordTough: 1, lordFierce: 1, natures: 0, flasks: 1, wild: false, fall: false });

/** The steps in order: a word for each, by which its line is known (night/deepWords.ts), and what it does. */
export const RULES = Object.freeze([
  ['hits', (d) => { d.fierce *= 1.3; }],
  ['fire', (d) => { d.drains *= 1.35; }],
  ['trick', (d) => { d.natures += 1; }],
  ['sooner', (d) => { d.breath *= 0.6; }],
  ['heads', (d) => { d.heads = true; }],
  ['stands', (d) => { d.tough *= 1.4; }],
  ['gifts', (d) => { d.gifts = 0.45; }],
  ['captain', (d) => { d.captains += 1; }],
  ['lord', (d) => { d.lordTough *= 1.35; }],
  ['guards', (d) => { d.guards = 2; }],
  ['hits2', (d) => { d.fierce *= 1.25; }],
  ['flasks', (d) => { d.flasks *= 2 / 3; }],
  ['fire2', (d) => { d.drains *= 1.5; }],
  ['wild', (d) => { d.wild = true; }],
  ['trick2', (d) => { d.natures += 1; }],
  ['stands2', (d) => { d.tough *= 1.7; }],
  ['lordHits', (d) => { d.lordFierce *= 1.5; }],
  ['more', (d) => { d.more = 3; }],
  ['lord2', (d) => { d.lordTough *= 1.6; }],
  ['fall', (d) => { d.fall = true; }],
] as const satisfies readonly (readonly [string, (d: Depth) => void])[]);
export type Rule = (typeof RULES)[number][0];

const CROWD_A_STEP = 0.12, TURN_EVERY = 4, TURNS_MOST = 3;
/** And each of them hits so much harder, and is so much harder to fell, for every step: for so much more does whoever is a match for it stand (night/might.ts suitsStep), and so much
 *  stronger is their weapon (game/plus.ts). */
const FIERCER_A_STEP = 0.077, TOUGHER_A_STEP = 0.03;
const DEPTHS: readonly Depth[] = Array.from({ length: STEPS + 1 }, (_, n) => {
  const d = { ...FLAT, fierce: 1 + FIERCER_A_STEP * n, tough: 1 + TOUGHER_A_STEP * n, crowd: 1 + CROWD_A_STEP * n, turns: Math.min(TURNS_MOST, Math.floor(n / TURN_EVERY)) };
  for (const [, does] of RULES.slice(0, n)) does(d);
  return Object.freeze(d);
});
export const depthOf = (dark: Pick<Dark, 'step'> | null | undefined): Depth => DEPTHS[dark?.step ?? 0] ?? FLAT;

/** What the night's monsters, its lord and its morning pay on `step`, times what they pay with none. */
export const paysAt = (step: number) => 1 + 0.1 * step;
/** That, for one that came with the night; anything else pays as ever. */
export const nightPays = (s: { readonly dark?: Dark }, mob: { readonly siegeRole?: unknown }) => (mob.siegeRole ? paysAt(s.dark?.step ?? 0) : 1);

/** The deepest step ever held; -1 for none, and 0 for a night with no step. */
export const heldTo = (dark: Dark) => Math.max(-1, ...dark.held);
/** How many marks that is, 0 to 4. */
export const marksOf = (dark: Dark) => Math.max(0, Math.floor(heldTo(dark) / MARK_EVERY));
/** What holding a step for the first time brings, at the least: a crate with one this rare. The weapon it was held with is as strong as the step from then on (game/plus.ts). */
export const prizeOf = (step: number): 'rare' | 'legendary' | 'mythic' => (step < MARK_EVERY ? 'rare' : step > MARK_EVERY && step % MARK_EVERY === 0 ? 'mythic' : 'legendary');
/** What a lord of the night leaves on `step`: a crate that holds no less than this, and as strong as the step. */
export const leavesAt = (step: number): { least?: Rarity; plus: number } => ({ ...(step >= LEAVES.uncommon && { least: step >= LEAVES.rare ? 'rare' as const : 'uncommon' as const }), plus: step });
const LEAVES = Object.freeze({ uncommon: 2, rare: 5 });
/** A night that hardly touched the fire, so much of it still standing at its end, opens so many steps: whoever has grown past the first ones was made to hold each of them. */
export const EASILY = Object.freeze({ flame: 0.85, opens: 3 });
/** A night was held on the step it is on, `flame` of its fire left. */
export const heldNow = (dark: Dark, flame = 0): Dark => (dark.held.includes(dark.step) ? dark : { step: dark.step, open: Math.min(STEPS, Math.max(dark.open, dark.step + (dark.step > 0 && flame >= EASILY.flame ? EASILY.opens : 1))), held: [...dark.held, dark.step] });
/** `step` picked, or null where it may not be. */
export const picked = (dark: Dark, step: unknown): Dark | null => (isStep(step) && step <= dark.open ? { ...dark, step } : null);

const isStep = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= STEPS;
/** Whether what another page says could be one. */
export const isDark = (v: { readonly [k: string]: unknown }): boolean => isStep(v.step) && isStep(v.open) && v.step <= v.open && Array.isArray(v.held) && v.held.length <= STEPS + 1 && v.held.every(isStep);
/** What a save says of it. A world from before there were steps has held its nights against monsters that grew with it: it may begin that deep, and is
 *  asked for nothing it did not pick. */
export function liveDark(v: unknown, nights = 0): Dark {
  const { step, open, held } = (v && typeof v === 'object' ? v : {}) as { [K in keyof Dark]?: unknown };
  if (!Number.isInteger(open)) return { step: 0, open: Math.min(10, Math.max(0, Math.floor((nights - 1) / 2))), held: [] };
  const deepest = Math.min(STEPS, Math.max(0, open as number));
  return { step: isStep(step) ? Math.min(deepest, step) : 0, open: deepest, held: Array.isArray(held) ? [...new Set(held.filter(isStep))] : [] };
}
