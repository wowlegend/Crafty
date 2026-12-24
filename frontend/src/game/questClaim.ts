// questClaim.ts: a claim, worked out from the quests and what is claimed, with nothing of React in it: two quests often finish in one tick, and each must be
// paid once.
export const MAX_ACTIVE_QUESTS = 3;

/** What a claim needs to know of a quest in the feed. */
export interface FeedQuest { readonly id: string; readonly completed?: boolean; readonly claimed?: boolean }

/** The claim of `questId`: the quests and claims after it, and the quest to pay for; null for one that is not done or was claimed already. `pickNext` gives the
 *  quest that takes its place. */
export function reduceClaim<Q extends FeedQuest>(state: { quests: Q[]; completedQuestIds: Set<string> }, questId: string, pickNext: (claimedIds: Set<string>, active: Q[]) => Q): { quests: Q[]; completedQuestIds: Set<string>; claimed: Q | null } {
  const claimed = state.quests.find((q) => q.id === questId && q.completed && !q.claimed);
  if (!claimed) return { ...state, claimed: null };
  const completedQuestIds = new Set(state.completedQuestIds).add(questId);
  const quests = state.quests.filter((q) => q.id !== questId && !q.claimed);
  if (quests.length < MAX_ACTIVE_QUESTS) quests.push(pickNext(completedQuestIds, quests));
  return { quests, completedQuestIds, claimed };
}
