// farBuilds.ts: what players built, as it is seen from afar: boxes that hold the blocks of a chunk, runs of one block laid together, so that a
// tower stands on its hill for whoever walks home. The land's own maps cannot hold a wall (one height every two metres). Pure.
import { CHUNK_SIZE, chunkOf } from './chunkLayout.ts';

/** How far off a build is drawn, metres. */
export const FAR_BUILDS_M = 900;
/** The most boxes drawn at once, the nearest chunks' first. */
export const FAR_BOXES = 6000;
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
  let was: ReadonlyMap<string, number> = new Map();
  return {
    /** Takes the world's blocks as they are now. True when anything built changed. */
    take(now: ReadonlyMap<string, number>): boolean {
      if (now === was) return false;
      let moved = false;
      const put = (key: string, block: number) => {
        const [x, y, z] = key.split('_').map(Number), at = `${chunkOf(x)}_${chunkOf(z)}`;
        let c = chunks.get(at);
        if (block > 0) { if (!c) chunks.set(at, c = { cells: new Map(), boxes: null }); c.cells.set(key, [x, y, z, block]); } else if (!c?.cells.delete(key)) return;
        c!.boxes = null;
        moved = true;
        if (!c!.cells.size) chunks.delete(at);
      };
      for (const [key, block] of now) if (was.get(key) !== block) put(key, block);
      for (const key of was.keys()) if (!now.has(key)) put(key, 0);
      was = now;
      return moved;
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
