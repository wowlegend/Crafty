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

function add(list: PropList, data: Float32Array, from: number, n: number) {
  const need = (list.count + n) * PROP_STRIDE;
  if (need > list.data.length) { const b = new Float32Array(Math.max(need, list.data.length * 2)); b.set(list.data); list.data = b; }
  for (let i = from * PROP_STRIDE, o = list.count * PROP_STRIDE; o < need;) list.data[o++] = data[i++];
  list.count += n;
}

/**
 * Fill `lists` for an eye at (x, z). `fine` is the part of its distance within which a small flower is drawn petal by petal. A
 * kind that casts a shadow is listed all round within `castReach` metres, so turning round never drops a shadow in view.
 */
export function listProps(lists: ReturnType<typeof propLists>, chunks: readonly PropChunk[], { x, z, scale, fine = 1, castReach = 40 }: { x: number; z: number; scale: number; fine?: number; castReach?: number }) {
  for (const l of lists) { l[0].count = 0; l[1].count = 0; }
  for (const { cx, cz, props, seen } of chunks) {
    const x0 = cx * CHUNK_SIZE, z0 = cz * CHUNK_SIZE;
    const d = Math.hypot(Math.max(x0 - x, 0, x - x0 - CHUNK_SIZE), Math.max(z0 - z, 0, z - z0 - CHUNK_SIZE));
    for (let k = 0; k < COVER_KINDS.length; k++) {
      const from = props.starts[k], n = props.starts[k + 1] - from;
      if (n === 0) continue;
      const kind = COVER_KINDS[k];
      if (d >= kind.reach * scale || !(seen || (kind.casts && d < castReach))) continue;
      const near = d < kind.lod * scale, [close, far] = lists[k];
      if (!near || !kind.share) { add(near ? close : far, props.data, from, n); continue; }
      // small and many: each by its own distance, or a whole chunk of flowers is drawn petal by petal for the nearest one's sake
      const r2 = (kind.lod * scale * fine) ** 2;
      for (let i = from; i < from + n; i++) add((props.data[i * PROP_STRIDE] - x) ** 2 + (props.data[i * PROP_STRIDE + 2] - z) ** 2 < r2 ? close : far, props.data, i, 1);
    }
  }
}
