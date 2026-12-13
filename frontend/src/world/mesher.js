// mesher.js — the greedy voxel mesher, in a module of its own apart from terrain.worker.js.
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
// which is how the terrain once went see-through (see .claude/rules/voxel-mesher.md).
import { cornerAO } from './vertexAO.js';
import { CHUNK_SIZE, CHUNK_HEIGHT, voxelIndex, columnIndex } from './chunkLayout.js';

// 32-bit: the key needs 26 bits (8 type + 2 dir + 8 AO + 8 biome). It was 16-bit while the key was only
// type + dir, which is exactly why AO and biome could not be in it.
const mask = new Uint32Array(4096);

// A 1x1 face cell's four corners in (u, v) order (lo,lo) (hi,lo) (hi,hi) (lo,hi), as outward steps.
const CORNER_SU = [-1, 1, 1, -1];
const CORNER_SV = [-1, -1, 1, 1];

// The vertices are written into scratch buffers that live as long as the worker and double when a chunk needs more,
// so meshing a chunk allocates nothing per quad. The result is copied out at the exact length, because the worker
// transfers each array's buffer and a view of the scratch would take the scratch with it
// (tests/gates/mesher-output-pin-gates.test.js holds the output to the byte; scripts/bench/mesher-bench.mjs times it).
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

function resize(cap, keep) {
  const next = (buf, per) => { const out = new buf.constructor(cap * per); if (keep) out.set(buf); return out; };
  posBuf = next(posBuf, 12);
  nrmBuf = next(nrmBuf, 12);
  colBuf = next(colBuf, 12);
  uvBuf = next(uvBuf, 8);
  aoBuf = next(aoBuf, 4);
  idxBuf = next(idxBuf, 6);
  quadCap = cap;
}

function ensureQuads(quads) {
  if (quads <= quadCap) return;
  let cap = quadCap;
  while (cap < quads) cap *= 2;
  resize(cap, true);
}

/** @internal How many quads the scratch buffers hold now (tests read it). */
export const scratchQuads = () => quadCap;

// A merged quad's four corners, c0..c3, for each face direction ([d][dirFlag - 1]), as which end of the quad's u and v
// extents each corner sits at: 0 is the low end (cu or cv), 1 the high end (cu + w or cv + h). The orders are the
// CCW-from-outside windings of .claude/rules/voxel-mesher.md §1; +Y and -Y differ, as they must.
const CORNER_ENDS = [
  [[0, 0, 1, 0, 1, 1, 0, 1], [0, 1, 1, 1, 1, 0, 0, 0]], // +X, -X (u = Y, v = Z)
  [[1, 0, 1, 1, 0, 1, 0, 0], [1, 0, 0, 0, 0, 1, 1, 1]], // +Y, -Y (u = Z, v = X)
  [[0, 0, 1, 0, 1, 1, 0, 1], [1, 0, 0, 0, 0, 1, 1, 1]], // +Z, -Z (u = X, v = Y)
];
const NORMALS = [[1, 0, 0, -1, 0, 0], [0, 1, 0, 0, -1, 0], [0, 0, 1, 0, 0, -1]];
// The key's slot (faceKey's k, in CORNER_SU / CORNER_SV order) of the corner at u end hiU and v end hiV, by hiU * 2 + hiV.
const KEY_CORNER = [0, 3, 1, 2];

export function generateMesh(cx, cz, blocks, biomeIds) {
  let quads = 0;

  // Helper to read blocks safely with boundary culling
  function getBlock(bx, by, bz) {
    if (bx < 0 || bx >= CHUNK_SIZE || by < 0 || by >= CHUNK_HEIGHT || bz < 0 || bz >= CHUNK_SIZE) return 0;
    return blocks[voxelIndex(bx, by, bz)];
  }

  // Is the voxel at in-plane (uc, vc) of the AIR layer `ad` on sweep axis `d` an AO occluder (opaque,
  // non-water)? The ONE implementation both the merge key and the emitted corners read, so the key can
  // never disagree with what is drawn.
  function occluderAt(d, ad, uc, vc) {
    let b;
    if (d === 0) b = getBlock(ad, uc, vc);
    else if (d === 1) b = getBlock(vc, ad, uc);
    else b = getBlock(uc, vc, ad);
    return b > 0 && b !== 9 ? 1 : 0;
  }

  // The greedy-merge KEY of one 1x1 face cell: `face` (blockType | dir << 8) plus the four corner AO
  // levels and the biome of the face's OWN column. Everything that changes how a face looks has to be in
  // the key, or the merge smears it:
  //  - AO: with only type+dir in the key, a floor strip merged 16 cells deep beside a wall got one wall-side
  //    and one open-side AO value, interpolated across all 16 — a crease became a 16-block gradient.
  //    Merging only cells with IDENTICAL corner AO is exact, not an approximation: two neighbouring cells
  //    share a vertex, and a vertex has one AO value, so identical cells force the merged edges uniform.
  //  - biome: one merged quad spanning a biome border took ONE tint, so borders snapped to quad rectangles
  //    and disagreed with the per-column grass blades on top (QUEUE R1.1). The old read took the column off
  //    corner c0, which for four of six directions lies OUTSIDE the quad.
  // The face's column is the SOLID block's, which is inside the chunk by construction (the mask pass reads a layer
  // outside the chunk as air, and a face needs a solid side).
  function faceKey(d, q, cu, cv, face) {
    const dirFlag = face >> 8;
    const ad = dirFlag === 1 ? q + 1 : q;
    let aoKey = 0;
    for (let k = 0; k < 4; k++) {
      const su = CORNER_SU[k], sv = CORNER_SV[k];
      aoKey |= cornerAO(occluderAt(d, ad, cu + su, cv), occluderAt(d, ad, cu, cv + sv), occluderAt(d, ad, cu + su, cv + sv)) << (k * 2);
    }
    let bx, bz;
    if (d === 1) { bx = cv; bz = cu; }
    else if (d === 0) { bx = dirFlag === 1 ? q : q + 1; bz = cv; }
    else { bx = cu; bz = dirFlag === 1 ? q : q + 1; }
    const biome = biomeIds ? (biomeIds[columnIndex(bx, bz)] & 0xFF) : 0;
    return face | (aoKey << 10) | (biome << 18);
  }

  // Sweep along the 3 primary axes: d = 0 (X), 1 (Y), 2 (Z)
  for (let d = 0; d < 3; d++) {
    // Perpendicular plane axes cyclic permutation: u = (d+1)%3, v = (d+2)%3
    const u = (d + 1) % 3;
    const v = (d + 2) % 3;

    const sizeD = d === 1 ? CHUNK_HEIGHT : CHUNK_SIZE;
    const sizeU = u === 1 ? CHUNK_HEIGHT : CHUNK_SIZE;
    const sizeV = v === 1 ? CHUNK_HEIGHT : CHUNK_SIZE;
    // The block-array strides of one step along d, u and v, from chunkLayout.js's one definition. The mask pass
    // indexes the array directly: u and v stay inside the chunk, and only the two layers q and q + 1 can leave it.
    const strideOf = (axis) => voxelIndex(axis === 0 ? 1 : 0, axis === 1 ? 1 : 0, axis === 2 ? 1 : 0);
    const sd = strideOf(d), su = strideOf(u), sv = strideOf(v);

    // Slice boundary q between voxel coordinate q and q+1 along axis d
    for (let q = -1; q < sizeD; q++) {
      // 1. Reset our reusable mask — only the part this axis actually uses.
      // The buffer is sized for the worst axis (4096 = 256*16) but every access is
      // mask[cu + cv*sizeU] with cu < sizeU and cv < sizeV, so the live region is exactly
      // sizeU*sizeV. On the Y sweep that is 16*16 = 256 of 4096, repeated over 257 slices:
      // clearing the whole buffer there costs ~987k redundant writes per chunk, per mesh.
      // X and Z already use the full 4096, where this is a no-op.
      mask.fill(0, 0, sizeU * sizeV);

      const hasA = q >= 0;
      const hasB = q + 1 < sizeD;
      // Populate mask for this slice boundary
      for (let cv = 0; cv < sizeV; cv++) {
        for (let cu = 0; cu < sizeU; cu++) {
          // Resolve A (voxels at q) and B (voxels at q+1) along direction d
          const at = cu * su + cv * sv + q * sd;
          const blockA = hasA ? blocks[at] : 0;
          const blockB = hasB ? blocks[at + sd] : 0;

          // Evaluate face culling rules
          const aIsSolid = blockA > 0 && blockA !== 9;
          const aIsWater = blockA === 9;
          const bIsSolid = blockB > 0 && blockB !== 9;
          const bIsWater = blockB === 9;

          let face = 0;
          if (blockA > 0 && blockA !== 9 && blockB === 0) {
            // Positive face of SOLID block A (facing +d) against air
            face = blockA | (1 << 8);
          } else if (blockA === 0 && blockB > 0 && blockB !== 9) {
            // Negative face of SOLID block B (facing -d) against air
            face = blockB | (2 << 8);
          } else if (aIsSolid && bIsWater) {
            // Solid block next to water -> still draw the solid face (the seabed/shore wall)
            face = blockA | (1 << 8);
          } else if (bIsSolid && aIsWater) {
            face = blockB | (2 << 8);
          }
          if (face !== 0) mask[cu + cv * sizeU] = faceKey(d, q, cu, cv, face);
          // Water emits NO faces (Ocean.jsx owns the water surface): water-vs-air top/bottom,
          // water-vs-water, and water-vs-solid (the solid side is drawn above) are all skipped.
        }
      }

      // 2. Greedy search inside the populated mask to combine adjacent matching faces
      for (let cv = 0; cv < sizeV; cv++) {
        for (let cu = 0; cu < sizeU; cu++) {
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
          // that same corner of the cell there, so the key already holds it. Capture-deterministic (static voxels).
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
            // color.b = 0: a block face. Smooth ground writes 1 there (world/smoothSurface.js). The face's texture layer is NOT
            //   baked here: the terrain's vertex stage derives it from the normal (world/materialGrammar.js).
            // The biome comes out of the merge KEY (`faceKey`), so every cell this quad covers has it — the
            // quad cannot straddle a border (QUEUE R1.1).
            colBuf[p] = blockType; colBuf[p + 1] = biomeId; colBuf[p + 2] = 0;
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
