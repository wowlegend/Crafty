// story.ts — the order the missions are told in, and when the next one may be heard of. Pure.
export const STORY: readonly string[] = ['bell', 'mirror', 'pup', 'tower', 'maps', 'giant'];

/** Whether the mission told before `id` is done: the nearest earlier one that `built` has, so a mission still being made
 *  never holds up the ones after it. The first is always due. */
export function dueIn(id: string, missions: Record<string, { done?: boolean; [k: string]: unknown } | undefined> | undefined, built: readonly string[] = STORY): boolean {
  const before = STORY.slice(0, STORY.indexOf(id)).filter((m) => built.includes(m)).pop();
  return !before || missions?.[before]?.done === true;
}
