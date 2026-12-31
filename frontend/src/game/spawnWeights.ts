/** One of `entries` by its weight, for a roll `r` in [0, 1). */
export function weightedPick<K>(entries: readonly (readonly [key: K, weight: number])[], r: number): K | null {
  let total = 0;
  for (const [, w] of entries) total += w;
  if (total <= 0) return entries.length ? entries[0][0] : null;
  let roll = r * total;
  for (const [key, w] of entries) {
    roll -= w;
    if (roll < 0) return key;
  }
  return entries[entries.length - 1][0];
}

/** Who walks a new land until its first dawn: the first fight's own (night/firstFight.ts PACK) and the boar. Each other kind is half a megabyte or more to fetch, and
 *  a newcomer's first ten minutes were spent on fetching seven of them; from the second day on there is somebody new to meet. */
export const FIRST_KINDS: ReadonlySet<string> = new Set(['zombie', 'emberhusk', 'skitterling', 'pig']);
/** And until their first blow: the one that comes over the cold fire at them, and the boar. The rest of the pack is fetched with that blow (night/night.ts). */
export const LONE_KINDS: ReadonlySet<string> = new Set(['zombie', 'pig']);
