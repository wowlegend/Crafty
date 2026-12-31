// reliefRests.ts: where a cliff's stone is left on the land's surface and not worn back from it (relief.ts): against a block, which was set on that surface
// and hung in front of the stone, a lantern as well as a house's wall. Two chunks that share a seam read the same cells, so both leave the same corners alone.
import { BLOCK_ID } from './blockIds.ts';
import { CHUNK_SIZE } from './chunkLayout.ts';
import { APRON, CUBE, SPAN, fieldIndex } from './smoothMesher.ts';

/** How much of the wear a place on a chunk's surface may have, 0 to 1. */
export type Free = (x: number, y: number, z: number) => number;

/** Metres from a block within which the stone stays, and past which it is worn as anywhere: no further than the cells that both chunks of a seam read (APRON). */
const NEAR = 1, FAR = 1.5;
const free = (away: number, near: number, far: number) => Math.min(1, Math.max(0, (away - near) / (far - near)));
/** What also grows: a tree's cells are blocks to the chunk beside it alone, so these count only where a player set them. */
const GROWS: readonly number[] = [BLOCK_ID.wood, BLOCK_ID.leaves, BLOCK_ID.cactus];
const beside = new Uint8Array(SPAN * SPAN);

/** For the chunk whose cells `kind` and `type` hold (smoothChunk.ts fieldInputs), up to `height`. `placed`: whether a player set what is at a cell. Null where nothing stands. */
export function reliefRests({ kind, type, height }: { kind: Uint8Array; type: Uint8Array; height: number }, placed: (x: number, y: number, z: number) => boolean): Free | null {
  const layer = SPAN * SPAN, isBlock = (f: number) => kind[f] === CUBE;
  let any = false;
  beside.fill(0);
  const four = new Uint32Array(kind.buffer, kind.byteOffset, (layer * height) >> 2);
  for (let w = 0; w < four.length; w++) if (four[w] & CUBES) for (let f = w << 2; f < (w << 2) + 4; f++) if (isBlock(f)) { beside[f % layer] = 1; any = true; }
  if (!any) return null;
  const last = CHUNK_SIZE + APRON - 1;
  return (x, y, z) => {
    let least = FAR;
    const x0 = Math.max(-APRON, Math.floor(x - FAR)), x1 = Math.min(last, Math.floor(x + FAR)), y0 = Math.max(0, Math.floor(y - FAR)), y1 = Math.min(height - 1, Math.floor(y + FAR));
    for (let k = Math.max(-APRON, Math.floor(z - FAR)); k <= Math.min(last, Math.floor(z + FAR)); k++) for (let i = x0; i <= x1; i++) {
      if (!beside[fieldIndex(i, 0, k)]) continue;
      const dx = Math.max(i - x, 0, x - i - 1), dz = Math.max(k - z, 0, z - k - 1);
      for (let j = y0; j <= y1; j++) {
        const f = fieldIndex(i, j, k);
        if (!isBlock(f) || (GROWS.includes(type[f]) && !placed(i, j, k))) continue;
        least = Math.min(least, Math.hypot(dx, Math.max(j - y, 0, y - j - 1), dz));
      }
    }
    return free(least, NEAR, FAR);
  };
}
const CUBES = CUBE * 0x01010101;
