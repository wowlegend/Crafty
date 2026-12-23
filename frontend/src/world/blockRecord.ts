// blockRecord.ts — the store's record of the player's block edits ("x_y_z" -> block id), in the order they were made.
//
// A Map keeps a key where it was first set, so a cell the player mined and then built on again would keep the mine's old
// place. The siege's build anchor (night/buildMemory.js) reads the newest placements from the Map's end, so a placement
// deletes the key before it sets it: a wall raised on ground cleared earlier is the newest build, not an old one. Saves
// keep the same entries; only their order changes.

/** A copy of `blocks` (the store's worldBlocks) with each of `keys` set to block `id`, each moved to the end of the Map. */
export function recordPlaced(blocks: ReadonlyMap<string, number>, keys: Iterable<string>, id: number) {
  const next = new Map(blocks);
  for (const k of keys) {
    next.delete(k);
    next.set(k, id);
  }
  return next;
}
