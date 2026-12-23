// story.ts — the order the missions are told in, when the next one may be heard of, and what ends the story. Pure.
export const STORY: readonly string[] = ['bell', 'mirror', 'pup', 'tower', 'maps', 'giant'];

type Records = Record<string, object | undefined> | undefined;
const done = (record: object | undefined): boolean => (record as { done?: unknown } | undefined)?.done === true;

/** Whether the mission told before `id` is done: the nearest earlier one that `built` has, so a mission still being made
 *  never holds up the ones after it. The first is always due. */
export function dueIn(id: string, missions: Records, built: readonly string[] = STORY): boolean {
  const before = STORY.slice(0, STORY.indexOf(id)).filter((m) => built.includes(m)).pop();
  return !before || done(missions?.[before]);
}

/** Whether the giant's treasure ends the game: true once `giant` is a line of list.ts. Until then the first dragon's death
 *  does. It is said here because a save loads before the missions' chunk does; story.test.ts holds the two together. */
const GIANT_IS_LIVE: boolean = false;
export const giantEnds = (): boolean => GIANT_IS_LIVE;

/** Whether the treasure on the sleeping island was taken in this world. Its record keeps `done` through every rematch. */
export const treasureTaken = (missions: Records): boolean => done(missions?.giant);

/** Whether a world is won, given the flag its save holds. That flag was the dragon's before the giant came: such a world is
 *  won again by its treasure, and its dragon stays slain by its tier (game/bossPersistence.js). */
export const wonWorld = (saved: unknown, missions: Records): boolean => treasureTaken(missions) || (!!saved && !giantEnds());
