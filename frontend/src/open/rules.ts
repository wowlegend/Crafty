// rules.ts: what strangers' hands may do to a world they share. Pure: a cell, whose hand, and what was there.
//   What somebody built is theirs: nobody else breaks it, or builds against it closer than KEEP_M.
//   The village round the Hearth is everybody's, and nobody builds or digs there.
//   A chest is its owner's. So nothing changes hands here, and a page that lies about its bag enriches nobody.
import { cellKeyParts } from './cells.ts';

/** A cell as it is kept: its key, what is there (null: as the land was made), whose hand. */
export type Placed = [key: string, block: number | null, whose: string];

/** Nobody else's hand comes nearer than this to what somebody built, metres. */
const KEEP_M = 3;
/** Nobody builds or digs this near the Hearth. */
export const VILLAGE_M = 44;
/** The most cells one player may have changed in a world, and all of them together. */
const EACH = 6000, ALL = 60000;
/** The most chests, the same way: whoever comes in is sent every one. */
const CHESTS_EACH = 20, CHESTS = 300;
/** How many cells a hand may change at once, and how many of them it gets back each second. */
const AT_ONCE = 600, A_SECOND = 5;

export function makeRules(cells: Iterable<Placed>, chests: Iterable<[key: string, whose: string]>, now = () => performance.now()) {
  const hand = new Map<string, { whose: string; built: boolean }>();
  const count = new Map<string, number>();
  const owners = new Map(chests);
  const dirty = new Set<string>();
  const left = new Map<string, { n: number; at: number }>();
  const add = (whose: string, n: number) => count.set(whose, Math.max(0, (count.get(whose) ?? 0) + n));
  for (const [k, v, whose] of cells) { hand.set(k, { whose, built: v !== null && v > 0 }); add(whose, 1); }

  /** Take one change from what `whose` has left. */
  function spend(whose: string) {
    const t = now(), was = left.get(whose), n = was ? Math.min(AT_ONCE, was.n + ((t - was.at) / 1000) * A_SECOND) : AT_ONCE;
    left.set(whose, { n: n < 1 ? n : n - 1, at: t });
    return n >= 1;
  }

  /** Whether somebody else built within KEEP_M of a cell. */
  function anothers(whose: string, x: number, y: number, z: number) {
    for (let dy = -KEEP_M; dy <= KEEP_M; dy++) for (let dz = -KEEP_M; dz <= KEEP_M; dz++) for (let dx = -KEEP_M; dx <= KEEP_M; dx++) {
      const h = hand.get(`${x + dx}_${y + dy}_${z + dz}`);
      if (h?.built && h.whose !== whose) return true;
    }
    return false;
  }

  return {
    mayDig(whose: string, key: string, block: number | null, was: number | undefined) {
      const c = cellKeyParts(key);
      if (!c || block === was) return false;
      const [x, y, z] = c;
      if (Math.hypot(x, z) < VILLAGE_M) return false;
      if (!hand.has(key) && (hand.size >= ALL || (count.get(whose) ?? 0) >= EACH)) return false;
      return !anothers(whose, x, y, z) && spend(whose);
    },
    dug(whose: string, cells: readonly (readonly [key: string, block: number | null])[]) {
      for (const [k, v] of cells) {
        const was = hand.get(k);
        if (was) add(was.whose, -1);
        if (v === null) hand.delete(k); else { hand.set(k, { whose, built: v > 0 }); add(whose, 1); }
        owners.delete(k); // a chest goes with its cell, and the next one there is whoever's puts it
        dirty.add(k);
      }
    },
    mayOpen(whose: string, key: string) {
      const of = owners.get(key);
      if (of !== undefined) return of === whose;
      const h = hand.get(key);
      if (!h?.built || h.whose !== whose || owners.size >= CHESTS || [...owners.values()].filter((w) => w === whose).length >= CHESTS_EACH) return false;
      owners.set(key, whose);
      return true;
    },
    whose: (key: string) => hand.get(key)?.whose ?? '',
    whoseChest: (key: string) => owners.get(key) ?? hand.get(key)?.whose ?? '',
    /** The cells changed since they were last kept. */
    changed: () => [...dirty],
    kept: () => dirty.clear(),
  };
}
