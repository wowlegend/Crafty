// The skill feats: one-time marks in the Journal that the player earns by using each of the game's verbs in play,
// so the panel teaches the moves (a dodge, a heavy, a perfect dodge, the four Aspects) and a held night, where the
// older achievements only counted kills and blocks. Each verb is counted in the quest stats' `verbs` map from the
// verbUsed event (the frame loop emits it the moment the verb goes out); a broken siege counts in `sieges`.

/** The verbs the frame loop reports through EVENTS.verbUsed. */
export const VERBS = Object.freeze(['dodge', 'heavy', 'perfectDodge', 'grab', 'snare', 'roar', 'imbue']);

/** The feats, in the Journal's order. `verb` counts a verb; `stat` names a top-level quest stat. */
export const FEATS = Object.freeze([
  { id: 'feat_dodge', title: 'Light on Your Feet', description: 'Dodge 10 times', icon: 'run', verb: 'dodge', target: 10 },
  { id: 'feat_heavy', title: 'Heavy Hand', description: 'Throw 10 charged heavy swings', icon: 'impact', verb: 'heavy', target: 10 },
  { id: 'feat_perfect', title: 'Perfect Timing', description: "Dodge a strike in its last instant", icon: 'crit', verb: 'perfectDodge', target: 1 },
  { id: 'feat_grab', title: 'Voidhand', description: 'Grab a block with the Voidhand', icon: 'force', verb: 'grab', target: 1 },
  { id: 'feat_snare', title: 'Soulbound', description: 'Bind a creature with the Soulbind snare', icon: 'magic', verb: 'snare', target: 1 },
  { id: 'feat_roar', title: 'Wildheart', description: 'Roar into a beast form', icon: 'strength', verb: 'roar', target: 1 },
  { id: 'feat_imbue', title: 'Elemancer', description: 'Cast an imbued spell', icon: 'fire', verb: 'imbue', target: 1 },
  { id: 'feat_siege', title: 'Held the Hearth', description: "Break a night's siege", icon: 'shield', stat: 'sieges', target: 1 },
].map((f) => ({ ...f, kind: 'feat' })));

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** A save's verb counts, every known verb a finite number (a tampered or older save reads 0). */
export function verbsOr(v) {
  const o = v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  const out = { ...o };
  for (const verb of VERBS) out[verb] = num(o[verb]);
  return out;
}

/** The stats after one use of `verb`; an unknown verb changes nothing. */
export function withVerb(stats, verb) {
  if (!VERBS.includes(verb)) return stats;
  const verbs = verbsOr(stats?.verbs);
  return { ...stats, verbs: { ...verbs, [verb]: verbs[verb] + 1 } };
}

/** How far the player is toward an achievement or a feat: its verb's count, or its stat. */
export function progressOf(stats, ach) {
  if (ach.verb) return num(stats?.verbs?.[ach.verb]);
  return num(stats?.[ach.stat]);
}
