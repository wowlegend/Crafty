// mesher.ts — the greedy voxel mesher, in a module of its own apart from terrain.worker.js.
//
// WHY IT IS HERE. The worker has zero exports and assigns `self.onmessage` at module scope
// (`terrain.worker.js:38`), so under vitest's `environment: 'node'` importing it throws before any test
// can run — `self` is undefined. The mesher was therefore UNREACHABLE from a test, and every claim about
// its geometry (quad counts, winding, UV mapping, AO) rested on reading it. Four queued items depend on
// measuring exactly those things.
//
// The mesher merges coplanar faces on a KEY that carries everything a face's appearance depends on —
// `blockType | dir << 8 | cornerAO << 10 | biome << 18` (built inline in the mask pass) — and emits 4
// unindexed verts + 2 tris per merged quad, returning transferable typed arrays. Winding is
// CCW-from-outside on all six faces because `Terrain.jsx` renders `FrontSide` — a CW face is invisible,
// which is how the terrain once went see-through.
import { PANE_DARK, UNLIT } from './smoothSurface.ts';
import { cornerAO } from './vertexAO.ts';
import { CHUNK_SIZE, CHUNK_HEIGHT, CHUNK_AREA, voxelIndex } from './chunkLayout.ts';

/** A piece of a chunk as triangles, in chunk-local coordinates; exact-length arrays, safe to transfer. */
export interface LandMesh {
  positions: Float32Array;
  normals: Float32Array;
  /** r: the block; g: the biome; b: the marks of smoothSurface.ts, 0 on a block's face. */
  colors: Float32Array;
  uvs: Float32Array;
  /** Each vertex's open sky, 0 to 3. */
  ao: Float32Array;
  indices: Uint32Array;
  /** The indices before it draw what is on air joined to the sky, the rest the caves' (caveCull.ts). */
  surfaceIndexCount?: number;
  /** And the indices from here on are solid and not drawn: blocks a model stands over (the Rift's island). */
  drawnIndexCount?: number;
}

// 32-bit: the key needs 26 bits (8 type + 2 dir + 8 AO + 8 biome). It was 16-bit while the key was only
// type + dir, which is exactly why AO and biome could not be in it.
const mask = new Uint32Array(CHUNK_SIZE * CHUNK_HEIGHT);

// A 1x1 face cell's four corners in (u, v) order (lo,lo) (hi,lo) (hi,hi) (lo,hi), as outward steps.
const CORNER_SU = [-1, 1, 1, -1];
const CORNER_SV = [-1, -1, 1, 1];

// The four corner levels (2 bits each, corner k at 2k) of a face cell, by which of the 3x3 cells of the air layer round
// it are solid: bit (dv + 1) * 3 + (du + 1) for the cell at (du, dv) from it. The ONE place a level is worked out, so
// the merge key and the emitted corners cannot disagree.
const AO_OF = Uint8Array.from({ length: 512 }, (_, around) => {
  const solid = (du: number, dv: number) => (around >> ((dv + 1) * 3 + du + 1)) & 1;
  let levels = 0;
  for (let k = 0; k < 4; k++) {
    const su = CORNER_SU[k], sv = CORNER_SV[k];
    levels |= cornerAO(solid(su, 0), solid(0, sv), solid(su, sv)) << (k * 2);
  }
  return levels;
});

// OCCUPANCY, one bit a solid cell (not air, not water), so a slice's faces are one bit operation a row and a chunk of
// smooth ground, which leaves this mesher a few cells or none, costs a scan of its blocks and no more. Three views of
// the same cells, each with its sweep's u axis along the bits: rows of 16 along x and along z, and columns of 256 along y.
const ALONG_X = new Uint16Array(CHUNK_HEIGHT * CHUNK_SIZE); // [y * 16 + z], bit x
const ALONG_Z = new Uint16Array(CHUNK_HEIGHT * CHUNK_SIZE); // [y * 16 + x], bit z
const COLUMN_WORDS = CHUNK_HEIGHT / 32;
const ALONG_Y = new Uint32Array(CHUNK_AREA * COLUMN_WORDS); // [(z * 16 + x) * 8 + (y >> 5)], bit y & 31
const WATER = 9;
const WATER4 = 0x09090909;

/** Fills the three views from `blocks`; the layers holding a solid cell are [solidFrom, solidTo). */
let solidFrom = 0, solidTo = 0;
function readOccupancy(blocks: Uint8Array) {
  // Only the layers the last chunk marked can hold a bit.
  ALONG_X.fill(0, solidFrom * CHUNK_SIZE, solidTo * CHUNK_SIZE);
  ALONG_Z.fill(0, solidFrom * CHUNK_SIZE, solidTo * CHUNK_SIZE);
  if (solidTo > solidFrom) ALONG_Y.fill(0);
  solidFrom = CHUNK_HEIGHT; solidTo = 0;
  // Four cells of a row at a time: most of a chunk is air, or water in the sea.
  const words = blocks.byteOffset % 4 === 0 ? new Uint32Array(blocks.buffer, blocks.byteOffset, blocks.length >> 2) : new Uint32Array(blocks.slice().buffer);
  for (let w = 0; w < words.length; w++) {
    const four = words[w];
    if (four === 0 || four === WATER4) continue;
    const at = w << 2, y = (at / CHUNK_AREA) | 0, z = (at >> 4) & 15;
    for (let i = at; i < at + 4; i++) {
      const b = blocks[i];
      if (b === 0 || b === WATER) continue;
      const x = i & 15;
      ALONG_X[y * CHUNK_SIZE + z] |= 1 << x;
      ALONG_Z[y * CHUNK_SIZE + x] |= 1 << z;
      ALONG_Y[(z * CHUNK_SIZE + x) * COLUMN_WORDS + (y >> 5)] |= 1 << (y & 31);
      if (y < solidFrom) solidFrom = y;
      solidTo = y + 1;
    }
  }
}

// The vertices are written into scratch buffers that live as long as the worker and double when a chunk needs more,
// so meshing a chunk allocates nothing per quad. The result is copied out at the exact length, because the worker
// transfers each array's buffer and a view of the scratch would take the scratch with it
// (scripts/bench/mesher-bench.mjs times it, and prints a digest of the output).
/** @internal The scratch capacity a worker starts with, and returns to after an outsized chunk (tests read it). */
export const START_QUADS = 4096;
// A dense chunk (caves, a player's lattice) can need tens of thousands of quads; past this many the buffers go back to
// START_QUADS after that chunk, so one such chunk does not keep tens of MB for the worker's life (216 B a quad).
const KEEP_QUADS = 16384;
let quadCap = START_QUADS;
let posBuf = new Float32Array(quadCap * 12);
let nrmBuf = new Float32Array(quadCap * 12);
let colBuf = new Float32Array(quadCap * 12);
let uvBuf = new Float32Array(quadCap * 8);
let aoBuf = new Float32Array(quadCap * 4);
let idxBuf = new Uint32Array(quadCap * 6);

function resize(cap: number, keep: boolean) {
  const next = <T extends Float32Array | Uint32Array>(buf: T, per: number) => { const out = new (buf.constructor as new (length: number) => T)(cap * per); if (keep) out.set(buf); return out; };
  posBuf = next(posBuf, 12);
  nrmBuf = next(nrmBuf, 12);
  colBuf = next(colBuf, 12);
  uvBuf = next(uvBuf, 8);
  aoBuf = next(aoBuf, 4);
  idxBuf = next(idxBuf, 6);
  quadCap = cap;
}

function ensureQuads(quads: number) {
  if (quads <= quadCap) return;
  let cap = quadCap;
  while (cap < quads) cap *= 2;
  resize(cap, true);
}

// A merged quad's four corners, c0..c3, for each face direction ([d][dirFlag - 1]), as which end of the quad's u and v
// extents each corner sits at: 0 is the low end (cu or cv), 1 the high end (cu + w or cv + h). The orders are the
// CCW-from-outside windings (mesher-geometry-gates); +Y and -Y differ, as they must.
const CORNER_ENDS = [
  [[0, 0, 1, 0, 1, 1, 0, 1], [0, 1, 1, 1, 1, 0, 0, 0]], // +X, -X (u = Y, v = Z)
  [[1, 0, 1, 1, 0, 1, 0, 0], [1, 0, 0, 0, 0, 1, 1, 1]], // +Y, -Y (u = Z, v = X)
  [[0, 0, 1, 0, 1, 1, 0, 1], [1, 0, 0, 0, 0, 1, 1, 1]], // +Z, -Z (u = X, v = Y)
];
const NORMALS = [[1, 0, 0, -1, 0, 0], [0, 1, 0, 0, -1, 0], [0, 0, 1, 0, 0, -1]];
// The key's slot (faceKey's k, in CORNER_SU / CORNER_SV order) of the corner at u end hiU and v end hiV, by hiU * 2 + hiV.
const KEY_CORNER = [0, 3, 1, 2];

/** Bits u - 1, u and u + 1 of a 16-bit row, as bits 0, 1 and 2. */
const around16 = (row: number, u: number) => ((row << 1) >> u) & 7;
/** The same of column `c` of ALONG_Y. */
function around256(c: number, u: number) {
  const base = c * COLUMN_WORDS, w = u >> 5, b = u & 31;
  let bits = b === 0 ? (ALONG_Y[base + w] << 1) & 7 : (ALONG_Y[base + w] >>> (b - 1)) & 7;
  if (b === 0 && w > 0) bits |= ALONG_Y[base + w - 1] >>> 31;
  if (b === 31 && w + 1 < COLUMN_WORDS) bits |= (ALONG_Y[base + w + 1] & 1) << 2;
  return bits;
}

/** Which of the 3x3 cells of layer `ad` of sweep axis `d` round in-plane (cu, cv) are solid: AO_OF's index. A cell
 *  outside the chunk is air. */
function solidAround(d: number, ad: number, cu: number, cv: number) {
  if (d === 0) {
    if (ad < 0 || ad >= CHUNK_SIZE) return 0;
    const c = cv * CHUNK_SIZE + ad;
    return (cv > 0 ? around256(c - CHUNK_SIZE, cu) : 0) | (around256(c, cu) << 3) | (cv < CHUNK_SIZE - 1 ? around256(c + CHUNK_SIZE, cu) << 6 : 0);
  }
  if (d === 1) {
    if (ad < 0 || ad >= CHUNK_HEIGHT) return 0;
    const r = ad * CHUNK_SIZE + cv;
    return (cv > 0 ? around16(ALONG_Z[r - 1], cu) : 0) | (around16(ALONG_Z[r], cu) << 3) | (cv < CHUNK_SIZE - 1 ? around16(ALONG_Z[r + 1], cu) << 6 : 0);
  }
  if (ad < 0 || ad >= CHUNK_SIZE) return 0;
  const r = cv * CHUNK_SIZE + ad;
  return (cv > 0 ? around16(ALONG_X[r - CHUNK_SIZE], cu) : 0) | (around16(ALONG_X[r], cu) << 3) | (cv < CHUNK_HEIGHT - 1 ? around16(ALONG_X[r + CHUNK_SIZE], cu) << 6 : 0);
}

// The rows (or, sweeping x, column words) of the slice in hand that hold a face, each with its bits: what the greedy pass
// walks, in the order the cells are emitted in (v, then u).
const ROW_CV = new Int16Array(CHUNK_HEIGHT), ROW_U0 = new Int16Array(CHUNK_HEIGHT), ROW_BITS = new Int32Array(CHUNK_HEIGHT);

/** The cubes of a chunk's blocks; `biomeIds` one a column. */
export function generateMesh(cx: number, cz: number, blocks: Uint8Array, biomeIds?: Uint8Array | null): LandMesh {
  let quads = 0;
  readOccupancy(blocks);

  // The greedy-merge KEY of one 1x1 face cell: blockType | dir << 8, plus the four corner AO
  // levels and the biome of the face's OWN column. Everything that changes how a face looks has to be in
  // the key, or the merge smears it:
  //  - AO: with only type+dir in the key, a floor strip merged 16 cells deep beside a wall got one wall-side
  //    and one open-side AO value, interpolated across all 16 — a crease became a 16-block gradient.
  //    Merging only cells with IDENTICAL corner AO is exact, not an approximation: two neighbouring cells
  //    share a vertex, and a vertex has one AO value, so identical cells force the merged edges uniform.
  //  - biome: one merged quad spanning a biome border took ONE tint, so borders snapped to quad rectangles
  //    and disagreed with the per-column grass blades on top (QUEUE R1.1). The old read took the column off
  //    corner c0, which for four of six directions lies OUTSIDE the quad.
  // The face's column is the SOLID block's, which is inside the chunk by construction (a cell outside the chunk is air,
  // and a face needs a solid side). `at` is that block's slot, `dirFlag` 1 for a face toward +d and 2 toward -d.
  function faceKey(d: number, q: number, cu: number, cv: number, at: number, dirFlag: number) {
    const biome = biomeIds ? biomeIds[at % CHUNK_AREA] : 0;
    return blocks[at] | (dirFlag << 8) | (AO_OF[solidAround(d, dirFlag === 1 ? q + 1 : q, cu, cv)] << 10) | (biome << 18);
  }

  // Sweep along the 3 primary axes: d = 0 (X), 1 (Y), 2 (Z)
  for (let d = 0; d < 3; d++) {
    // Perpendicular plane axes cyclic permutation: u = (d+1)%3, v = (d+2)%3
    const u = (d + 1) % 3;
    const v = (d + 2) % 3;

    const sizeU = u === 1 ? CHUNK_HEIGHT : CHUNK_SIZE;
    const sizeV = v === 1 ? CHUNK_HEIGHT : CHUNK_SIZE;
    // The block-array strides of one step along d, u and v, from chunkLayout.ts's one definition.
    const strideOf = (axis: number) => voxelIndex(axis === 0 ? 1 : 0, axis === 1 ? 1 : 0, axis === 2 ? 1 : 0);
    const sd = strideOf(d), su = strideOf(u), sv = strideOf(v);
    // The slices and rows that can hold a face: those beside or over a solid layer.
    const qFrom = d === 1 ? solidFrom - 1 : -1, qTo = d === 1 ? solidTo : CHUNK_SIZE;
    const vFrom = d === 2 ? solidFrom : 0, vTo = d === 2 ? solidTo : CHUNK_SIZE;
    const wFrom = solidFrom >> 5, wTo = (solidTo + 31) >> 5;

    // Slice boundary q between voxel coordinate q and q+1 along axis d
    for (let q = qFrom; q < qTo; q++) {
      // 1. The slice's faces: a solid cell at q against air or water at q + 1 faces +d, one at q + 1 against air or water
      // at q faces -d (render/WaterSurface.tsx owns the water's own surface, so water emits none; a seabed cell under water does). The
      // mask holds a key exactly where a face is, and the greedy pass zeroes every cell it takes, so it is all zeros here.
      let rows = 0;
      const put = (cv: number, u0: number, a: number, b: number) => {
        let faces = a ^ b;
        if (faces === 0) return;
        ROW_CV[rows] = cv; ROW_U0[rows] = u0; ROW_BITS[rows++] = faces;
        while (faces !== 0) {
          const low = faces & -faces;
          faces ^= low;
          const cu = u0 + 31 - Math.clz32(low);
          const at = cu * su + cv * sv + q * sd;
          mask[cu + cv * sizeU] = (a & low) !== 0 ? faceKey(d, q, cu, cv, at, 1) : faceKey(d, q, cu, cv, at + sd, 2);
        }
      };
      for (let cv = vFrom; cv < vTo; cv++) {
        if (d === 0) {
          const a = (cv * CHUNK_SIZE + q) * COLUMN_WORDS;
          for (let w = wFrom; w < wTo; w++) put(cv, w << 5, q >= 0 ? ALONG_Y[a + w] : 0, q < CHUNK_SIZE - 1 ? ALONG_Y[a + COLUMN_WORDS + w] : 0);
        } else if (d === 1) {
          put(cv, 0, q >= 0 ? ALONG_Z[q * CHUNK_SIZE + cv] : 0, q < CHUNK_HEIGHT - 1 ? ALONG_Z[(q + 1) * CHUNK_SIZE + cv] : 0);
        } else {
          put(cv, 0, q >= 0 ? ALONG_X[cv * CHUNK_SIZE + q] : 0, q < CHUNK_SIZE - 1 ? ALONG_X[cv * CHUNK_SIZE + q + 1] : 0);
        }
      }

      // 2. Greedy search inside the populated mask to combine adjacent matching faces
      for (let r = 0; r < rows; r++) {
        const cv = ROW_CV[r];
        let left = ROW_BITS[r];
        while (left !== 0) {
          const low = left & -left;
          left ^= low;
          const cu = ROW_U0[r] + 31 - Math.clz32(low);
          const val = mask[cu + cv * sizeU];
          if (val === 0) continue;

          const blockType = val & 0xFF;
          const dirFlag = (val >> 8) & 3;
          const biomeId = (val >> 18) & 0xFF;

          // Find maximum horizontal width w along axis u
          let w = 1;
          while (cu + w < sizeU && mask[(cu + w) + cv * sizeU] === val) {
            w++;
          }

          // Find maximum vertical height h along axis v
          let h = 1;
          let hPossible = true;
          while (cv + h < sizeV) {
            for (let k = 0; k < w; k++) {
              if (mask[(cu + k) + (cv + h) * sizeU] !== val) {
                hPossible = false;
                break;
              }
            }
            if (!hPossible) break;
            h++;
          }

          // Clear masked cells covered by the greedy quad
          for (let dy = 0; dy < h; dy++) {
            for (let dx = 0; dx < w; dx++) {
              mask[(cu + dx) + (cv + dy) * sizeU] = 0;
            }
          }

          ensureQuads(quads + 1);
          const vb = quads * 4;

          // The quad's four corners, CCW from outside (CORNER_ENDS). Every face of the slice lies in the plane
          // d = q + 1: a +d face is the far side of the voxel at q, a -d face the near side of the voxel at q + 1.
          //
          // S1 vertex AO (0fps per-corner, baked at mesh time): each corner's level 0..3, from the 3 outward-side
          // occluders (2 edge-adjacent + the diagonal) in the AIR layer in front of the face, goes into the `aAO`
          // attribute (read in Terrain.jsx). The levels are read out of the merge key, not sampled again: every cell
          // the quad covers has the same four corner levels (faceKey), and the quad's corner at a given (u, v) end is
          // that same corner of the cell there, so the key already holds it.
          // The mesher emits no water face, so no corner here is water's (asserted in mesher-geometry-gates.test.js,
          // which is what keeps the shader's guards deleted).
          const ends = CORNER_ENDS[d][dirFlag - 1];
          const plane = q + 1;
          for (let k = 0; k < 4; k++) {
            const hiU = ends[2 * k], hiV = ends[2 * k + 1];
            const U = hiU ? cu + w : cu;
            const V = hiV ? cv + h : cv;
            const p = (vb + k) * 3;
            if (d === 0) { posBuf[p] = plane; posBuf[p + 1] = U; posBuf[p + 2] = V; }
            else if (d === 1) { posBuf[p] = V; posBuf[p + 1] = plane; posBuf[p + 2] = U; }
            else { posBuf[p] = U; posBuf[p + 1] = V; posBuf[p + 2] = plane; }
            aoBuf[vb + k] = (val >> (10 + 2 * KEY_CORNER[hiU * 2 + hiV])) & 3;
          }
          // 0fps anisotropy fix: split the quad along the diagonal whose endpoints are BRIGHTER in sum. The
          // default split c0-c2 drags a single dark corner along the diagonal into a band across half the
          // face; splitting c1-c3 instead keeps the darkening in the corner's own triangle.
          const flipDiagonal = aoBuf[vb] + aoBuf[vb + 2] < aoBuf[vb + 1] + aoBuf[vb + 3];

          const n = (dirFlag === 1 ? 0 : 3);
          const normal = NORMALS[d];
          for (let k = 0; k < 4; k++) {
            const p = (vb + k) * 3;
            nrmBuf[p] = normal[n]; nrmBuf[p + 1] = normal[n + 1]; nrmBuf[p + 2] = normal[n + 2];
            // color.r = blockType (vertexColor read by the terrain shader).
            // color.g = BIOME ID (Q14): per-vertex biome in the 3-wide attribute's free channel, so it costs ZERO
            //   extra bytes and no second attribute. `biomeIds` is per COLUMN, hence indexed by x/z only. Absent (an
            //   older caller, or a chunk meshed before the ids existed) -> 0, which the tint table maps to a real
            //   biome rather than to garbage.
            // color.b = 0: a block face, UNLIT on a dark lantern's. Smooth ground writes 1 there (world/smoothSurface.ts). The face's texture layer is NOT
            //   baked here: the terrain's vertex stage derives it from the normal (world/materialGrammar.js).
            // The biome comes out of the merge KEY (`faceKey`), so every cell this quad covers has it — the
            // quad cannot straddle a border (QUEUE R1.1).
            colBuf[p] = blockType & ~PANE_DARK; colBuf[p + 1] = biomeId; colBuf[p + 2] = blockType & PANE_DARK ? UNLIT : 0;
          }

          // Tiled UVs. The rect must match the quad's WORLD edges in the SAME orientation or the texture
          // stretches by w/h across every merged face.
          //
          // Only +Y builds its corners so that c0->c1 spans `h` (it walks x by h); the other FIVE
          // directions walk their first edge by `w`. A single shared rect therefore fed `u` the h-edge and
          // `v` the w-edge on five of six faces — invisible whenever a merge is square, and stretching up
          // to 30:1 on the 16x1 strips that side faces actually merge into.
          //
          // On every side face `v` must also rise with world Y, so a tile's row 0 is each block's bottom and
          // a side tile's top rows (a turf lip) sit at each block's top. X faces walk c0->c1 up world Y,
          // so that edge takes `v`.
          const t = vb * 2;
          if (d === 1 && dirFlag === 1) {
            // +Y: c0->c1 spans h, c0->c3 spans w
            uvBuf[t] = 0; uvBuf[t + 1] = 0; uvBuf[t + 2] = 0; uvBuf[t + 3] = h; uvBuf[t + 4] = w; uvBuf[t + 5] = h; uvBuf[t + 6] = w; uvBuf[t + 7] = 0;
          } else if (d === 0) {
            // ±X: c0->c1 climbs Y by w (v), c0->c3 runs Z by h (u)
            uvBuf[t] = 0; uvBuf[t + 1] = 0; uvBuf[t + 2] = 0; uvBuf[t + 3] = w; uvBuf[t + 4] = h; uvBuf[t + 5] = w; uvBuf[t + 6] = h; uvBuf[t + 7] = 0;
          } else {
            // the rest: c0->c1 spans w, c0->c3 spans h
            uvBuf[t] = 0; uvBuf[t + 1] = 0; uvBuf[t + 2] = w; uvBuf[t + 3] = 0; uvBuf[t + 4] = w; uvBuf[t + 5] = h; uvBuf[t + 6] = 0; uvBuf[t + 7] = h;
          }

          // Both splits keep the corners' cyclic order, so both stay CCW-from-outside.
          const i = quads * 6;
          if (flipDiagonal) {
            idxBuf[i] = vb; idxBuf[i + 1] = vb + 1; idxBuf[i + 2] = vb + 3;
            idxBuf[i + 3] = vb + 1; idxBuf[i + 4] = vb + 2; idxBuf[i + 5] = vb + 3;
          } else {
            idxBuf[i] = vb; idxBuf[i + 1] = vb + 1; idxBuf[i + 2] = vb + 2;
            idxBuf[i + 3] = vb; idxBuf[i + 4] = vb + 2; idxBuf[i + 5] = vb + 3;
          }
          quads++;
        }
      }
    }
  }

  const out = {
    positions: posBuf.slice(0, quads * 12),
    normals: nrmBuf.slice(0, quads * 12),
    colors: colBuf.slice(0, quads * 12),
    uvs: uvBuf.slice(0, quads * 8),
    indices: idxBuf.slice(0, quads * 6),
    ao: aoBuf.slice(0, quads * 4)
  };
  if (quadCap > KEEP_QUADS) resize(START_QUADS, false);
  return out;
}
