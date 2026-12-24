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
