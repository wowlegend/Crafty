// blockRecord.ts: the store's record of the player's block edits ("x_y_z" to block number), in the order they were made. A Map keeps a key
// where it was first set, so a placement deletes the key before it sets it: the siege reads the newest builds from the Map's end
// (night/buildMemory.ts), and a wall raised on ground that was mined earlier is the newest.

/** A copy of `blocks` (the store's worldBlocks) with each of `keys` set to block `id`, each moved to the end of the Map. */
export function recordPlaced(blocks: ReadonlyMap<string, number>, keys: Iterable<string>, id: number) {
  const next = new Map(blocks);
  for (const k of keys) {
    next.delete(k);
    next.set(k, id);
  }
  return next;
}
