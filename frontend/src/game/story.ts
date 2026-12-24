// story.ts — the one road through the game: the missions, then the Shadow Dragon, then the giant and its treasure. Pure.
export const STORY = ['bell', 'mirror', 'pup', 'tower', 'maps', 'dragon', 'giant'] as const;
export type Step = (typeof STORY)[number];

/** Whether this world's dragon has fallen, in this game or in a save from any older one. */
export const dragonFell = (s: { bossTier?: number; bossDefeated?: boolean; gameWon?: boolean }): boolean => (s.bossTier ?? 0) >= 1 || s.bossDefeated === true || s.gameWon === true;

/** Whether everything told before `id` is done: each earlier step that `built` has, so one still being made never holds up
 *  the ones after it. The first is always due. */
export function dueIn(id: string, done: Record<string, { done?: boolean; [k: string]: unknown } | undefined> | undefined, built: readonly string[] = STORY): boolean {
  return STORY.slice(0, STORY.indexOf(id as Step)).filter((m) => built.includes(m)).every((m) => done?.[m]?.done === true);
}

type Records = Record<string, object | undefined> | undefined;
/** Whether the giant's treasure was taken in this world, which is what wins it. Its record keeps `done` through every
 *  rematch. A world whose save says it was won by its dragon, from before there was a giant, is won again by this. */
export const treasureTaken = (missions: Records): boolean => (missions?.giant as { done?: unknown } | undefined)?.done === true;

/** The old places that feed the great ring's light, in the story's order: each one mended raises a piece of it (missions/mend/ring.ts). */
export const PIECES = Object.freeze(['bell', 'mirror', 'pup', 'tower', 'maps', 'giant'] as const);
const did = (missions: Records, id: string): boolean => (missions?.[id] as { done?: unknown } | undefined)?.done === true;
export const mended = (missions: Records): number => PIECES.filter((id) => did(missions, id)).length;
/** Pieces won that have not yet risen: they join the next time the player is home to see it. */
export const pieceWaits = (missions: Records): boolean => {
  const joined = ((missions?.mend as { ring?: Record<string, unknown> } | undefined)?.ring ?? {});
  return PIECES.some((id) => did(missions, id) && joined[id] !== true);
};
