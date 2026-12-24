// smoothMesher.ts — the smooth ground's mesh (World W2; Kevin chose "Smooth land": smooth ground he can still dig and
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
// trough up to three metres deep along the Hearth's edge, a wall to a mob (game/localPath.ts STEP_UP); and where the cube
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
import { CHUNK_SIZE, CHUNK_HEIGHT } from './chunkLayout.ts';
import { skyReach } from './caveCull.ts';
import { isOre } from './caves/ore.ts';
import { PANE_DARK, SMOOTH_CUT, SMOOTH_WHOLE } from './smoothSurface.ts';
import type { LandMesh } from './mesher.ts';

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
const WATER = 9, STONE = 3;
/**
 * How many cells from a column's natural top down a cube in place of ground is ground to the field. It takes in the
 * Hearth's whole plinth (world/homeAnchor.ts PLINTH_DEPTH, five under the cap): a cube under the window is air to the
 * field, and the surface the field draws between the two inside the stone reads to a column walked down from the sky as
 * a gap, the pad as a slab over it (game/mobFloor.ts spawnGroundAt).
 */
const GROUND_CUBE_DEPTH = 6;
/** The most a cube in place of ground holds to the field: against air (-1) the crossing lies within 0.05 of the cube's centre. */
const CUBE_FIELD = 0.05;
// Keeps H strictly inside its top cell and the one above, so the field's sign always agrees with the voxels: the top
// cell is solid to the field as it is to mining and placing, even where H falls on its centre.
const EPS = 1e-3;

/** A column's ground height as the field draws it: H kept inside its top cell and the one above (see EPS). */
export const groundHeight = (surface: number, top: number) => Math.min(top + 1.5 - EPS, Math.max(top + 0.5 + EPS, surface));

/**
 * The divisor's inverse at a column of height `h` whose neighbours along x are `xl` and `xr` and along z `zl` and `zr`
 * (see THE FIELD). Each axis takes the steeper of its two sides, not their mean: on a crest or along a trough the two
 * sides cancel in a mean, and a column read as flat between two slopes would stand proud of them as a seam of light.
 */
export function fieldScale(h: number, xl: number, xr: number, zl: number, zr: number) {
  const gx = Math.max(Math.abs(xr - h), Math.abs(h - xl)), gz = Math.max(Math.abs(zr - h), Math.abs(h - zl));
  return 1 / Math.sqrt(1 + gx * gx + gz * gz);
}

/**
 * Every apron column's fieldScale from the surface; on the apron's rim, where a neighbour lies outside, from its one
 * side. A chunk passes the exact scale instead (smoothChunk.js chunkColumns), so two chunks that share a column give it
 * the same scale and the seam stays closed.
 */
export function surfaceScale(surface: Float32Array) {
  const out = new Float32Array(SPAN * SPAN);
  const at = (x: number, z: number) => surface[Math.min(SPAN - 1, Math.max(0, z)) * SPAN + Math.min(SPAN - 1, Math.max(0, x))];
  for (let z = 0; z < SPAN; z++) {
    for (let x = 0; x < SPAN; x++) {
      out[z * SPAN + x] = fieldScale(at(x, z), at(x - 1, z), at(x + 1, z), at(x, z - 1), at(x, z + 1));
    }
  }
  return out;
}

/** The index of sample (x, y, z), x and z from -APRON to CHUNK_SIZE - 1 + APRON. */
export const fieldIndex = (x: number, y: number, z: number) => (y * SPAN + (z + APRON)) * SPAN + (x + APRON);

/** What the field is built from. `surface`, `topY` and `scale` are per apron column: index (z + APRON) * SPAN + (x + APRON). */
export interface FieldInputs {
  /** AIR, SMOOTH or CUBE per sample (fieldIndex layout). Water is air to the ground, and so is a cube over its column's
   *  natural top or GROUND_CUBE_DEPTH or more under it; a cube nearer the top is ground, at most CUBE_FIELD. */
  kind: Uint8Array;
  /** The continuous ground height H the surface should pass through, in world y (the column's baseHeight + 0.5). */
  surface: Float32Array;
  /** The natural top cell's y (the column's surfaceY). */
  topY: Int16Array;
  /** fieldScale at the column; surfaceScale when absent. */
  scale?: Float32Array;
  /** Reused field storage. */
  out?: Float32Array;
  /** Layers of the field. */
  height?: number;
}
/** The field over the chunk and its apron: s per sample. */
export function buildField({ kind, surface, topY, scale = surfaceScale(surface), out, height = CHUNK_HEIGHT }: FieldInputs) {
  const layer = SPAN * SPAN;
  const n = layer * height;
  const s = out && out.length >= n ? out : new Float32Array(n);
  const h = COLUMN_H;
  for (let c = 0; c < layer; c++) h[c] = groundHeight(surface[c], topY[c]);
  // Layer by layer, as the samples lie in memory.
  for (let y = 0; y < height; y++) {
    const at = y * layer;
    for (let c = 0; c < layer; c++) {
      const i = at + c, top = topY[c], under = y <= top;
      const buried = under && kind[i] === CUBE && y > top - GROUND_CUBE_DEPTH;
      const solid = kind[i] === SMOOTH || buried;
      if (solid !== under) { s[i] = solid ? LIMIT : -LIMIT; continue; }
      const v = (h[c] - (y + 0.5)) * scale[c];
      s[i] = buried ? Math.min(v, CUBE_FIELD) : v > LIMIT ? LIMIT : v < -LIMIT ? -LIMIT : v;
    }
  }
  return s;
}
const COLUMN_H = new Float64Array(SPAN * SPAN);

/** Whether block `b` at height `y`, not natural ground, is ground to the field: a cube in place of the ground near its
 *  column's natural top (see THE FIELD). */
export const cubeIsGround = (b: number, y: number, top: number) => b !== 0 && b !== WATER && y <= top && y > top - GROUND_CUBE_DEPTH;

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
function occlusion(s: Float32Array, height: number, i: number, j: number, k: number, vx: number, vy: number, vz: number, nx: number, ny: number, nz: number) {
  let wsum = 0, excess = 0;
  for (let y = j - 1; y <= j + 2; y++) {
    const dy = y - vy, ry = AO_R2 - dy * dy;
    if (ry <= 0) continue;
    const ey = ny * dy;
    for (let z = k - 1; z <= k + 2; z++) {
      const dz = z - vz, rz = ry - dz * dz;
      if (rz <= 0) continue;
      const ez = nz * dz, row = fieldIndex(0, y, z);
      for (let x = i - 1; x <= i + 2; x++) {
        const dx = x - vx;
        const w = (rz - dx * dx) / AO_R2;
        if (w <= 0) continue;
        // Below the world is ground; above the field's height, air (no ground lies there).
        const f = y < 0 ? LIMIT : y >= height ? -LIMIT : s[row + x];
        const p = -(nx * dx + ey + ez);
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

// THE SCRATCH a chunk's mesh is made in lives as long as the worker and doubles when a chunk needs more, so a chunk
// allocates only the arrays it returns, which are cut to their exact length because the worker transfers them.
const LAYER = SPAN * SPAN;
// Which samples are ground, one bit each, by column: [(z + APRON) * SPAN + (x + APRON)) * COLUMN_WORDS + (y >> 5)], bit
// y & 31. An edge along y crosses the surface where a column differs from itself shifted by one, one along x or z where
// two columns differ, so the edges with a crossing are read off 32 at a time and nothing visits the rest.
const COLUMN_WORDS = CHUNK_HEIGHT / 32;
const GROUND_BITS = new Uint32Array(LAYER * COLUMN_WORDS);
/** Which air samples are joined to the sky (caveCull.ts skyReach), laid out the same. */
const SKY_BITS = new Uint32Array(LAYER * COLUMN_WORDS);
let fieldHeight = 0;
/** What the last field meshed holds at sample (x, y, z), apron included: ground, air joined to the sky, or a cave's air. */
export const GROUND = 0, SKY = 1, CAVE = 2;
export function sampleAir(x: number, y: number, z: number) {
  if (y < 0) return GROUND;
  if (y >= fieldHeight) return SKY;
  const w = ((z + APRON) * SPAN + x + APRON) * COLUMN_WORDS + (y >> 5), bit = 1 << (y & 31);
  return GROUND_BITS[w] & bit ? GROUND : SKY_BITS[w] & bit ? SKY : CAVE;
}
// Cells span samples (i .. i + 1); cell i runs from -APRON to CHUNK_SIZE - 1 + APRON - 1 on x and z.
const CELLS = SPAN - 1;
/** Each cell's vertex, or -1. All -1 between chunks: a chunk puts back the cells it wrote. */
const VERTEX_OF = new Int32Array(CELLS * CELLS * CHUNK_HEIGHT).fill(-1);
let vertexCap = 4096, quadCap = 4096;
let pos = new Float64Array(vertexCap * 3), acc = new Float32Array(vertexCap * 3), cell = new Int16Array(vertexCap * 3);
let named = new Uint8Array(vertexCap * 2), keep = new Int32Array(vertexCap);
let own = new Int32Array(quadCap * 6), ring = new Int32Array(quadCap * 6), inCave = new Uint8Array(quadCap);
let vertices = 0;

type Scratch = Float64Array<ArrayBuffer> | Float32Array<ArrayBuffer> | Int32Array<ArrayBuffer> | Int16Array<ArrayBuffer> | Uint8Array<ArrayBuffer>;
const doubled = <T extends Scratch>(buf: T) => { const out = new (buf.constructor as new (length: number) => T)(buf.length * 2); out.set(buf); return out; };
function growVertices() {
  pos = doubled(pos); acc = doubled(acc); cell = doubled(cell); named = doubled(named); keep = doubled(keep);
  vertexCap *= 2;
}
function growQuads() { own = doubled(own); ring = doubled(ring); inCave = doubled(inCave); quadCap *= 2; }

/** Adds the area-weighted normals of the triangles in `list` to `acc`. */
function addNormals(list: Int32Array, length: number) {
  for (let t = 0; t < length; t += 3) {
    const a = list[t] * 3, b = list[t + 1] * 3, c = list[t + 2] * 3;
    const ax = pos[a], ay = pos[a + 1], az = pos[a + 2];
    const ux = pos[b] - ax, uy = pos[b + 1] - ay, uz = pos[b + 2] - az;
    const vx = pos[c] - ax, vy = pos[c + 1] - ay, vz = pos[c + 2] - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    acc[a] += nx; acc[a + 1] += ny; acc[a + 2] += nz;
    acc[b] += nx; acc[b + 1] += ny; acc[b + 2] += nz;
    acc[c] += nx; acc[c + 1] += ny; acc[c + 2] += nz;
  }
}

/**
 * The smooth ground's mesh for one chunk (a cell's centre is at x + 0.5), from the field `s` (buildField), the block id per
 * sample `type`, and per apron column the biome id and the natural top cell `topY`: a vertex beside a cell that is not as
 * generation left it is marked cut (smoothSurface.ts), and wears bare earth where the land's own steeps wear rock.
 */
export function smoothMesh(s: Float32Array, type: Uint8Array, biome: Uint8Array | null = null, height = CHUNK_HEIGHT, topY: Int16Array | null = null): Required<LandMesh> {
  const words = (height + 31) >> 5;
  for (let c = 0; c < LAYER; c++) GROUND_BITS.fill(0, c * COLUMN_WORDS, c * COLUMN_WORDS + words);
  for (let y = 0; y < height; y++) {
    const at = y * LAYER, word = y >> 5, bit = 1 << (y & 31);
    for (let c = 0; c < LAYER; c++) if (s[at + c] > 0) GROUND_BITS[c * COLUMN_WORDS + word] |= bit;
  }
  fieldHeight = height;
  skyReach(GROUND_BITS, SPAN, height, SKY_BITS);

  // idx: the quads this chunk draws (`own`). ring: the quads on the samples one outside it, drawn by a neighbour; they only
  // complete the normals of the vertices on the border, so a border vertex is lit the same from both sides.
  let owned = 0, ringed = 0;
  vertices = 0;
  // For an edge along axis d from sample p, the four cells around it are p less 0 or 1 along each of the other two
  // axes, u and w (d, u, w cyclic, so u x w points along +d and (0,0) (1,0) (1,1) (0,1) is CCW seen from +d).
  for (let d = 0; d < 3; d++) {
    const u = (d + 1) % 3, w = (d + 2) % 3;
    const ux = u === 0 ? 1 : 0, uy = u === 1 ? 1 : 0, uz = u === 2 ? 1 : 0;
    const wx = w === 0 ? 1 : 0, wy = w === 1 ? 1 : 0, wz = w === 2 ? 1 : 0;
    const next = d === 0 ? COLUMN_WORDS : d === 2 ? SPAN * COLUMN_WORDS : 0;
    for (let z = -1; z <= CHUNK_SIZE; z++) {
      for (let x = -1; x <= CHUNK_SIZE; x++) {
        const column = ((z + APRON) * SPAN + x + APRON) * COLUMN_WORDS;
        const outside = x < 0 || z < 0 || x >= CHUNK_SIZE || z >= CHUNK_SIZE;
        for (let q = 0; q < words; q++) {
          const a = GROUND_BITS[column + q];
          // Along y a sample's far end is the one over it, whose bit is one up (the next word's first past bit 31).
          let crossing = d === 1
            ? a ^ ((a >>> 1) | (q + 1 < words ? GROUND_BITS[column + q + 1] << 31 : 0))
            : a ^ GROUND_BITS[column + next + q];
          // The four cells round an edge along x or z need the sample under it: on the floor of the world there is none.
          if (q === 0 && d !== 1) crossing &= ~1;
          while (crossing !== 0) {
            const low = crossing & -crossing;
            crossing ^= low;
            const y = q * 32 + 31 - Math.clz32(low);
            if (y + 1 >= height) break;
            if (vertices + 4 > vertexCap) growVertices();
            const c00 = vertexAt(s, type, biome, x - ux - wx, y - uy - wy, z - uz - wz);
            const c10 = vertexAt(s, type, biome, x - wx, y - wy, z - wz);
            const c11 = vertexAt(s, type, biome, x, y, z);
            const c01 = vertexAt(s, type, biome, x - ux, y - uy, z - uz);
            if ((outside ? ringed : owned) + 6 > quadCap * 6) growQuads();
            const into = outside ? ring : own, n = outside ? ringed : owned;
            // Solid at p and air past it: the surface faces +d, so CCW from +d; the other way, reversed.
            const faces = (a & low) !== 0;
            // The sample on the air side, whose air the quad is seen from.
            if (!outside) {
              inCave[owned / 6] = (faces ? sampleAir(x + (d === 0 ? 1 : 0), y + (d === 1 ? 1 : 0), z + (d === 2 ? 1 : 0)) : sampleAir(x, y, z)) === CAVE ? 1 : 0;
            }
            into[n] = c00; into[n + 1] = faces ? c10 : c11; into[n + 2] = faces ? c11 : c10;
            into[n + 3] = c00; into[n + 4] = faces ? c11 : c01; into[n + 5] = faces ? c01 : c11;
            if (outside) ringed += 6; else owned += 6;
          }
        }
      }
    }
  }

  // Smooth normals: each vertex takes the area-weighted sum of its triangles' normals, the ring's included.
  const all = vertices;
  acc.fill(0, 0, all * 3);
  addNormals(own, owned);
  addNormals(ring, ringed);
  // Keep only the vertices the chunk's own quads use, in the order they were made.
  keep.fill(-1, 0, all);
  for (let t = 0; t < owned; t++) keep[own[t]] = 0;
  let count = 0;
  for (let q = 0; q < all; q++) if (keep[q] === 0) keep[q] = count++;
  const positions = new Float32Array(count * 3), normals = new Float32Array(count * 3), ao = new Float32Array(count);
  const colors = new Float32Array(count * 3);
  for (let q = 0; q < all; q++) {
    const q3 = q * 3, i = cell[q3], j = cell[q3 + 1], k = cell[q3 + 2];
    VERTEX_OF[cellIndex(i, j, k)] = -1;
    const to = keep[q];
    if (to < 0) continue;
    const t3 = to * 3;
    const l = Math.sqrt(acc[q3] * acc[q3] + acc[q3 + 1] * acc[q3 + 1] + acc[q3 + 2] * acc[q3 + 2]) || 1;
    for (let c = 0; c < 3; c++) {
      positions[t3 + c] = pos[q3 + c];
      normals[t3 + c] = acc[q3 + c] / l;
    }
    colors[t3] = named[q * 2]; colors[t3 + 1] = named[q * 2 + 1]; colors[t3 + 2] = topY && cutAt(s, topY, i, j, k) ? SMOOTH_CUT : SMOOTH_WHOLE;
    // Sample n sits at n + 0.5 in chunk-local space, so a vertex is at its position less 0.5 in sample space.
    ao[to] = occlusion(s, height, i, j, k, pos[q3] - 0.5, pos[q3 + 1] - 0.5, pos[q3 + 2] - 0.5, normals[t3], normals[t3 + 1], normals[t3 + 2]);
  }
  const indices = new Uint32Array(owned);
  let n = 0;
  const list = (cave: 0 | 1) => { for (let q = 0; q < owned; q += 6) if (inCave[q / 6] === cave) for (let t = q; t < q + 6; t++) indices[n++] = keep[own[t]]; };
  list(0);
  const surfaceIndexCount = n;
  list(1);
  return {
    positions,
    normals,
    colors,
    uvs: new Float32Array(count * 2),
    ao,
    indices,
    surfaceIndexCount,
    drawnIndexCount: n,
  };
}

/** Whether a corner of cell (i, j, k) is ground where generation left air, or air where it left ground. */
function cutAt(s: Float32Array, topY: Int16Array, i: number, j: number, k: number) {
  for (let c = 0; c < 8; c++) {
    const x = i + (c & 1), y = j + ((c >> 1) & 1), z = k + (c >> 2);
    if ((s[fieldIndex(x, y, z)] > 0) !== (y <= topY[(z + APRON) * SPAN + (x + APRON)])) return true;
  }
  return false;
}

const cellIndex = (i: number, j: number, k: number) => (j * CELLS + (k + APRON)) * CELLS + (i + APRON);

/** The vertex of cell (i, j, k), made the first time it is asked for: the mean of the cell's edge crossings, named after
 *  its topmost solid corner's block, so a slope shows its top block and not what lies under it. */
function vertexAt(s: Float32Array, type: Uint8Array, biome: Uint8Array | null, i: number, j: number, k: number) {
  const ci = cellIndex(i, j, k);
  if (VERTEX_OF[ci] >= 0) return VERTEX_OF[ci];
  // The corners, by which of +x, +y and +z they are at.
  const f = fieldIndex(i, j, k);
  const v0 = s[f], vx = s[f + 1], vy = s[f + LAYER], vxy = s[f + LAYER + 1];
  const vz = s[f + SPAN], vxz = s[f + SPAN + 1], vyz = s[f + LAYER + SPAN], vxyz = s[f + LAYER + SPAN + 1];
  const b0 = v0 > 0, bx = vx > 0, by = vy > 0, bxy = vxy > 0, bz = vz > 0, bxz = vxz > 0, byz = vyz > 0, bxyz = vxyz > 0;
  let px = 0, py = 0, pz = 0, m = 0;
  // The edges along x, then y, then z.
  if (b0 !== bx) { px += v0 / (v0 - vx); m++; }
  if (by !== bxy) { px += vy / (vy - vxy); py += 1; m++; }
  if (bz !== bxz) { px += vz / (vz - vxz); pz += 1; m++; }
  if (byz !== bxyz) { px += vyz / (vyz - vxyz); py += 1; pz += 1; m++; }
  if (b0 !== by) { py += v0 / (v0 - vy); m++; }
  if (bx !== bxy) { px += 1; py += vx / (vx - vxy); m++; }
  if (bz !== byz) { py += vz / (vz - vyz); pz += 1; m++; }
  if (bxz !== bxyz) { px += 1; py += vxz / (vxz - vxyz); pz += 1; m++; }
  if (b0 !== bz) { pz += v0 / (v0 - vz); m++; }
  if (bx !== bxz) { px += 1; pz += vx / (vx - vxz); m++; }
  if (by !== byz) { py += 1; pz += vy / (vy - vyz); m++; }
  if (bxy !== bxyz) { px += 1; py += 1; pz += vxy / (vxy - vxyz); m++; }
  const block = (bxyz && type[f + LAYER + SPAN + 1]) || (byz && type[f + LAYER + SPAN]) || (bxz && type[f + SPAN + 1]) || (bz && type[f + SPAN])
    || (bxy && type[f + LAYER + 1]) || (by && type[f + LAYER]) || (bx && type[f + 1]) || (b0 && type[f]) || 0;
  const at = vertices++, p = at * 3;
  // Samples sit at cell centres, so corner 0 of cell (i, j, k) is at (i + 0.5, j + 0.5, k + 0.5).
  pos[p] = i + 0.5 + px / m; pos[p + 1] = j + 0.5 + py / m; pos[p + 2] = k + 0.5 + pz / m;
  cell[p] = i; cell[p + 1] = j; cell[p + 2] = k;
  named[at * 2] = isOre(block) ? STONE : block & ~PANE_DARK; // the rock ore stands in; what is seen of the ore is its own (render/ore)
  named[at * 2 + 1] = biome ? biome[(k + 1 + APRON) * SPAN + (i + 1 + APRON)] : 0;
  VERTEX_OF[ci] = at;
  return at;
}
