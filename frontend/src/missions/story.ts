// story.ts — the one road through the game: the missions, then the Shadow Dragon, then the giant and its treasure. Pure.
export const STORY = ['bell', 'mirror', 'pup', 'tower', 'maps', 'dragon', 'giant'] as const;
export type Step = (typeof STORY)[number];

/** What the game ends with. The dragon stands in until the giant is built; whoever adds the giant to MISSIONS changes this,
 *  and from then on the dragon's fall opens the last step instead (story.test.ts holds the two together). */
export const THE_END: 'dragon' | 'giant' = 'dragon';

/** Whether this world's dragon has fallen, in this game or in a save from any older one. */
export const dragonFell = (s: { bossTier?: number; bossDefeated?: boolean; gameWon?: boolean }): boolean => (s.bossTier ?? 0) >= 1 || s.bossDefeated === true || s.gameWon === true;

/** Whether everything told before `id` is done: each earlier step that `built` has, so one still being made never holds up
 *  the ones after it. The first is always due. */
export function dueIn(id: string, done: Record<string, { done?: boolean; [k: string]: unknown } | undefined> | undefined, built: readonly string[] = STORY): boolean {
  return STORY.slice(0, STORY.indexOf(id as Step)).filter((m) => built.includes(m)).every((m) => done?.[m]?.done === true);
}
