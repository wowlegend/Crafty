// The bed that a waterfall's brook has washed out of the meadow it runs over (world/torrents.ts): no blade stands in it and no flower, and the ground there is wet
// earth and gravel. The land itself is made without knowing of any water, so what grows on it is thinned here, on the page, once a fall is found or a chunk comes.
import { CHUNK_SIZE } from './chunkLayout.ts';
import { COVER_KIND as K, PROP_STRIDE } from './coverKinds.ts';
import type { Cover } from './loadedCover.ts';
import type { Torrent } from './torrents.ts';

/** Where water runs over the ground of a chunk, by the chunk's key: a point a metre, and how far to either side it reaches. */
export type Beds = Map<string, { x: number; z: number; r: number }[]>;
/** What keeps its place in a brook: a body meets it. */
const STAYS = new Set<number>([K.boulderA, K.boulderB, K.log, K.stump, K.saguaro, K.saguaroOld, K.saguaroYoung]);

export function bedsOf({ strands }: Torrent): Beds {
  const beds: Beds = new Map();
  for (const way of strands) for (const { x, z, wide, air } of way) {
    if (air) continue;
    const r = Math.min(wide / 2, 1.5 + wide * 0.12) + 0.5, reach = r * 1.3 + 1;
    for (let cx = Math.floor((x - reach) / CHUNK_SIZE); cx <= Math.floor((x + reach) / CHUNK_SIZE); cx++) for (let cz = Math.floor((z - reach) / CHUNK_SIZE); cz <= Math.floor((z + reach) / CHUNK_SIZE); cz++) {
      const key = `${cx}_${cz}`, bed = beds.get(key);
      if (bed) bed.push({ x, z, r }); else beds.set(key, [{ x, z, r }]);
    }
  }
  return beds;
}

/** What stands on the chunk `key`, with the bed washed out of it. */
export function washed(key: string, { tile, props }: Cover, bed: readonly { x: number; z: number; r: number }[]): Cover {
  const [cx, cz] = key.split('_').map(Number) as [number, number], { shape, mat, wild, root, bloom } = tile;
  /** 1 in the bed, 0 out of it. */
  const inIt = (x: number, z: number) => {
    let s = 0;
    for (const b of bed) s = Math.max(s, Math.min(1, Math.max(0, (1.3 - Math.hypot(x - b.x, z - b.z) / b.r) / 0.5)));
    return s;
  };
  for (let z = 0; z < CHUNK_SIZE; z++) for (let x = 0; x < CHUNK_SIZE; x++) {
    const s = inIt(cx * CHUNK_SIZE + x + 0.5, cz * CHUNK_SIZE + z + 0.5), o = (z * CHUNK_SIZE + x) * 4;
    if (!s) continue;
    shape[o + 2]! *= 1 - 0.7 * s; shape[o + 3]! *= Math.max(0, 1 - 1.6 * s); bloom[o + 3]! *= 1 - s;
    wild[o + 3] = Math.max(wild[o + 3]!, 235 * s);
    mat[o + 2] = Math.max(mat[o + 2]!, (255 - mat[o]!) * 0.6 * s);
    for (let k = 0; k < 3; k++) root[o + k]! *= 1 - 0.4 * s;
  }
  const { data, starts } = props;
  for (let kind = 0; kind + 1 < starts.length; kind++) if (!STAYS.has(kind)) for (let n = starts[kind]!; n < starts[kind + 1]!; n++) {
    const o = n * PROP_STRIDE;
    if (inIt(data[o]!, data[o + 2]!) > 0.4) data[o + 3] = 0;
  }
  return { tile, props };
}
