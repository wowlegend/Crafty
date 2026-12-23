// verbGifts.ts: the three powers beside the beast come by levels, one at a time, each with enough fire to try it at once.
// They used to wait behind a talent point and a panel few players opened. Each is a point granted and spent on it, as the
// Hearth's gift of the roar is (night/kindle.js), so a respec gives back a real point.
import { useGameStore } from '../store/useGameStore.jsx';
import { EVENTS, on } from '../game/eventBus.ts';
import type { Ranks, TalentId } from '../game/talentTree.ts';

export const VERB_LEVELS: readonly (readonly [level: number, talent: TalentId])[] = [[2, 'voidhand_grasp'], [3, 'elemancer_imbue'], [5, 'soulbind_snare']];
const TASTE = 50;

/** The first power a player of `level` is owed and has not got, or null. */
export function owedVerb(level: number, unlocked?: Ranks) {
  return VERB_LEVELS.find(([at, id]) => level >= at && !((unlocked?.[id] ?? 0) > 0))?.[1] ?? null;
}

export function giveVerbs() {
  return on(EVENTS.levelUp, (level) => {
    const s = useGameStore.getState();
    const id = owedVerb(level, s.unlockedTalents);
    if (!id) return;
    useGameStore.setState({ talentPoints: (s.talentPoints || 0) + 1, ember: Math.max(s.ember || 0, TASTE) });
    s.spendTalentPoint?.(id);
  });
}
