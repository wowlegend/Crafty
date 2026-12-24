// caveCull.ts: which air is joined to the open sky, face to face, inside a chunk and its two columns of apron. A triangle on air that is not
// is a cave triangle, and the mesh lists those last (`surfaceIndexCount`, smoothMesher.ts): four in five of a chunk's are. It is local, so not
// enough to hide by: a tunnel whose mouth is in the next chunk is a cave here and can be seen into from outside (landMesh.ts hides by distance).
// It errs toward drawing: a cube on the ground (a trunk, a roof) is no lid, and water is as open as air.
import { CHUNK_HEIGHT } from './chunkLayout.ts';

const COLUMN_WORDS = CHUNK_HEIGHT / 32;

/** Fills bits up through `air` from the ones in `v`, 32 cells in five steps. */
const fillUp = (v: number, air: number) => {
  v |= air & (v << 1); air &= air << 1;
  v |= air & (v << 2); air &= air << 2;
  v |= air & (v << 4); air &= air << 4;
  v |= air & (v << 8); air &= air << 8;
  return v | (air & (v << 16));
};
export const fillDown = (v: number, air: number) => {
  v |= air & (v >>> 1); air &= air >>> 1;
  v |= air & (v >>> 2); air &= air >>> 2;
  v |= air & (v >>> 4); air &= air >>> 4;
  v |= air & (v >>> 8); air &= air >>> 8;
  return v | (air & (v >>> 16));
};

let queue = new Int32Array(0), queued = new Uint8Array(0);

/**
 * Which air is joined to the sky. `ground` holds one bit a cell, set where it is solid, by column: word (z * span + x) *
 * 8 + (y >> 5), bit y & 31. The cells from `height` up are sky. Writes `out`, laid out the same, and returns it.
 */
export function skyReach(ground: Uint32Array, span: number, height: number, out: Uint32Array) {
  const columns = span * span, words = (height + 31) >> 5;
  if (queue.length < columns) { queue = new Int32Array(columns); queued = new Uint8Array(columns); }
  // The cells of the last word past `height`: air, and joined to the sky.
  const over = height & 31 ? -1 << (height & 31) : 0;
  const airOf = (c: number, w: number) => ~ground[c * COLUMN_WORDS + w] | (w === words - 1 ? over : 0);
  /** Joins to what is reached in column c the air over and under it. */
  const spread = (c: number) => {
    const at = c * COLUMN_WORDS;
    let carry = 0;
    for (let w = 0; w < words; w++) {
      const air = airOf(c, w);
      out[at + w] = fillUp(out[at + w] | (carry & air), air);
      carry = out[at + w] >>> 31;
    }
    carry = 0;
    for (let w = words - 1; w >= 0; w--) {
      const air = airOf(c, w);
      out[at + w] = fillDown(out[at + w] | (carry & air), air);
      carry = (out[at + w] & 1) << 31;
    }
  };
  let head = 0, waiting = columns;
  for (let c = 0; c < columns; c++) {
    const at = c * COLUMN_WORDS;
    out.fill(0, at, at + words);
    out[at + words - 1] = airOf(c, words - 1) & (1 << 31);
    spread(c);
    queue[c] = c; queued[c] = 1;
  }
  const into = (c: number, n: number) => {
    let more = 0;
    for (let w = 0; w < words; w++) {
      const add = out[c * COLUMN_WORDS + w] & airOf(n, w) & ~out[n * COLUMN_WORDS + w];
      if (add === 0) continue;
      out[n * COLUMN_WORDS + w] |= add;
      more = 1;
    }
    if (!more) return;
    spread(n);
    if (queued[n]) return;
    queued[n] = 1;
    queue[(head + waiting++) % columns] = n;
  };
  while (waiting > 0) {
    const c = queue[head];
    head = (head + 1) % columns; waiting--;
    queued[c] = 0;
    const x = c % span;
    if (x > 0) into(c, c - 1);
    if (x < span - 1) into(c, c + 1);
    if (c >= span) into(c, c - span);
    if (c < columns - span) into(c, c + span);
  }
  return out;
}
