// smoothMesher.js — the smooth ground's mesh (World W2; Kevin chose "Smooth land": smooth ground he can still dig and
// shape, with blocks only for what players build). The voxels stay the truth; this draws the cells that hold natural
// ground as one continuous surface instead of cubes. Pure: the worker builds the field and posts the arrays.
//
// THE FIELD. Every sample (a cell's centre) has a value s, solid when s > 0, clamped to [-1, 1]. Where a column is as
// generation left it, s is (H - (y + 0.5)) / sqrt(1 + |grad H|^2), H being the column's continuous ground height: its
// sign is the cell's own (generation fills exactly the cells whose centre is below H), and it is the distance to the
// ground along the ground's normal, so on any slope every crossing, up or across, lands on the ground itself. The plain
// height over the ground (no divisor) crosses right on gentle slopes only: past two metres a metre the clamp cut the
// sideways crossings to the middle of each column step and a steep hillside was drawn as a staircase. A cell that
// differs from that (dug, a cave, raised by an edit) is plainly +1 or -1, which leaves a rounded hollow or hump. Cubes over the
// natural top (trunks, placed blocks) are air to this field; the cube mesher sinks their foot into the ground instead, so a
// cube never stands on a gap. A cube in place of the ground near its column's natural top (GROUND_CUBE_DEPTH: the
// Hearth's stone and the buildings' terraces, a block set in a dug cell) is ground to the field, but barely (CUBE_FIELD):
// the ground beside it keeps its own shape up to the cube's side, where as air the cube pulled the surface down into a
// trough up to three metres deep along the Hearth's edge, a wall to a mob (game/localPath.js STEP_UP); and where the cube
// meets air the surface crosses near the cube's centre, inside it and out of sight behind the face the cube mesher draws.
// Deeper, where a cube meets a cave or a room (a dungeon's walls, the bedrock), that surface would cut across each inner
// corner as a bevel of smooth ground in the air, so a deeper cube stays air to the field. Not drawing the surface at a
// cube's faces would open the mesh there instead, with slits up to a cell wide.
//
// THE MESH. Naive surface nets: one vertex per cell of 2x2x2 samples whose corners disagree, at the mean of its edge
// crossings; one quad per sample edge with a sign change, joining the four cells around it, wound CCW seen from the air
// side (the terrain material renders FrontSide). A chunk owns the edges whose lower sample lies inside it, so two
// chunks never draw one quad and never leave one out; the apron on every side lets the cells on the border, and their
// occlusion, be computed the same by both chunks, which is what keeps the seam closed.
import { CHUNK_SIZE, CHUNK_HEIGHT } from './chunkLayout.js';

/**
 * Cells of apron read on each side of the chunk: one for the surface (a border cell's 2x2x2 samples), and one more for
 * its occlusion, which reads a cell further (AO_REACH), so both chunks that share a border vertex shade it the same.
 */
export const APRON = 2;
/** Samples along x and z, apron included. */
export const SPAN = CHUNK_SIZE + 2 * APRON;
/** What a cell is to the smooth field. */
export const AIR = 0, SMOOTH = 1, CUBE = 2;

const LIMIT = 1;
/**
 * How many cells from a column's natural top down a cube in place of ground is ground to the field. It takes in the
 * Hearth's whole plinth (world/homeAnchor.js PLINTH_DEPTH, five under the cap): a cube under the window is air to the
 * field, and the surface the field draws between the two inside the stone reads to a column walked down from the sky as
 * a gap, the pad as a slab over it (game/mobFloor.js spawnGroundAt).
 */
const GROUND_CUBE_DEPTH = 6;
/** The most a cube in place of ground holds to the field: against air (-1) the crossing lies within 0.05 of the cube's centre. */
const CUBE_FIELD = 0.05;
// Keeps H strictly inside its top cell and the one above, so the field's sign always agrees with the voxels: the top
// cell is solid to the field as it is to mining and placing, even where H falls on its centre.
const EPS = 1e-3;

/** A column's ground height as the field draws it: H kept inside its top cell and the one above (see EPS). */
export const groundHeight = (surface, top) => Math.min(top + 1.5 - EPS, Math.max(top + 0.5 + EPS, surface));

/**
 * The divisor's inverse at a column of height `h` whose neighbours along x are `xl` and `xr` and along z `zl` and `zr`
 * (see THE FIELD). Each axis takes the steeper of its two sides, not their mean: on a crest or along a trough the two
 * sides cancel in a mean, and a column read as flat between two slopes would stand proud of them as a seam of light.
 */
export function fieldScale(h, xl, xr, zl, zr) {
  const gx = Math.max(Math.abs(xr - h), Math.abs(h - xl)), gz = Math.max(Math.abs(zr - h), Math.abs(h - zl));
  return 1 / Math.sqrt(1 + gx * gx + gz * gz);
}

/**
 * Every apron column's fieldScale from the surface; on the apron's rim, where a neighbour lies outside, from its one
 * side. A chunk passes the exact scale instead (smoothChunk.js chunkColumns), so two chunks that share a column give it
 * the same scale and the seam stays closed.
 */
export function surfaceScale(surface) {
  const out = new Float32Array(SPAN * SPAN);
  const at = (x, z) => surface[Math.min(SPAN - 1, Math.max(0, z)) * SPAN + Math.min(SPAN - 1, Math.max(0, x))];
  for (let z = 0; z < SPAN; z++) {
    for (let x = 0; x < SPAN; x++) {
      out[z * SPAN + x] = fieldScale(at(x, z), at(x - 1, z), at(x + 1, z), at(x, z - 1), at(x, z + 1));
    }
  }
  return out;
}

/** The index of sample (x, y, z), x and z from -APRON to CHUNK_SIZE - 1 + APRON. */
export const fieldIndex = (x, y, z) => (y * SPAN + (z + APRON)) * SPAN + (x + APRON);

/**
 * The field over the chunk and its apron.
 *
 * @param {object} a
 * @param {Uint8Array} a.kind   AIR, SMOOTH or CUBE per sample (fieldIndex layout). Water is air to the ground, and so is a
 *   cube over its column's natural top or GROUND_CUBE_DEPTH or more under it; a cube nearer the top is ground, at most
 *   CUBE_FIELD.
 * @param {Float32Array} a.surface  per apron column (index (z + APRON) * SPAN + (x + APRON)): the continuous ground
 *   height H the surface should pass through, in world y (the column's baseHeight + 0.5)
 * @param {Int16Array} a.topY   per apron column: the natural top cell's y (the column's surfaceY)
 * @param {Float32Array} [a.scale] per apron column: fieldScale at the column (surfaceScale when absent)
 * @param {Float32Array} [a.out] reused field storage
 * @returns {Float32Array} s per sample
 */
export function buildField({ kind, surface, topY, scale = surfaceScale(surface), out, height = CHUNK_HEIGHT }) {
  const n = SPAN * SPAN * height;
  const s = out && out.length >= n ? out : new Float32Array(n);
  for (let z = -APRON; z < CHUNK_SIZE + APRON; z++) {
    for (let x = -APRON; x < CHUNK_SIZE + APRON; x++) {
      const c = (z + APRON) * SPAN + (x + APRON);
      const top = topY[c];
      const h = groundHeight(surface[c], top);
      const k = scale[c];
      for (let y = 0; y < height; y++) {
        const i = fieldIndex(x, y, z);
        const buried = kind[i] === CUBE && y <= top && y > top - GROUND_CUBE_DEPTH;
        const solid = kind[i] === SMOOTH || buried;
        if (solid === (y <= top)) {
          const v = (h - (y + 0.5)) * k;
          s[i] = buried ? Math.min(v, CUBE_FIELD) : v > LIMIT ? LIMIT : v < -LIMIT ? -LIMIT : v;
        } else {
          s[i] = solid ? LIMIT : -LIMIT;
        }
      }
    }
  }
  return s;
}

// OCCLUSION. A vertex is shaded by how much more ground lies within AO_REACH of it than a plane through it would put
// there. The field near the vertex is weighed against the field a plane with the vertex's own normal gives at the same
// samples (the distance to the plane along that normal, as the field measures natural ground), with the same clamp: open ground and even slopes, whatever their tilt and wherever the samples fall in the
// cell, differ from their plane by nothing and stay unshaded, so no grid is drawn onto a slope; a hollow, a valley
// floor, the foot of a bank or a cave mouth hold more ground than their plane and darken. A ridge holds less and stays
// at full light. The level is the cube mesher's 0..3, which both terrain materials already read (aAO).
/** Reach of the occlusion, in cells: every sample within it lies in the 4x4x4 block around the vertex's cell. */
export const AO_REACH = 1.5;
/** Excess ground (a share of the weighted samples) at which a vertex is fully shaded. */
export const AO_FULL = 0.12;
const AO_R2 = AO_REACH * AO_REACH;

/** The occlusion level (0..3, 3 open) of the vertex at sample-space (vx, vy, vz) in cell (i, j, k), normal n. */
function occlusion(s, height, i, j, k, vx, vy, vz, nx, ny, nz) {
  let wsum = 0, excess = 0;
  for (let y = j - 1; y <= j + 2; y++) {
    const dy = y - vy, ry = AO_R2 - dy * dy;
    if (ry <= 0) continue;
    for (let z = k - 1; z <= k + 2; z++) {
      const dz = z - vz, rz = ry - dz * dz;
      if (rz <= 0) continue;
      for (let x = i - 1; x <= i + 2; x++) {
        const dx = x - vx;
        const w = (rz - dx * dx) / AO_R2;
        if (w <= 0) continue;
        // Below the world is ground; above the field's height, air (no ground lies there).
        const f = y < 0 ? LIMIT : y >= height ? -LIMIT : s[fieldIndex(x, y, z)];
        const p = -(nx * dx + ny * dy + nz * dz);
        const plane = p > LIMIT ? LIMIT : p < -LIMIT ? -LIMIT : p;
        excess += w * (f - plane);
        wsum += w;
      }
    }
  }
  // f - plane spans 2 per sample (-1 to 1): halve it to a share of ground.
  const share = excess / (2 * wsum);
  const level = 3 * (1 - share / AO_FULL);
  return level > 3 ? 3 : level < 0 ? 0 : level;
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
  const pos = [], col = [], cell = [];
  // idx: the quads this chunk draws. ring: the quads on the samples one outside it, drawn by a neighbour; they only
  // complete the normals of the vertices on the border, so a border vertex is lit the same from both sides.
  const idx = [], ring = [];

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
    cell.push(i, j, k);
    const bx = Math.min(CHUNK_SIZE - 1 + APRON, Math.max(-APRON, i + 1)), bz = Math.min(CHUNK_SIZE - 1 + APRON, Math.max(-APRON, k + 1));
    col.push(bt, biome ? biome[(bz + APRON) * SPAN + (bx + APRON)] : 0, 1);
    vertexOf[ci] = at;
    return at;
  };

  // Below a column's lowest air every sample is ground, so no edge there changes sign: the loops start just under it.
  const lowAir = new Int32Array(SPAN * SPAN).fill(height);
  for (let z = -APRON; z < CHUNK_SIZE + APRON; z++) {
    for (let x = -APRON; x < CHUNK_SIZE + APRON; x++) {
      let y = 0;
      while (y < height && s[fieldIndex(x, y, z)] > 0) y++;
      lowAir[(z + APRON) * SPAN + x + APRON] = y;
    }
  }

  // For an edge along axis d from sample p, the four cells around it are p less 0 or 1 along each of the other two
  // axes, u and v (d, u, v cyclic, so u x v points along +d and (0,0) (1,0) (1,1) (0,1) is CCW seen from +d).
  const step = (axis, n) => [axis === 0 ? n : 0, axis === 1 ? n : 0, axis === 2 ? n : 0];
  for (let d = 0; d < 3; d++) {
    const u = (d + 1) % 3, w = (d + 2) % 3;
    const eu = step(u, 1), ew = step(w, 1), ed = step(d, 1);
    for (let z = -1; z <= CHUNK_SIZE; z++) {
      for (let x = -1; x <= CHUNK_SIZE; x++) {
        const from = Math.max(0, Math.min(lowAir[(z + APRON) * SPAN + x + APRON], lowAir[(z + ed[2] + APRON) * SPAN + x + ed[0] + APRON]) - 1);
        for (let y = from; y < height; y++) {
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
          const into = x < 0 || z < 0 || x >= CHUNK_SIZE || z >= CHUNK_SIZE ? ring : idx;
          if (sa) into.push(c00, c10, c11, c00, c11, c01);
          else into.push(c00, c11, c10, c00, c01, c11);
        }
      }
    }
  }

  // Smooth normals: each vertex takes the area-weighted sum of its triangles' normals, the ring's included.
  const all = pos.length / 3;
  const acc = new Float32Array(pos.length);
  for (const list of [idx, ring]) {
    for (let t = 0; t < list.length; t += 3) {
      const ia = list[t] * 3, ib = list[t + 1] * 3, ic = list[t + 2] * 3;
      const ux = pos[ib] - pos[ia], uy = pos[ib + 1] - pos[ia + 1], uz = pos[ib + 2] - pos[ia + 2];
      const vx = pos[ic] - pos[ia], vy = pos[ic + 1] - pos[ia + 1], vz = pos[ic + 2] - pos[ia + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const i of [ia, ib, ic]) { acc[i] += nx; acc[i + 1] += ny; acc[i + 2] += nz; }
    }
  }
  // Keep only the vertices the chunk's own quads use, in the order they were made.
  const keep = new Int32Array(all).fill(-1);
  for (const v of idx) keep[v] = 0;
  let count = 0;
  for (let q = 0; q < all; q++) if (keep[q] === 0) keep[q] = count++;
  const positions = new Float32Array(count * 3), normals = new Float32Array(count * 3), ao = new Float32Array(count);
  const colors = new Float32Array(count * 3);
  for (let q = 0; q < all; q++) {
    const to = keep[q];
    if (to < 0) continue;
    const q3 = q * 3, t3 = to * 3;
    const l = Math.hypot(acc[q3], acc[q3 + 1], acc[q3 + 2]) || 1;
    for (let c = 0; c < 3; c++) {
      positions[t3 + c] = pos[q3 + c];
      normals[t3 + c] = acc[q3 + c] / l;
      colors[t3 + c] = col[q3 + c];
    }
    // Sample n sits at n + 0.5 in chunk-local space, so a vertex is at its position less 0.5 in sample space.
    ao[to] = occlusion(s, height, cell[q3], cell[q3 + 1], cell[q3 + 2],
      pos[q3] - 0.5, pos[q3 + 1] - 0.5, pos[q3 + 2] - 0.5, normals[t3], normals[t3 + 1], normals[t3 + 2]);
  }
  const indices = new Uint32Array(idx.length);
  for (let t = 0; t < idx.length; t++) indices[t] = keep[idx[t]];
  return {
    positions,
    normals,
    colors,
    uvs: new Float32Array(count * 2),
    ao,
    indices,
  };
}
