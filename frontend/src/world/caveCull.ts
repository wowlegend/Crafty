// caveCull.ts — what of a chunk lies out of sight underground, for a renderer that wants to skip it. Two answers, both
// from the chunk's cells alone, worked out by the terrain worker with the mesh:
//
//  - SKY REACH: which air is joined to the open sky, cell face to cell face, inside the chunk and its two columns of
//    apron. A triangle on air that is not is a CAVE triangle, and the mesh lists those last (`surfaceIndexCount`,
//    world/smoothMesher.js). Four in five of a chunk's ground triangles are.
//  - SECTION MASKS: for each 16 m of the chunk's height, which pairs of the section's six faces are joined through cells
//    that are not solid (`sections`; Minecraft's cave culling). A walk from the camera's section, face to face through
//    the masks, meets every section that can be seen.
//
// The first is local, so it is not enough to hide by: a tunnel whose mouth is in the next chunk is a cave here and can be
// seen into from outside. Hide a chunk's cave triangles only while the walk does not reach the sections that hold them.
//
// Each errs toward drawing. A cube standing on the ground (a trunk, a player's roof) is no lid to the sky reach, and
// water is as open as air to both. The smooth surface follows its cells to half a cell, and where it meets a cube it
// may round off a corner the cells close; a gap like that is centimetres wide and is not counted.
//
// Pure, on bit sets, so it costs a chunk about a tenth of a millisecond.
import { CHUNK_SIZE, CHUNK_HEIGHT } from './chunkLayout.ts';

const COLUMN_WORDS = CHUNK_HEIGHT / 32;

/** Fills bits up through `air` from the ones in `v`, 32 cells in five steps. */
const fillUp = (v: number, air: number) => {
  v |= air & (v << 1); air &= air << 1;
  v |= air & (v << 2); air &= air << 2;
  v |= air & (v << 4); air &= air << 4;
  v |= air & (v << 8); air &= air << 8;
  return v | (air & (v << 16));
};
const fillDown = (v: number, air: number) => {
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

/** The six faces of a section, as the masks number them. */
export const FACE = { west: 0, east: 1, down: 2, up: 3, north: 4, south: 5 } as const; // -x +x -y +y -z +z
/** Metres of a section's height; a chunk has CHUNK_HEIGHT / SECTION_HEIGHT of them, from y 0 up. */
export const SECTION_HEIGHT = 16;
/** Every pair of faces joined: a section of open air. */
export const ALL_JOINED = 0x7fff;

/** The bit of a section's mask for faces a and b, either way round: 01 02 03 04 05 12 13 14 15 23 24 25 34 35 45. */
export function pairBit(a: number, b: number) {
  const lo = Math.min(a, b), hi = Math.max(a, b);
  return 1 << (lo * (11 - lo) / 2 + hi - lo - 1);
}
/** The pairs among a set of faces (a bit a face), as mask bits. */
const PAIRS_OF = Uint16Array.from({ length: 64 }, (_, faces) => {
  let mask = 0;
  for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) if ((faces >> a) & (faces >> b) & 1) mask |= pairBit(a, b);
  return mask;
});

const ROWS = SECTION_HEIGHT * CHUNK_SIZE; // [(y & 15) * 16 + z], bit x
const open = new Uint16Array(ROWS);
const rowStack = new Int32Array(ROWS * CHUNK_SIZE), bitStack = new Int32Array(ROWS * CHUNK_SIZE);

/**
 * The section masks of a chunk's blocks (chunkLayout.js voxelIndex), from y 0 up: bit pairBit(a, b) set where a path of
 * air and water, cell face to cell face, joins faces a and b of the section.
 */
export function sectionMasks(blocks: Uint8Array) {
  const out = new Uint16Array(CHUNK_HEIGHT / SECTION_HEIGHT);
  const words = new Uint32Array(blocks.buffer, blocks.byteOffset, blocks.length >> 2);
  const perSection = words.length / out.length;
  for (let s = 0; s < out.length; s++) {
    let solids = 0;
    for (let r = 0, w = s * perSection; r < ROWS; r++) {
      let row = 0;
      for (let q = 0; q < CHUNK_SIZE; q += 4, w++) {
        const four = words[w];
        if (four === 0 || four === 0x09090909) { row |= 15 << q; continue; }
        for (let k = 0; k < 4; k++) { const b = (four >>> (k * 8)) & 255; if (b === 0 || b === 9) row |= 1 << (q + k); }
      }
      open[r] = row;
      if (row !== 0xffff) solids++;
    }
    out[s] = solids === 0 ? ALL_JOINED : joinedFaces();
  }
  return out;
}

/** The mask of the section in `open`, which it uses up: each body of open cells that touches a face is walked once. */
function joinedFaces() {
  let mask = 0;
  for (let start = 0; start < ROWS && mask !== ALL_JOINED; start++) {
    while (open[start] !== 0) {
      let faces = 0, n = 0;
      const push = (r: number, bits: number) => { bits &= open[r]; if (bits !== 0) { rowStack[n] = r; bitStack[n++] = bits; } };
      push(start, open[start] & -open[start]);
      while (n > 0) {
        const r = rowStack[--n];
        const row = open[r], seed = bitStack[n] & row;
        if (seed === 0) continue;
        // The runs of the row the seed lies in.
        const run = (fillUp(seed, row) | fillDown(seed, row)) & 0xffff;
        open[r] = row & ~run;
        const y = r >> 4, z = r & 15;
        faces |= (run & 1) | ((run >> 15) & 1) << FACE.east | (y === 0 ? 1 << FACE.down : 0) | (y === 15 ? 1 << FACE.up : 0)
          | (z === 0 ? 1 << FACE.north : 0) | (z === 15 ? 1 << FACE.south : 0);
        if (y > 0) push(r - CHUNK_SIZE, run);
        if (y < 15) push(r + CHUNK_SIZE, run);
        if (z > 0) push(r - 1, run);
        if (z < 15) push(r + 1, run);
      }
      mask |= PAIRS_OF[faces];
    }
  }
  return mask;
}
