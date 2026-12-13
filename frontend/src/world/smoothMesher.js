// smoothMesher.js — the smooth ground's mesh (World W2; Kevin chose "Smooth land": smooth ground he can still dig and
// shape, with blocks only for what players build). The voxels stay the truth; this draws the cells that hold natural
// ground as one continuous surface instead of cubes. Pure: the worker builds the field and posts the arrays.
//
// THE FIELD. Every sample (a cell's centre) has a value s, solid when s > 0, clamped to [-1, 1]. Where a column is as
// generation left it, s is H - (y + 0.5), H being the column's continuous ground height: its sign is the cell's own
// (generation fills exactly the cells whose centre is below H), and it is the signed height above the ground, so on a
// gentle slope every crossing, up or across, lands on the ground itself. A cell that differs from that (dug, a cave,
// raised by an edit) is plainly +1 or -1, which leaves a rounded hollow or hump. Cubes (trunks, placed blocks) are air
// to this field; the cube mesher sinks their foot into the ground instead, so a cube never stands on a gap.
//
// THE MESH. Naive surface nets: one vertex per cell of 2x2x2 samples whose corners disagree, at the mean of its edge
// crossings; one quad per sample edge with a sign change, joining the four cells around it, wound CCW seen from the air
// side (the terrain material renders FrontSide). A chunk owns the edges whose lower sample lies inside it, so two
// chunks never draw one quad and never leave one out; the one-cell apron on every side lets the cells on the border be
// computed the same by both chunks, which is what keeps the seam closed.
import { CHUNK_SIZE, CHUNK_HEIGHT } from './chunkLayout.js';

/** Cells of apron read on each side of the chunk. */
export const APRON = 1;
/** Samples along x and z, apron included. */
export const SPAN = CHUNK_SIZE + 2 * APRON;
/** What a cell is to the smooth field. */
export const AIR = 0, SMOOTH = 1, CUBE = 2;

const LIMIT = 1;
// Keeps H strictly inside its top cell and the one above, so the field's sign always agrees with the voxels: the top
// cell is solid to the field as it is to mining and placing, even where H falls on its centre.
const EPS = 1e-3;

/** A column's ground height as the field draws it: H kept inside its top cell and the one above (see EPS). */
export const groundHeight = (surface, top) => Math.min(top + 1.5 - EPS, Math.max(top + 0.5 + EPS, surface));

/** The index of sample (x, y, z), x and z from -APRON to CHUNK_SIZE - 1 + APRON. */
export const fieldIndex = (x, y, z) => (y * SPAN + (z + APRON)) * SPAN + (x + APRON);

/**
 * The field over the chunk and its apron.
 *
 * @param {object} a
 * @param {Uint8Array} a.kind   AIR, SMOOTH or CUBE per sample (fieldIndex layout). Water and cubes are air to the ground.
 * @param {Float32Array} a.surface  per apron column (index (z + APRON) * SPAN + (x + APRON)): the continuous ground
 *   height H the surface should pass through, in world y (the column's baseHeight + 0.5)
 * @param {Int16Array} a.topY   per apron column: the natural top cell's y (the column's surfaceY)
 * @param {Float32Array} [a.out] reused field storage
 * @returns {Float32Array} s per sample
 */
export function buildField({ kind, surface, topY, out, height = CHUNK_HEIGHT }) {
  const n = SPAN * SPAN * height;
  const s = out && out.length >= n ? out : new Float32Array(n);
  for (let z = -APRON; z < CHUNK_SIZE + APRON; z++) {
    for (let x = -APRON; x < CHUNK_SIZE + APRON; x++) {
      const c = (z + APRON) * SPAN + (x + APRON);
      const top = topY[c];
      const h = groundHeight(surface[c], top);
      for (let y = 0; y < height; y++) {
        const i = fieldIndex(x, y, z);
        const solid = kind[i] === SMOOTH;
        if (solid === (y <= top)) {
          const v = h - (y + 0.5);
          s[i] = v > LIMIT ? LIMIT : v < -LIMIT ? -LIMIT : v;
        } else {
          s[i] = solid ? LIMIT : -LIMIT;
        }
      }
    }
  }
  return s;
}

// The 12 edges of a cell as pairs of corner numbers (corner bit 0 = +x, bit 1 = +y, bit 2 = +z).
const EDGES = [0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7];

/**
 * The smooth ground's mesh for one chunk, in chunk-local coordinates (a cell's centre is at x + 0.5).
 *
 * @param {Float32Array} s   the field (buildField)
 * @param {Uint8Array} type  the block id per sample
 * @param {Uint8Array} [biome] per apron column, the biome id
 * @returns {{positions: Float32Array, normals: Float32Array, colors: Float32Array, uvs: Float32Array,
 *   ao: Float32Array, indices: Uint32Array}} exact-length arrays, safe to transfer. color.r is the block id, color.g
 *   the biome and color.b 1, which marks the vertex as smooth ground to the terrain material.
 */
export function smoothMesh(s, type, biome = null, height = CHUNK_HEIGHT) {
  // Cells span samples (i .. i + 1); cell i runs from -APRON to CHUNK_SIZE - 1 + APRON - 1 on x and z.
  const cells = SPAN - 1;
  const cellIndex = (i, j, k) => (j * cells + (k + APRON)) * cells + (i + APRON);
  const vertexOf = new Int32Array(cells * cells * height).fill(-1);
  const pos = [], col = [];
  const idx = [];

  const v = new Float32Array(8);
  const vertex = (i, j, k) => {
    const ci = cellIndex(i, j, k);
    if (vertexOf[ci] >= 0) return vertexOf[ci];
    for (let c = 0; c < 8; c++) v[c] = s[fieldIndex(i + (c & 1), j + ((c >> 1) & 1), k + ((c >> 2) & 1))];
    let px = 0, py = 0, pz = 0, m = 0;
    for (let e = 0; e < 24; e += 2) {
      const a = EDGES[e], b = EDGES[e + 1];
      if ((v[a] > 0) === (v[b] > 0)) continue;
      const t = v[a] / (v[a] - v[b]);
      px += (a & 1) + t * ((b & 1) - (a & 1));
      py += ((a >> 1) & 1) + t * (((b >> 1) & 1) - ((a >> 1) & 1));
      pz += ((a >> 2) & 1) + t * (((b >> 2) & 1) - ((a >> 2) & 1));
      m++;
    }
    // The topmost solid corner names the vertex's block, so a slope shows its top block and not what lies under it.
    let bt = 0;
    for (let c = 7; c >= 0 && bt === 0; c--) {
      if (v[c] > 0) bt = type[fieldIndex(i + (c & 1), j + ((c >> 1) & 1), k + ((c >> 2) & 1))];
    }
    const at = pos.length / 3;
    // Samples sit at cell centres, so corner 0 of cell (i, j, k) is at (i + 0.5, j + 0.5, k + 0.5).
    pos.push(i + 0.5 + px / m, j + 0.5 + py / m, k + 0.5 + pz / m);
    const bx = Math.min(CHUNK_SIZE - 1 + APRON, Math.max(-APRON, i + 1)), bz = Math.min(CHUNK_SIZE - 1 + APRON, Math.max(-APRON, k + 1));
    col.push(bt, biome ? biome[(bz + APRON) * SPAN + (bx + APRON)] : 0, 1);
    vertexOf[ci] = at;
    return at;
  };

  // For an edge along axis d from sample p, the four cells around it are p less 0 or 1 along each of the other two
  // axes, u and v (d, u, v cyclic, so u x v points along +d and (0,0) (1,0) (1,1) (0,1) is CCW seen from +d).
  const step = (axis, n) => [axis === 0 ? n : 0, axis === 1 ? n : 0, axis === 2 ? n : 0];
  for (let d = 0; d < 3; d++) {
    const u = (d + 1) % 3, w = (d + 2) % 3;
    const eu = step(u, 1), ew = step(w, 1), ed = step(d, 1);
    for (let y = 0; y < height; y++) {
      for (let z = 0; z < CHUNK_SIZE; z++) {
        for (let x = 0; x < CHUNK_SIZE; x++) {
          const x1 = x + ed[0], y1 = y + ed[1], z1 = z + ed[2];
          if (y1 >= height) continue;
          // The four cells need samples one below on u and w: on the floor of the world there are none.
          if ((u === 1 || w === 1) && (y === 0 || y + 1 >= height)) continue;
          const a = s[fieldIndex(x, y, z)], b = s[fieldIndex(x1, y1, z1)];
          const sa = a > 0, sb = b > 0;
          if (sa === sb) continue;
          const c00 = vertex(x - eu[0] - ew[0], y - eu[1] - ew[1], z - eu[2] - ew[2]);
          const c10 = vertex(x - ew[0], y - ew[1], z - ew[2]);
          const c11 = vertex(x, y, z);
          const c01 = vertex(x - eu[0], y - eu[1], z - eu[2]);
          // Solid at p and air past it: the surface faces +d, so CCW from +d; the other way, reversed.
          if (sa) idx.push(c00, c10, c11, c00, c11, c01);
          else idx.push(c00, c11, c10, c00, c01, c11);
        }
      }
    }
  }

  const positions = new Float32Array(pos);
  const indices = new Uint32Array(idx);
  // Smooth normals: each vertex takes the area-weighted sum of its triangles' normals.
  const normals = new Float32Array(positions.length);
  for (let t = 0; t < indices.length; t += 3) {
    const ia = indices[t] * 3, ib = indices[t + 1] * 3, ic = indices[t + 2] * 3;
    const ux = positions[ib] - positions[ia], uy = positions[ib + 1] - positions[ia + 1], uz = positions[ib + 2] - positions[ia + 2];
    const vx = positions[ic] - positions[ia], vy = positions[ic + 1] - positions[ia + 1], vz = positions[ic + 2] - positions[ia + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const i of [ia, ib, ic]) { normals[i] += nx; normals[i + 1] += ny; normals[i + 2] += nz; }
  }
  for (let i = 0; i < normals.length; i += 3) {
    const l = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1;
    normals[i] /= l; normals[i + 1] /= l; normals[i + 2] /= l;
  }
  const count = positions.length / 3;
  return {
    positions,
    normals,
    colors: new Float32Array(col),
    uvs: new Float32Array(count * 2),
    ao: new Float32Array(count).fill(3),
    indices,
  };
}
