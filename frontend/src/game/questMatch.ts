/** What a quest counts, and what happened (quests/useQuestSystem.ts updateQuestProgress). */
export type QuestType = 'kill' | 'kill_type' | 'cave_won' | 'spell_hit' | 'reach_shrine' | 'chest_open' | 'survive_nights';

/** Whether it advances this quest. A kill is told twice, as 'kill' and as 'kill_type' with the mob: a quest that counts any kill takes the first, a hunt the
 *  second and only for its own quarry. */
export function questMatches(quest: { readonly type: QuestType; readonly mobType?: string }, type: QuestType, extra: { readonly mobType?: string } = {}): boolean {
  return quest.type === type && (type !== 'kill_type' || quest.mobType === extra.mobType);
}
