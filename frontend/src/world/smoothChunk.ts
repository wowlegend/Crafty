// smoothChunk.ts: one chunk's mesh with smooth ground: which cells are natural ground, the field's inputs over the chunk and its
// apron, the cubes left once the ground is taken out, and the two meshes made one. The terrain worker keeps the chunks and calls in.
//
// Natural ground is a cell that still holds the terrain pass's own block: the worker keeps a bit a cell for it (`ground`), cleared by
// every edit. A dungeon's stone wall, a trunk, the Hearth's cap, a dug cell, a placed block (even one matching the ground it fills)
// is not ground.
import { CHUNK_SIZE, CHUNK_HEIGHT, CHUNK_VOLUME, voxelIndex, columnIndex } from './chunkLayout.ts';
import { BLOCK_ID } from './blockIds.ts';
import { APRON, SPAN, AIR, SMOOTH, CUBE, fieldIndex, buildField, smoothMesh, fieldScale, sampleAir, SKY, CAVE } from './smoothMesher.ts';
import type { LandMesh, generateMesh as Mesher } from './mesher.ts';
import type { Noise } from './worldNoise.ts';
import { columnSurface } from './columnSurface.ts';
import { groundBiomeId } from './biomeTable.ts';
import type { Hollowed } from './caves/carve.ts';

const WATER = 9, GLASS = BLOCK_ID.glass;

/** Bytes of a chunk's ground mask: one bit a cell. */
const GROUND_BYTES = CHUNK_VOLUME >> 3;

/** Whether cell `i` is natural ground. */
export const isGround = (ground: Uint8Array, i: number) => (ground[i >> 3] >> (i & 7)) & 1;

/** Clear cell `i`: an edit took it from the ground. */
export function clearGround(ground: Uint8Array, i: number) {
  ground[i >> 3] &= ~(1 << (i & 7));
}

/**
 * The chunk's ground mask: set where the finished chunk still holds `terrainPass`'s byte and it is solid (not air, not
 * water). A stamp clears its cells in `terrainPass` first, so a wall that matches the rock it replaced is not ground. `cells` bounds the
 * scan to the layers the terrain pass filled: over them it left no ground.
 */
export function groundMask(blocks: Uint8Array, terrainPass: Uint8Array, cells = blocks.length) {
  const out = new Uint8Array(GROUND_BYTES);
  for (let i = 0; i < cells; i++) {
    const b = blocks[i];
    if (b === terrainPass[i] && b !== 0 && b !== WATER) out[i >> 3] |= 1 << (i & 7);
  }
  return out;
}

/**
 * One chunk's own columns (columnIndex order), each world column read once: `ground` the ground's height before it is
 * floored to a cell, `topY` its top cell, `top` and `second` its blocks, `biome` its id. The generator fills the voxels from
 * it and chunkColumns the field, its neighbours' included, so no column's noise is sampled twice.
 */
export function chunkSurface(noise2D: Noise, cx: number, cz: number) {
  const n = CHUNK_SIZE * CHUNK_SIZE;
  const out = { ground: new Float64Array(n), topY: new Int16Array(n), top: new Uint8Array(n), second: new Uint8Array(n), biome: new Uint8Array(n) };
  for (let z = 0; z < CHUNK_SIZE; z++) {
    for (let x = 0; x < CHUNK_SIZE; x++) {
      const col = columnSurface(noise2D, cx * CHUNK_SIZE + x, cz * CHUNK_SIZE + z), c = columnIndex(x, z);
      out.ground[c] = col.groundY;
      out.topY[c] = col.surfaceY;
      out.top[c] = col.surfaceBlock;
      out.second[c] = col.secondaryBlock;
      // Recorded from the CLIMATE pick: the altitude lines swap the surface BLOCK, they do not move the column into a
      // different biome. A beach is the exception (biomeTable.ts groundBiomeId).
      out.biome[c] = groundBiomeId(col.biome.name, col.surfaceBlock);
    }
  }
  return out;
}

export type Surface = ReturnType<typeof chunkSurface>;
export type Columns = ReturnType<typeof chunkColumns>;
/** A chunk's blocks and which of them are natural ground. */
export interface Cells { blocks: Uint8Array; ground: Uint8Array }

/**
 * Every apron column's surface, for the field: index (z + APRON) * SPAN + (x + APRON).
 * `surface` is the continuous ground height H the smooth surface passes through (the column's ground + 0.5, cells being
 * centred at y + 0.5), `topY` the natural top cell, `top` and `second` its blocks, `biome` its id. `surfaceAt(dx, dz)` is
 * the chunkSurface of the chunk or a neighbour.
 */
export function chunkColumns(surfaceAt: (dx: number, dz: number) => Surface) {
  const n = SPAN * SPAN;
  const out = {
    surface: new Float32Array(n), topY: new Int16Array(n), biome: new Uint8Array(n), top: new Uint8Array(n), second: new Uint8Array(n),
    scale: new Float32Array(n),
  };
  // The field's scale is the ground's slope at a column, from its neighbours on each side; the apron's rim has its
  // outer neighbour one column further out, so the ground is read on a ring one wider than the apron.
  const W = SPAN + 2;
  for (let z = -APRON - 1; z < CHUNK_SIZE + APRON + 1; z++) {
    for (let x = -APRON - 1; x < CHUNK_SIZE + APRON + 1; x++) {
      const sx = sideOf(x), sz = sideOf(z), own = surfaceAt(sx, sz), i = columnIndex(x - sx * CHUNK_SIZE, z - sz * CHUNK_SIZE);
      ringGround[(z + APRON + 1) * W + (x + APRON + 1)] = own.ground[i];
      if (x < -APRON || z < -APRON || x >= CHUNK_SIZE + APRON || z >= CHUNK_SIZE + APRON) continue;
      const c = (z + APRON) * SPAN + (x + APRON);
      out.surface[c] = own.ground[i] + 0.5;
      out.topY[c] = own.topY[i];
      out.biome[c] = own.biome[i];
      out.top[c] = own.top[i];
      out.second[c] = own.second[i];
    }
  }
  for (let z = 0; z < SPAN; z++) {
    for (let x = 0; x < SPAN; x++) {
      const g = (z + 1) * W + (x + 1);
      out.scale[z * SPAN + x] = fieldScale(ringGround[g], ringGround[g - 1], ringGround[g + 1], ringGround[g - W], ringGround[g + W]);
    }
  }
  return out;
}
const ringGround = new Float32Array((SPAN + 2) * (SPAN + 2));

/** Which neighbour chunk (-1, 0 or 1 along an axis) holds apron coordinate `a`. */
const sideOf = (a: number) => (a < 0 ? -1 : a >= CHUNK_SIZE ? 1 : 0);

/** The 3x3 slot of neighbour (dx, dz), the chunk itself at 4. */
export const slotOf = (dx: number, dz: number) => (dz + 1) * 3 + (dx + 1);

const kindBuf = new Uint8Array(SPAN * SPAN * CHUNK_HEIGHT);
const typeBuf = new Uint8Array(SPAN * SPAN * CHUNK_HEIGHT);
const fieldBuf = new Float32Array(SPAN * SPAN * CHUNK_HEIGHT);

/**
 * The field's inputs over the chunk and its apron, up to `height` (no ground lies above the highest natural top). `chunkAt(dx, dz)`
 * answers { blocks, ground } for the chunk or a neighbour: the worker builds all eight before it meshes one.
 */
export function fieldInputs(columns: Pick<Columns, 'topY'>, chunkAt: (dx: number, dz: number) => Cells) {
  let maxTop = 0;
  for (let c = 0; c < SPAN * SPAN; c++) if (columns.topY[c] > maxTop) maxTop = columns.topY[c];
  const height = Math.min(CHUNK_HEIGHT, maxTop + 3);
  const kind = kindBuf, type = typeBuf;
  const sources = new Array<Cells>(9);
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) sources[slotOf(dx, dz)] = chunkAt(dx, dz);
  // Row by row along x, as the samples and the blocks both lie in memory: the west apron, the chunk and the east apron.
  for (let z = -APRON; z < CHUNK_SIZE + APRON; z++) {
    const sz = sideOf(z), lz = z - sz * CHUNK_SIZE;
    for (let sx = -1; sx <= 1; sx++) {
      const from = sx < 0 ? -APRON : sx * CHUNK_SIZE, to = sx > 0 ? CHUNK_SIZE + APRON : (sx + 1) * CHUNK_SIZE;
      const { blocks, ground } = sources[slotOf(sx, sz)];
      for (let y = 0; y < height; y++) {
        let i = voxelIndex(from - sx * CHUNK_SIZE, y, lz), f = fieldIndex(from, y, z);
        for (let x = from; x < to; x++, i++, f++) {
          const b = blocks[i];
          kind[f] = isGround(ground, i) ? SMOOTH : b !== 0 && b !== WATER ? CUBE : AIR;
          type[f] = b;
        }
      }
    }
  }
  return { kind, type, height };
}

/**
 * The blocks the cube mesher draws: every natural ground cell is air, and the ground cell under a cube takes the cube's
 * block, its foot. The smooth surface runs between half a cell below and half a cell above a cube's base, so without the
 * foot a trunk or a placed block on a dip would stand on a gap; with it, the cube's sides reach a cell into the ground.
 */
export function cubeBlocks(blocks: Uint8Array, ground: Uint8Array, out: Uint8Array) {
  // Four cells at a time: nearly every four are all ground or all air, and neither leaves a cube.
  const from = new Uint32Array(blocks.buffer, blocks.byteOffset, blocks.length >> 2), to = new Uint32Array(out.buffer, out.byteOffset, out.length >> 2);
  const below = voxelIndex(0, 1, 0);
  for (let w = 0; w < from.length; w++) {
    const four = from[w];
    if (four === 0) { to[w] = 0; continue; }
    const left = four & ~GROUND4[(ground[w >> 1] >> ((w & 1) << 2)) & 15];
    to[w] = left;
    if (left === 0) continue;
    for (let i = Math.max(below, w << 2); i < (w << 2) + 4; i++) {
      const b = out[i];
      if (b !== 0 && b !== WATER && isGround(ground, i - below)) out[i - below] = b;
    }
  }
  return out;
}
/** The four cells of a word that a nibble of the ground mask takes, by the nibble: a byte of ones for each (the arrays'
 *  bytes run low to high in a word on every machine that runs a browser). */
const GROUND4 = Uint32Array.from({ length: 16 }, (_, n: number) => (n & 1 ? 0xff : 0) | (n & 2 ? 0xff00 : 0) | (n & 4 ? 0xff0000 : 0) | (n & 8 ? 0xff000000 : 0));

/** Where a mesh's parts end: [what the open sky reaches, that and the caves, what a model stands over, all that is solid]. */
const ends = (m: LandMesh) => [m.surfaceIndexCount ?? m.indices.length, m.drawnIndexCount ?? m.indices.length, m.glassFrom ?? m.indices.length, m.indices.length];

/**
 * Two meshes as one geometry: `b`'s indices move past `a`'s vertices. Each lists its cave triangles after the rest, and
 * what is solid but not drawn after those, then its glass, and so does the whole.
 */
export function mergeMeshes(a: LandMesh, b: LandMesh): LandMesh {
  if (a.positions.length === 0) return b;
  const count = a.positions.length / 3;
  const cat = (x: Float32Array, y: Float32Array) => { const out = new Float32Array(x.length + y.length); out.set(x); out.set(y, x.length); return out; };
  const indices = new Uint32Array(a.indices.length + b.indices.length), aEnds = ends(a), bEnds = ends(b);
  for (let part = 0, at = 0, i = 0, j = 0; part < 4; part++) {
    for (; i < aEnds[part]; i++) indices[at++] = a.indices[i];
    for (; j < bEnds[part]; j++) indices[at++] = b.indices[j] + count;
  }
  return {
    positions: cat(a.positions, b.positions),
    normals: cat(a.normals, b.normals),
    colors: cat(a.colors, b.colors),
    uvs: cat(a.uvs, b.uvs),
    ao: cat(a.ao, b.ao),
    indices,
    surfaceIndexCount: aEnds[0] + bEnds[0],
    drawnIndexCount: aEnds[1] + bEnds[1],
    glassFrom: aEnds[2] + bEnds[2],
  };
}

/** The corners of what glass turns up or down to a block, four a face, wound toward that block. */
function panesUnderBlocks(blocks: Uint8Array) {
  const out: number[] = [], layer = CHUNK_SIZE * CHUNK_SIZE, solid = (b: number | undefined) => b !== undefined && b !== 0 && b !== WATER && b !== GLASS;
  for (let i = blocks.indexOf(GLASS); i >= 0; i = blocks.indexOf(GLASS, i + 1)) {
    const y = Math.floor(i / layer), z = Math.floor((i % layer) / CHUNK_SIZE), x = i % CHUNK_SIZE;
    if (solid(blocks[i + layer])) out.push(x, y + 1, z, x, y + 1, z + 1, x + 1, y + 1, z + 1, x + 1, y + 1, z);
    if (solid(blocks[i - layer])) out.push(x, y, z, x + 1, y, z, x + 1, y, z + 1, x, y, z + 1);
  }
  return out;
}

/**
 * The cubes with their glass apart. Behind glass the other blocks show the face they turn to it, so they are meshed as if it were air; the glass is
 * what the whole mesh has of it, no face between two panes or on a wall. It goes last: solid, and drawn see-through (panes.ts) from `glassFrom` on.
 * Whoever reads a column from above (groundIndex.ts) would leave the block over a pane and be in the open: `under`, solid and not drawn, says there is glass.
 */
function withGlass(cubes: LandMesh, rest: LandMesh, under: number[]): LandMesh {
  const quads: number[] = [];
  for (let q = 0; q < cubes.indices.length / 6; q++) if (cubes.colors[q * 12] === GLASS) quads.push(q);
  /** Four corners a quad, in the mesher's own order. */
  const more = under.length / 3, of = (from: Float32Array, size: number) => { const out = new Float32Array((quads.length * 4 + more) * size); quads.forEach((q, i) => out.set(from.subarray(q * 4 * size, (q + 1) * 4 * size), i * 4 * size)); return out; };
  const hidden = more / 4 * 6, first = quads.length * 4, indices = new Uint32Array(hidden + quads.length * 6), positions = of(cubes.positions, 3);
  positions.set(under, first * 3);
  for (let c = 0, at = 0; c < more; c += 4) for (const k of [0, 1, 2, 0, 2, 3]) indices[at++] = first + c + k;
  quads.forEach((q, i) => { for (let k = 0; k < 6; k++) indices[hidden + i * 6 + k] = cubes.indices[q * 6 + k] - (q - i) * 4; });
  const glass = { positions, normals: of(cubes.normals, 3), colors: of(cubes.colors, 3), uvs: of(cubes.uvs, 2), ao: of(cubes.ao, 1), indices, surfaceIndexCount: 0, drawnIndexCount: 0, glassFrom: hidden };
  return mergeMeshes(rest, glass);
}

/** Whether a model stands over the block at a chunk-local cell, so that nothing need draw it. */
type Clothed = (x: number, y: number, z: number) => boolean;

/**
 * The cube mesh with its cave faces after the rest: a merged face with cave air before it and no air joined to the sky, by
 * the field just meshed (smoothMesher.ts sampleAir). A cube's foot, which stands in the ground and shows where the
 * surface dips, has ground before it and is no cave's. Faces of `clothed` blocks come last of all.
 */
function inOrder(cubes: LandMesh, clothed: Clothed | null): LandMesh {
  const { positions: p, normals: nrm, indices } = cubes;
  const surface: number[] = [], caves: number[] = [], under: number[] = [];
  for (let q = 0; q < indices.length; q += 6) {
    // The mesher's quad: four corners from vertex 4 * (q / 6), all in the face's plane.
    const v = (q / 6) * 12, nx = nrm[v], ny = nrm[v + 1], nz = nrm[v + 2];
    const lo = [0, 1, 2].map((c: number) => Math.min(p[v + c], p[v + 6 + c])), hi = [0, 1, 2].map((c: number) => Math.max(p[v + c], p[v + 6 + c]));
    // The cells before the face: along the normal, the one the plane bounds on the open side.
    const n = [nx, ny, nz];
    for (let c = 0; c < 3; c++) if (n[c] !== 0) { lo[c] = n[c] > 0 ? lo[c] : lo[c] - 1; hi[c] = lo[c] + 1; }
    if (clothed?.(lo[0] - nx, lo[1] - ny, lo[2] - nz) && clothed(hi[0] - 1 - nx, hi[1] - 1 - ny, hi[2] - 1 - nz)) { under.push(q); continue; }
    let cave = false, sky = false;
    for (let y = lo[1]; y < hi[1] && !sky; y++) {
      for (let z = lo[2]; z < hi[2] && !sky; z++) {
        for (let x = lo[0]; x < hi[0] && !sky; x++) {
          const air = sampleAir(x, y, z);
          sky = air === SKY;
          cave ||= air === CAVE;
        }
      }
    }
    (cave && !sky ? caves : surface).push(q);
  }
  if (caves.length + under.length === 0) return cubes;
  const out = new Uint32Array(indices.length);
  let at = 0;
  for (const q of [...surface, ...caves, ...under]) { out.set(indices.subarray(q, q + 6), at); at += 6; }
  return { ...cubes, indices: out, surfaceIndexCount: surface.length * 6, drawnIndexCount: (surface.length + caves.length) * 6 };
}

/**
 * The field in and round a cave with a mouth: its walls are drawn where its own rock ends (world/caves/shape.ts insideOf is a distance as the
 * field is), and not in steps of a cell. A cell that was dug or filled since reads as it did: a block set in the cave leaves its wall as it was, or
 * the chunk across a seam, which is not made again for it, would no longer meet this one.
 */
function hollowField(s: Float32Array, kind: Uint8Array, topY: Int16Array, height: number, hollowAt: (dx: number, dz: number) => Hollowed | undefined) {
  for (let sz = -1; sz <= 1; sz++) for (let sx = -1; sx <= 1; sx++) {
    const h = hollowAt(sx, sz);
    if (!h) continue;
    for (let z = Math.max(-APRON, sz * CHUNK_SIZE); z < Math.min(CHUNK_SIZE + APRON, (sz + 1) * CHUNK_SIZE); z++) {
      for (let x = Math.max(-APRON, sx * CHUNK_SIZE); x < Math.min(CHUNK_SIZE + APRON, (sx + 1) * CHUNK_SIZE); x++) {
        const c = columnIndex(x - sx * CHUNK_SIZE, z - sz * CHUNK_SIZE), top = topY[(z + APRON) * SPAN + (x + APRON)];
        for (let y = h.y0; y < Math.min(h.y1, height); y++) {
          const d = h.inside[(y - h.y0) * CHUNK_SIZE * CHUNK_SIZE + c], f = fieldIndex(x, y, z);
          if (kind[f] === SMOOTH ? d < 0 : y > top || (d >= 0 && s[f] === -1)) s[f] = Math.min(y > top || kind[f] === SMOOTH ? s[f] : 1, Math.max(-1, -d));
        }
      }
    }
  }
}

let cubeBuf: Uint8Array | null = null;

/**
 * The chunk's whole mesh with smooth ground: the cubes (generateMesh over cubeBlocks) and the ground (smoothMesh), in one
 * geometry, its cave triangles last. `field`, `kind` and `type` are the scratch it was made from, good until the next chunk's.
 */
export function meshSmoothChunk({ cx, cz, blocks, ground, biomeIds, columns, chunkAt, hollowAt, generateMesh, clothed = null }: Cells & {
  cx: number; cz: number; biomeIds?: Uint8Array | null; columns: Columns; chunkAt: (dx: number, dz: number) => Cells;
  hollowAt?: (dx: number, dz: number) => Hollowed | undefined; generateMesh: typeof Mesher; clothed?: Clothed | null;
}) {
  if (!cubeBuf || cubeBuf.length !== blocks.length) cubeBuf = new Uint8Array(blocks.length);
  const cubes = generateMesh(cx, cz, cubeBlocks(blocks, ground, cubeBuf), biomeIds), glazed = cubeBuf.includes(GLASS);
  const { kind, type, height } = fieldInputs(columns, chunkAt);
  const s = buildField({ kind, surface: columns.surface, topY: columns.topY, scale: columns.scale, out: fieldBuf, height });
  if (hollowAt) hollowField(s, kind, columns.topY, height, hollowAt);
  const surfaceMesh = smoothMesh(s, type, columns.biome, height, columns.topY);
  const whole = (blocks: LandMesh) => ({ mesh: { ...mergeMeshes(blocks, surfaceMesh), blockCorners: blocks.positions.length / 3 }, field: s, height, kind, type });
  if (!glazed) return whole(inOrder(cubes, clothed));
  const under = panesUnderBlocks(cubeBuf);
  for (let i = cubeBuf.indexOf(GLASS); i >= 0; i = cubeBuf.indexOf(GLASS, i + 1)) cubeBuf[i] = 0;
  return whole(withGlass(cubes, inOrder(generateMesh(cx, cz, cubeBuf, biomeIds), clothed), under));
}
