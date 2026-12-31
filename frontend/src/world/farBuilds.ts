// farBuilds.ts: what players built, as it is seen from afar: boxes that hold the blocks of a chunk, runs of one block laid together, so that a
// tower stands on its hill for whoever walks home. The land's own maps cannot hold a wall (one height every two metres). Pure.
import { CHUNK_SIZE, chunkOf } from './chunkLayout.ts';

/** How far off a build is drawn, metres. */
export const FAR_BUILDS_M = 900;
/** The most boxes drawn at once, the nearest chunks' first. */
export const FAR_BOXES = 6000;
/** How many cells are gone over in a frame, to find what changed among all of them. */
const A_FRAME = 2000;
/** Its least corner, its size and its block. */
export type Box = readonly [x: number, y: number, z: number, w: number, h: number, d: number, block: number];

/** The blocks of a chunk laid together: up, then along x, then along z. */
export function boxesOf(cells: ReadonlyMap<string, readonly [x: number, y: number, z: number, block: number]>): Box[] {
  const taken = new Set<string>(), out: Box[] = [];
  const sorted = [...cells.values()].sort((a, b) => a[1] - b[1] || a[2] - b[2] || a[0] - b[0]);
  const is = (x: number, y: number, z: number, block: number) => { const k = `${x}_${y}_${z}`; return !taken.has(k) && cells.get(k)?.[3] === block; };
  for (const [x, y, z, block] of sorted) {
    if (!is(x, y, z, block)) continue;
    let w = 1, h = 1, d = 1;
    while (is(x, y + h, z, block)) h += 1;
    const wall = (dx: number, dz: number) => { for (let i = 0; i < h; i++) if (!is(x + dx, y + i, z + dz, block)) return false; return true; };
    while (wall(w, 0)) w += 1;
    const row = (dz: number) => { for (let i = 0; i < w; i++) if (!wall(i, dz)) return false; return true; };
    while (row(d)) d += 1;
    for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) for (let k = 0; k < d; k++) taken.add(`${x + i}_${y + j}_${z + k}`);
    out.push([x, y, z, w, h, d, block]);
  }
  return out;
}

export function createFarBuilds() {
  const chunks = new Map<string, { cells: Map<string, readonly [number, number, number, number]>; boxes: Box[] | null }>();
  let was: ReadonlyMap<string, number> = new Map(), pass: { now: ReadonlyMap<string, number>; cells: Iterator<[string, number]>; keys: Iterator<string>; moved: boolean } | null = null;
  const put = (key: string, block: number, stands: { has(key: string): boolean }) => {
    const [x, y, z] = key.split('_').map(Number), at = `${chunkOf(x)}_${chunkOf(z)}`;
    let c = chunks.get(at);
    if (block > 0) { if (!c) chunks.set(at, c = { cells: new Map(), boxes: null }); c.cells.set(key, [x, y, z, block]); } else if (!c?.cells.delete(key)) return false;
    c!.boxes = null;
    if (!c!.cells.size) chunks.delete(at);
    return !stands.has(at);
  };
  return {
    /** Takes the world's blocks as they are now, some of them a call: one block set makes a new map of all there are. True when they are all taken and
     *  something changed that is drawn, which what stands near is not. */
    take(now: ReadonlyMap<string, number>, stands: { has(key: string): boolean }): boolean {
      if (!pass && now === was) return false;
      const p = pass ??= { now, cells: now.entries(), keys: was.keys(), moved: false };
      for (let n = 0; n < A_FRAME; n++) {
        const cell = p.cells.next();
        if (!cell.done) { const [key, block] = cell.value; if (was.get(key) !== block && put(key, block, stands)) p.moved = true; continue; }
        const key = p.keys.next();
        if (key.done) { was = p.now; pass = null; return p.moved; }
        if (!p.now.has(key.value) && put(key.value, 0, stands)) p.moved = true;
      }
      return false;
    },
    /** The boxes to draw for an eye at (x, z): those of chunks that do not stand near it, the nearest first. */
    seen(x: number, z: number, stands: { has(key: string): boolean }): Box[] {
      const by: [d: number, key: string][] = [];
      for (const key of chunks.keys()) {
        if (stands.has(key)) continue;
        const [cx, cz] = key.split('_').map(Number), d = Math.hypot((cx + 0.5) * CHUNK_SIZE - x, (cz + 0.5) * CHUNK_SIZE - z);
        if (d < FAR_BUILDS_M) by.push([d, key]);
      }
      const out: Box[] = [];
      for (const [, key] of by.sort((a, b) => a[0] - b[0])) {
        const c = chunks.get(key)!;
        for (const box of (c.boxes ??= boxesOf(c.cells))) { if (out.length === FAR_BOXES) return out; out.push(box); }
      }
      return out;
    },
  };
}
