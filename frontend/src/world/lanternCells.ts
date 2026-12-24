// lanternCells.ts: which cells of each chunk a lantern shines from, for the terrain worker: on the walls round it (caves/chunkLight.ts) and out of
// its own pane. A friend's `waits`: the block is in the ground at once, and its light changes when `light` is called for its cell.
import { BLOCK_ID } from './blockIds.ts';
import { PANE_DARK } from './smoothSurface.ts';

const LANTERN = BLOCK_ID.lantern;

export function lanternCells() {
  const lit = new Map<string, Set<number>>(), dark = new Map<string, Set<number>>();
  const add = (to: typeof lit, key: string, index: number) => { const had = to.get(key); if (had) had.add(index); else to.set(key, new Set([index])); };
  function light(key: string, index: number, block: number | null | undefined) {
    dark.get(key)?.delete(index);
    if (block === LANTERN) add(lit, key, index); else lit.get(key)?.delete(index);
  }
  return {
    /** Those of a chunk that light the walls. */
    of: (key: string): Iterable<number> => lit.get(key) ?? [],
    /** Its light is as `block` has it. */
    light,
    /** Cell `index` holds `block` now, or what the world made there. A pane that waits is dark, one that was put back too, or it would blink. */
    put(key: string, index: number, block: number | null, waits = false) {
      if (!waits) light(key, index, block);
      else if (block === LANTERN) add(dark, key, index);
    },
    /** The chunk's blocks as they are drawn: a lantern whose pane is dark carries PANE_DARK. */
    drawn(blocks: Uint8Array, key: string) {
      const cells = [...dark.get(key) ?? []].filter((index) => blocks[index] === LANTERN);
      if (!cells.length) return blocks;
      const out = blocks.slice();
      for (const index of cells) out[index] |= PANE_DARK;
      return out;
    },
    clear() { lit.clear(); dark.clear(); },
  };
}
