// farEdits.ts: what players cut and dug, as the land past the loaded chunks shows it. That land is worked out from the seed
// alone, so without this a felled wood stood again and a dug pit closed as soon as the player walked away. The far-land
// worker (world/farLand.worker.ts) keeps one of these and asks it as it plants and maps. Pure.
import { CHUNK_SIZE, chunkOf } from './chunkLayout.ts';
import { trunkLeft } from './treeCut.ts';
import { treeCells, type TreeKind } from './treePlanting.ts';

/** A cell a player changed: 0 where they left air, null where it is as it was made again. */
export type FarEdit = [x: number, y: number, z: number, block: number | null];
/** The block an edit left in a cell, undefined where nobody touched it. */
type EditAt = (x: number, y: number, z: number) => number | undefined;

/** Whether a tree rooted on (x, z), its ground's top cell at `surfaceY`, is down: the terrain worker's rule (world/treeCut.ts), told
 *  from the edits. `roll` is the draw its height came from. A tree is only ever the cells of its own chunk. */
export function treeFelled(edit: EditAt, kind: TreeKind, roll: number, x: number, surfaceY: number, z: number, seed = 0) {
  const { trunk } = treeCells(kind, roll, seed);
  const cell = (i: number) => { const [dx, dy, dz] = trunk[i]; return edit(x + dx, surfaceY + dy, z + dz); };
  return trunkLeft(trunk.length, (i) => trunk[i][1] - 1, (i) => cell(i) !== undefined, edit(x, surfaceY, z) !== undefined) !== 'whole';
}

/** A column dug down: how many metres its ground sank. */
export interface Dug { x: number; z: number; depth: number }

/** `surfaceY(x, z)` is the top cell of a column as the generator makes it. */
export function createFarEdits(surfaceY: (x: number, z: number) => number) {
  /** Chunk to column to what was left at each y. */
  const chunks = new Map<string, Map<string, Map<number, number>>>();
  const dug = new Map<string, Dug[]>();
  const at: EditAt = (x, y, z) => chunks.get(`${chunkOf(x)}_${chunkOf(z)}`)?.get(`${x}_${z}`)?.get(y);

  function digsOf(key: string) {
    const out: Dug[] = [];
    for (const [column, cells] of chunks.get(key) ?? []) {
      const [x, z] = column.split('_').map(Number), top = surfaceY(x, z);
      let y = top;
      while (cells.get(y) === 0) y -= 1;
      if (y < top) out.push({ x, z, depth: top - y });
    }
    return out;
  }

  return {
    at,
    /** Whether anything in chunk (cx, cz) was changed. */
    touched: (cx: number, cz: number) => chunks.has(`${cx}_${cz}`),
    /** Takes changes in. Returns the chunks they lie in, by their corner in metres. */
    take(cells: readonly FarEdit[]) {
      const touched = new Map<string, [x: number, z: number]>();
      for (const [x, y, z, block] of cells) {
        const cx = chunkOf(x), cz = chunkOf(z), key = `${cx}_${cz}`, column = `${x}_${z}`;
        touched.set(key, [cx * CHUNK_SIZE, cz * CHUNK_SIZE]);
        let columns = chunks.get(key);
        if (!columns) chunks.set(key, columns = new Map());
        let held = columns.get(column);
        if (!held) columns.set(column, held = new Map());
        if (block === null) held.delete(y); else held.set(y, block);
        if (held.size === 0) columns.delete(column);
        if (columns.size === 0) chunks.delete(key);
      }
      for (const key of touched.keys()) {
        const digs = digsOf(key);
        if (digs.length) dug.set(key, digs); else dug.delete(key);
      }
      return [...touched.values()];
    },
    /** What each changed chunk holds, as a number: the same for the same cells. */
    marks() {
      const out = new Map<string, number>();
      for (const [key, columns] of chunks) {
        let sum = 0;
        for (const [column, cells] of columns) {
          const [x, z] = column.split('_').map(Number);
          for (const [y, block] of cells) { let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791) ^ Math.imul(block + 1, 40503); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); sum = (sum + (h ^ (h >>> 13))) >>> 0; }
        }
        out.set(key, sum);
      }
      return out;
    },
    /** Every column dug down between two corners, metres. */
    digs(x0: number, z0: number, x1: number, z1: number) {
      const out: Dug[] = [];
      for (const [key, list] of dug) {
        const [cx, cz] = key.split('_').map(Number), x = cx * CHUNK_SIZE, z = cz * CHUNK_SIZE;
        if (x < x1 && z < z1 && x + CHUNK_SIZE > x0 && z + CHUNK_SIZE > z0) out.push(...list);
      }
      return out;
    },
  };
}
export type FarEdits = ReturnType<typeof createFarEdits>;

/** What `now` holds that `was` did not, as the far land takes it. Both are the store's worldBlocks, "x_y_z" to block. */
export function editsSince(was: ReadonlyMap<string, number>, now: ReadonlyMap<string, number>) {
  const out: FarEdit[] = [];
  const cell = (key: string, block: number | null) => { const [x, y, z] = key.split('_').map(Number); out.push([x, y, z, block]); };
  for (const [key, block] of now) if (was.get(key) !== block) cell(key, block);
  for (const key of was.keys()) if (!now.has(key)) cell(key, null);
  return out;
}
