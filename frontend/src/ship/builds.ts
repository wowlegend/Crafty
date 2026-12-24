// builds.ts: what players set down in the water or dug out of its bed, as her keel meets it (ship.ts). The sea stands where the
// world made it (world/openWater.ts): a channel dug through dry land stays dry, and she keeps off it as before.
import { SEA_LEVEL } from '../world/oceanProfile.ts';

/** What stands from her keel to over her sailors' heads stops her, m over the still water; a bridge higher than that does not. */
const KEEL = SEA_LEVEL - 2, HEADS = SEA_LEVEL + 6;
/** How far down a dug bed is looked at: a bit for each cell. */
const BED = SEA_LEVEL - 16;
/** A record that keeps changing is read again no oftener than this, ms, and only with somebody `near` her: a much-built world takes a frame or two. */
const REST_MS = 500;

/** What the land is by itself at a place: its height, its top cell, and whether water stands there. */
interface Land { groundY: number; surfaceY: number; isWater: boolean }
const at = (x: number, z: number) => x * 1048576 + z;

export function buildsInWater(blocks: () => ReadonlyMap<string, number>, now: () => number, near: () => boolean = () => true) {
  let read: ReadonlyMap<string, number> | null = null, readAt = -Infinity;
  const tops = new Map<number, number>(), dug = new Map<number, number>();

  /** The record once through, kept by the column. A post is as wide as the hull's feelers are apart, so none slips between two. */
  const look = () => {
    const record = blocks();
    if (record === read || now() - readAt < REST_MS || !near()) return;
    read = record; readAt = now();
    tops.clear(); dug.clear();
    for (const [key, block] of record) {
      const a = key.indexOf('_', 1), b = key.indexOf('_', a + 1), y = Number(key.slice(a + 1, b));
      if (y >= HEADS || y < BED) continue;
      const x = Number(key.slice(0, a)), z = Number(key.slice(b + 1));
      if (block === 0) { if (y < SEA_LEVEL) dug.set(at(x, z), (dug.get(at(x, z)) ?? 0) | (1 << (y - BED))); } else if (y >= KEEL) {
        for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) tops.set(at(x + i, z + j), Math.max(tops.get(at(x + i, z + j)) ?? 0, y + 1));
      }
    }
  };

  /** The height of what she would touch at (x, z): the land's own there, or what players made of it. */
  return (x: number, z: number, land: Land): number => {
    look();
    const k = at(Math.floor(x), Math.floor(z)), top = tops.get(k), bed = land.isWater ? dug.get(k) : undefined;
    let ground = land.groundY;
    if (bed) {
      let y = land.surfaceY;
      while (y >= BED && bed & (1 << (y - BED))) y -= 1;
      if (y < land.surfaceY) ground = Math.min(ground, y + 1);
    }
    return top === undefined ? ground : Math.max(ground, top);
  };
}
