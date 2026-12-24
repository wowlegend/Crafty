// The skill feats: one-time marks in the Journal that the player earns by using each of the game's verbs in play,
// so the panel teaches the moves (a dodge, a heavy, a perfect dodge, a break, the Void's hand) and a held night, where the
// older achievements only counted kills and blocks. Each verb is counted in the quest stats' `verbs` map from the
// verbUsed event (the frame loop emits it the moment the verb goes out); a broken siege counts in `sieges`.

import type { Line } from '../i18n/i18n.ts';
import type { IconName } from '../ui/primitives/Icon.tsx';

/** The verbs the frame loop reports through EVENTS.verbUsed. */
export const VERBS = ['dodge', 'heavy', 'perfectDodge', 'grab', 'snare', 'roar', 'break'] as const;
export type Verb = (typeof VERBS)[number];

/** A mark with its two lines in the Journal: one without words does not compile. */
export type FeatId<L = Line> = L extends `feat.${infer Id}.what` ? Id : never;

/** What the Journal counts (quests/journal.ts statsOr). */
export interface QuestStats {
  kills: number;
  kills_by_type: Record<string, number>;
  spells: number;
  blocks_placed: number;
  blocks_broken: number;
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
  readonly title: string;
  readonly description: string;
  readonly icon: IconName;
  readonly verb?: Verb;
  readonly stat?: Counted;
  readonly target?: number;
  readonly auto?: boolean;
}
const FEAT_ROWS: readonly Mark[] = [
  { id: 'feat_dodge', title: 'Light on Your Feet', description: 'Dodge 10 times', icon: 'run', verb: 'dodge', target: 10 },
  { id: 'feat_heavy', title: 'Heavy Hand', description: 'Throw 10 charged heavy swings', icon: 'impact', verb: 'heavy', target: 10 },
  { id: 'feat_perfect', title: 'Perfect Timing', description: "Dodge a strike in its last instant", icon: 'crit', verb: 'perfectDodge', target: 1 },
  { id: 'feat_grab', title: 'Voidhand', description: 'Take something with the hand of the Void', icon: 'force', verb: 'grab', target: 1 },
  { id: 'feat_snare', title: 'Soulbound', description: 'Bind a creature with the Soulbind snare', icon: 'magic', verb: 'snare', target: 1 },
  { id: 'feat_roar', title: 'Wildheart', description: 'Roar into a beast form', icon: 'strength', verb: 'roar', target: 1 },
  { id: 'feat_imbue', title: 'Elemancer', description: 'Break a burning, frozen or charged monster with a heavy blow', icon: 'fire', verb: 'break', target: 1 },
  { id: 'feat_siege', title: 'Held the Hearth', description: "Break a night's siege", icon: 'shield', stat: 'sieges', target: 1 },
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
