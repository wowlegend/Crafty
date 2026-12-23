// verbGifts.ts: the binding of monsters comes with a level, as the elements do (powers/book.ts).
import { useGameStore } from '../store/useGameStore.jsx';
import { EVENTS, on } from '../game/eventBus.ts';
import type { GameState } from '../store/gameState.ts';
import type { Ranks, TalentId } from '../game/talentTree.ts';

export const VERB_LEVELS: readonly (readonly [level: number, talent: TalentId])[] = [[4, 'soulbind_snare']];

/** The first power a player of `level` is owed and has not got, or null. */
export function owedVerb(level: number, unlocked?: Ranks) {
  return VERB_LEVELS.find(([at, id]) => level >= at && !((unlocked?.[id] ?? 0) > 0))?.[1] ?? null;
}

function give(level: number) {
  const s = useGameStore.getState();
  const id = owedVerb(level, s.unlockedTalents);
  if (!id) return;
  useGameStore.setState({ talentPoints: (s.talentPoints || 0) + 1 });
  s.spendTalentPoint?.(id);
}

/** At the level that brings it, and to a character who was past that level when their save was opened. */
export function giveVerbs() {
  let loaded = useGameStore.getState().worldLoadedAt;
  const look = (s: GameState) => { if (s.worldLoadedAt !== loaded) { loaded = s.worldLoadedAt; give(s.level); } };
  const offs = [on(EVENTS.levelUp, give), useGameStore.subscribe(look)];
  give(useGameStore.getState().level);
  return () => { for (const off of offs) off(); };
}
