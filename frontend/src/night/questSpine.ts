// questSpine.ts: how the story begins (game/road.ts BEATS), pure: Old Pike hands the fire over, Mara gives a shield, and the
// first dawn is seen. The missions carry it on from there (game/story.ts).
//
// The record is { index, held }: how many of the beats are behind the player, and while one is still to come, whether a night is
// already behind them. It rides in the save's questState.spine. A save from when there were six beats (a shrine, a captain and the
// dragon came after the night, and { index, accepted, done } was the record) stands past the last of these.
import type { QuestSpine } from '../store/gameState.ts';
import type { ItemName } from '../data/items.ts';
import type { NeighbourRole } from '../world/hubLayout.ts';
import { BEATS, type Beat } from '../game/road.ts';

/** Who gives each and what it pays; the night is given by nobody and ends with the dawn. */
export const PAYS: Readonly<Record<Beat, { giver: NeighbourRole | null; xp: number; coins: number; gift?: ItemName }>> = {
  pike: { giver: 'guide', xp: 40, coins: 10 },
  shield: { giver: 'smith', xp: 60, coins: 0, gift: 'Wooden Shield' },
  night: { giver: null, xp: 120, coins: 20 },
};

/** The beat the story stands at, or null once the missions have it. */
export const currentBeat = (spine: QuestSpine | null | undefined): Beat | null => (spine && BEATS[spine.index]) ?? null;

/** Whether a saved record is from before this story, when nothing waited for its first beats: it has more in it, or is not there. */
export const fromBefore = (saved: unknown): boolean => !saved || typeof saved !== 'object' || 'accepted' in saved;

/** The record of a player so far on: one whose beats are all behind them says nothing of a night. */
export const spineAt = (index: number, held = false): QuestSpine => ({ index, ...(held && index < BEATS.length && { held }) });

/** A saved record made safe: anything that is no count starts the story over, but for a save from before there was one whose
 *  first kill was paid for. */
export function sanitizeSpine(saved: unknown, claimedQuestIds: unknown = []): QuestSpine {
  const { index, held } = (saved ?? {}) as Partial<QuestSpine>;
  if (typeof index === 'number' && Number.isInteger(index) && index >= 0) return spineAt(Math.min(index, BEATS.length), held === true);
  return { index: Array.isArray(claimedQuestIds) && claimedQuestIds.includes('first_blood') ? 1 : 0 };
}

/** The story after the beat it stands at. */
export const onward = (spine: QuestSpine): QuestSpine => (currentBeat(spine) ? spineAt(spine.index + 1, spine.held) : spine);
