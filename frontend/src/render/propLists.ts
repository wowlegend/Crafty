// Which flowers, stones and bushes are drawn, and from which model. The terrain worker sorts a chunk's things by kind
// (world/coverProps.ts packed), so a kind's list for the frame is a run of each chunk in reach, copied whole: the near
// chunks' into the detailed model's list and the rest into the light one's. Pure.
import { COVER_KINDS, PROP_STRIDE } from '../world/coverKinds.ts';
import { CHUNK_SIZE } from '../world/chunkLayout.ts';
import type { CoverThings } from '../world/coverProps.ts';

/** `data` grows to what it is asked to hold. */
export interface PropList { data: Float32Array<ArrayBuffer>; count: number }
/** A chunk's things, and whether the view meets the chunk. */
export interface PropChunk { cx: number; cz: number; props: CoverThings; seen: boolean }
/** A list for each of a kind's two models. */
export const propLists = () => COVER_KINDS.map((): [near: PropList, far: PropList] => [{ data: new Float32Array(PROP_STRIDE * 64), count: 0 }, { data: new Float32Array(PROP_STRIDE * 64), count: 0 }]);

/**
 * Fill `lists` for an eye at (x, z). A
 * kind that casts a shadow is listed all round within `castReach` metres, so turning round never drops a shadow in view.
 */
export function listProps(lists: ReturnType<typeof propLists>, chunks: readonly PropChunk[], { x, z, scale, castReach = 40 }: { x: number; z: number; scale: number; castReach?: number }) {
  for (const l of lists) { l[0].count = 0; l[1].count = 0; }
  for (const { cx, cz, props, seen } of chunks) {
    const x0 = cx * CHUNK_SIZE, z0 = cz * CHUNK_SIZE;
    const d = Math.hypot(Math.max(x0 - x, 0, x - x0 - CHUNK_SIZE), Math.max(z0 - z, 0, z - z0 - CHUNK_SIZE));
    for (let k = 0; k < COVER_KINDS.length; k++) {
      const from = props.starts[k], n = props.starts[k + 1] - from;
      if (n === 0) continue;
      const kind = COVER_KINDS[k];
      if (d >= kind.reach * scale || !(seen || (kind.casts && d < castReach))) continue;
      const list = lists[k][d < kind.lod * scale ? 0 : 1];
      const need = (list.count + n) * PROP_STRIDE;
      if (need > list.data.length) { const b = new Float32Array(Math.max(need, list.data.length * 2)); b.set(list.data); list.data = b; }
      list.data.set(props.data.subarray(from * PROP_STRIDE, (from + n) * PROP_STRIDE), list.count * PROP_STRIDE);
      list.count += n;
    }
  }
}
