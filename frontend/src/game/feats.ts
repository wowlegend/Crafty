// feats.ts: the Journal's marks for each of the game's verbs, once used in play, so that the panel teaches the moves. Each use is counted in the quest stats'
// `verbs` from the verbUsed event, and a broken siege in `sieges`.

import type { Line } from '../i18n/i18n.ts';
import type { IconName } from '../ui/primitives/Icon.tsx';

/** The verbs the frame loop reports through EVENTS.verbUsed. */
export const VERBS = ['dodge', 'heavy', 'perfectDodge', 'grab', 'snare', 'roar', 'break', 'ambush', 'seek'] as const;
export type Verb = (typeof VERBS)[number];

/** A mark with its two lines in the Journal: one without words does not compile. */
export type FeatId<L = Line> = L extends `feat.${infer Id}.what` ? Id : never;

/** What the Journal counts (quests/journal.ts statsOr). */
export interface QuestStats {
  kills: number;
  kills_by_type: Record<string, number>;
  spells: number;
  blocks_placed: number;
  /** Caves whose guard fell with this player there. */
  caves: number;
  chests: number;
  distance: number;
  deaths: number;
  level: number;
  verbs: Record<Verb, number>;
  sieges: number;
}
type Counted = { [K in keyof QuestStats]: QuestStats[K] extends number ? K : never }[keyof QuestStats];
/** A mark in the Journal: `verb` counts a verb's uses, `stat` one of the Journal's own numbers, up to `target`; one that is
 *  `auto` every player starts with (quests/journal.ts MILESTONES). */
export interface Mark {
  readonly id: FeatId;
  /** Its English name, for a notice that comes before the menus' own lines are here (i18n/menuStrings.ts). */
  readonly title: string;
  readonly icon: IconName;
  readonly verb?: Verb;
  readonly stat?: Counted;
  readonly target?: number;
  readonly auto?: boolean;
}
const FEAT_ROWS: readonly Mark[] = [
  { id: 'feat_dodge', title: 'Light on Your Feet', icon: 'run', verb: 'dodge', target: 10 },
  { id: 'feat_heavy', title: 'Heavy Hand', icon: 'impact', verb: 'heavy', target: 10 },
  { id: 'feat_perfect', title: 'Perfect Timing', icon: 'crit', verb: 'perfectDodge', target: 1 },
  { id: 'feat_grab', title: 'Voidhand', icon: 'force', verb: 'grab', target: 1 },
  { id: 'feat_snare', title: 'Soulbound', icon: 'magic', verb: 'snare', target: 1 },
  { id: 'feat_roar', title: 'Wildheart', icon: 'strength', verb: 'roar', target: 1 },
  { id: 'feat_imbue', title: 'Elemancer', icon: 'fire', verb: 'break', target: 1 },
  { id: 'feat_ambush', title: 'Soft Tread', icon: 'footprints', verb: 'ambush', target: 1 },
  { id: 'feat_seek', title: 'Ready or Not', icon: 'eye', verb: 'seek', target: 3 },
  { id: 'feat_siege', title: 'Held the Hearth', icon: 'shield', stat: 'sieges', target: 1 },
];
/** The feats, in the Journal's order. */
export const FEATS = FEAT_ROWS.map((f) => ({ ...f, kind: 'feat' }));

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** A save's verb counts, every known verb a finite number (a tampered or older save reads 0). */
export function verbsOr(v: unknown): Record<Verb, number> {
  const o: Record<string, unknown> = v && typeof v === 'object' && !Array.isArray(v) ? { ...v } : {};
  for (const verb of VERBS) o[verb] = num(o[verb]);
  return o as Record<Verb, number>;
}

const isVerb = (verb: string): verb is Verb => (VERBS as readonly string[]).includes(verb);

/** The stats after one use of `verb`; an unknown verb changes nothing. */
export function withVerb(stats: QuestStats, verb: string): QuestStats {
  if (!isVerb(verb)) return stats;
  const verbs = verbsOr(stats?.verbs);
  return { ...stats, verbs: { ...verbs, [verb]: verbs[verb] + 1 } };
}

/** How far the player is toward an achievement or a feat: its verb's count, or its stat. */
export function progressOf(stats: Partial<QuestStats> | null | undefined, ach: Pick<Mark, 'verb' | 'stat'>): number {
  if (ach.verb) return num(stats?.verbs?.[ach.verb]);
  return ach.stat ? num(stats?.[ach.stat]) : 0;
}
