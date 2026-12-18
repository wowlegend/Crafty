// smoothChunk.js — one chunk's mesh with smooth ground (World W2 U2): which cells are natural ground, the field's inputs
// over the chunk and its apron, the cubes left once the ground is taken out, and the two meshes made one. Pure, so it is
// driven in tests; the terrain worker keeps the per-chunk state and calls in.
//
// NATURAL GROUND is a cell that still holds the terrain pass's own block: the worker keeps one bit a cell per chunk
// (`ground`, 8 KB), set where generation's last byte is the terrain pass's and is solid, cleared by every edit. A dungeon's
// stone wall, a trunk, the Hearth's cap, a dug cell, a placed block (even one matching the ground it fills) is not ground.
import { CHUNK_SIZE, CHUNK_HEIGHT, CHUNK_VOLUME, voxelIndex } from './chunkLayout.js';
import { APRON, SPAN, AIR, SMOOTH, CUBE, fieldIndex, buildField, smoothMesh, groundHeight, fieldScale } from './smoothMesher.js';
import { columnSurface, columnGround } from './columnSurface.js';
import { BIOME_ID } from './biomeTable.js';
import { bladeTransform } from '../game/grassVariation.js';

const WATER = 9;
const STONE = 3;

/** Bytes of a chunk's ground mask: one bit a cell. */
export const GROUND_BYTES = CHUNK_VOLUME >> 3;

/** Whether cell `i` is natural ground. */
export const isGround = (ground, i) => (ground[i >> 3] >> (i & 7)) & 1;

/** Clear cell `i`: an edit took it from the ground. */
export function clearGround(ground, i) {
  ground[i >> 3] &= ~(1 << (i & 7));
}

/**
 * The chunk's ground mask: set where the finished chunk still holds `terrainPass`'s byte and it is solid (not air, not
 * water). A stamp clears its cells in `terrainPass` first, so a wall that matches the rock it replaced is not ground.
 */
export function groundMask(blocks, terrainPass) {
  const out = new Uint8Array(GROUND_BYTES);
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b === terrainPass[i] && b !== 0 && b !== WATER) out[i >> 3] |= 1 << (i & 7);
  }
  return out;
}

/**
 * Every apron column's surface, for the field and for a neighbour not yet built: index (z + APRON) * SPAN + (x + APRON).
 * `surface` is the continuous ground height H the smooth surface passes through (the column's ground + 0.5, cells being
 * centred at y + 0.5), `topY` the natural top cell, `top` and `second` its blocks, `biome` its id.
 */
export function chunkColumns(noise2D, cx, cz) {
  const n = SPAN * SPAN;
  const out = {
    surface: new Float32Array(n), topY: new Int16Array(n), biome: new Uint8Array(n), top: new Uint8Array(n), second: new Uint8Array(n),
    scale: new Float32Array(n),
  };
  // The field's scale is the ground's slope at a column, from its neighbours on each side; the apron's rim has its
  // outer neighbour one column further out, so the ground is read on a ring one wider than the apron.
  const W = SPAN + 2;
  const ground = new Float32Array(W * W);
  for (let z = -APRON - 1; z < CHUNK_SIZE + APRON + 1; z++) {
    for (let x = -APRON - 1; x < CHUNK_SIZE + APRON + 1; x++) {
      const rim = x < -APRON || z < -APRON || x >= CHUNK_SIZE + APRON || z >= CHUNK_SIZE + APRON;
      const col = rim ? columnGround(noise2D, cx * CHUNK_SIZE + x, cz * CHUNK_SIZE + z) : columnSurface(noise2D, cx * CHUNK_SIZE + x, cz * CHUNK_SIZE + z);
      ground[(z + APRON + 1) * W + (x + APRON + 1)] = col.groundY;
      if (rim) continue;
      const c = (z + APRON) * SPAN + (x + APRON);
      out.surface[c] = col.groundY + 0.5;
      out.topY[c] = col.surfaceY;
      out.biome[c] = BIOME_ID[col.biome.name] ?? 0;
      out.top[c] = col.surfaceBlock;
      out.second[c] = col.secondaryBlock;
    }
  }
  for (let z = 0; z < SPAN; z++) {
    for (let x = 0; x < SPAN; x++) {
      const g = (z + 1) * W + (x + 1);
      out.scale[z * SPAN + x] = fieldScale(ground[g], ground[g - 1], ground[g + 1], ground[g - W], ground[g + W]);
    }
  }
  return out;
}

/** Which neighbour chunk (-1, 0 or 1 along an axis) holds apron coordinate `a`. */
const sideOf = (a) => (a < 0 ? -1 : a >= CHUNK_SIZE ? 1 : 0);

/** The 3x3 slot of neighbour (dx, dz), the chunk itself at 4. */
export const slotOf = (dx, dz) => (dz + 1) * 3 + (dx + 1);

let kindBuf = new Uint8Array(SPAN * SPAN * CHUNK_HEIGHT);
let typeBuf = new Uint8Array(SPAN * SPAN * CHUNK_HEIGHT);
let fieldBuf = new Float32Array(SPAN * SPAN * CHUNK_HEIGHT);

/**
 * The field's inputs over the chunk and its apron. `chunkAt(dx, dz)` answers { blocks, ground } for the chunk or a
 * neighbour, or null for a neighbour not built, whose apron columns are then read as generation would leave them (the
 * worker builds every neighbour's blocks before it meshes, so that is a fallback, not the path).
 *
 * @returns {{kind: Uint8Array, type: Uint8Array, height: number, synthetic: number}} `height` bounds the field (no
 *   ground lies above the highest natural top), `synthetic` has bit slotOf(dx, dz) set for each neighbour read that way.
 */
export function fieldInputs(columns, chunkAt) {
  let maxTop = 0;
  for (let c = 0; c < SPAN * SPAN; c++) if (columns.topY[c] > maxTop) maxTop = columns.topY[c];
  const height = Math.min(CHUNK_HEIGHT, maxTop + 3);
  const kind = kindBuf, type = typeBuf;
  const sources = new Array(9);
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) sources[slotOf(dx, dz)] = chunkAt(dx, dz);
  let synthetic = 0;
  for (let z = -APRON; z < CHUNK_SIZE + APRON; z++) {
    for (let x = -APRON; x < CHUNK_SIZE + APRON; x++) {
      const sx = sideOf(x), sz = sideOf(z);
      const slot = slotOf(sx, sz);
      const src = sources[slot];
      const c = (z + APRON) * SPAN + (x + APRON);
      if (src) {
        const lx = x - sx * CHUNK_SIZE, lz = z - sz * CHUNK_SIZE;
        const { blocks, ground } = src;
        for (let y = 0; y < height; y++) {
          const i = voxelIndex(lx, y, lz), f = fieldIndex(x, y, z);
          const b = blocks[i];
          kind[f] = isGround(ground, i) ? SMOOTH : b !== 0 && b !== WATER ? CUBE : AIR;
          type[f] = b;
        }
      } else {
        synthetic |= 1 << slot;
        const top = columns.topY[c];
        for (let y = 0; y < height; y++) {
          const f = fieldIndex(x, y, z);
          const ground = y <= top;
          kind[f] = ground ? SMOOTH : AIR;
          type[f] = !ground ? 0 : y === top ? columns.top[c] : y >= top - 3 ? columns.second[c] : STONE;
        }
      }
    }
  }
  return { kind, type, height, synthetic };
}

/**
 * The blocks the cube mesher draws: every natural ground cell is air, and the ground cell under a cube takes the cube's
 * block, its foot. The smooth surface runs between half a cell below and half a cell above a cube's base, so without the
 * foot a trunk or a placed block on a dip would stand on a gap; with it, the cube's sides reach a cell into the ground.
 */
export function cubeBlocks(blocks, ground, out) {
  out.set(blocks);
  for (let i = 0; i < blocks.length; i++) if (isGround(ground, i)) out[i] = 0;
  const below = voxelIndex(0, 1, 0);
  for (let i = below; i < blocks.length; i++) {
    const b = blocks[i];
    if (b !== 0 && b !== WATER && !isGround(ground, i) && isGround(ground, i - below)) out[i - below] = b;
  }
  return out;
}

/** Two meshes as one geometry: `b`'s indices move past `a`'s vertices. */
export function mergeMeshes(a, b) {
  const count = a.positions.length / 3;
  const cat = (x, y) => { const out = new x.constructor(x.length + y.length); out.set(x); out.set(y, x.length); return out; };
  const indices = new Uint32Array(a.indices.length + b.indices.length);
  indices.set(a.indices);
  for (let i = 0; i < b.indices.length; i++) indices[a.indices.length + i] = b.indices[i] + count;
  return {
    positions: cat(a.positions, b.positions),
    normals: cat(a.normals, b.normals),
    colors: cat(a.colors, b.colors),
    uvs: cat(a.uvs, b.uvs),
    ao: cat(a.ao, b.ao),
    indices,
  };
}

let cubeBuf = null;

/**
 * The chunk's whole mesh with smooth ground: the cubes (generateMesh over cubeBlocks) and the ground (smoothMesh), in one
 * geometry. `synthetic` says which neighbours were read as unbuilt (fieldInputs).
 */
export function meshSmoothChunk({ cx, cz, blocks, ground, biomeIds, columns, chunkAt, generateMesh }) {
  if (!cubeBuf || cubeBuf.length !== blocks.length) cubeBuf = new Uint8Array(blocks.length);
  const cubes = generateMesh(cx, cz, cubeBlocks(blocks, ground, cubeBuf), biomeIds);
  const { kind, type, height, synthetic } = fieldInputs(columns, chunkAt);
  const s = buildField({ kind, surface: columns.surface, topY: columns.topY, scale: columns.scale, out: fieldBuf, height });
  const surfaceMesh = smoothMesh(s, type, columns.biome, height);
  return { mesh: mergeMeshes(cubes, surfaceMesh), synthetic };
}

/** Whether in-chunk column (x, z) still holds its natural top cell as ground: not dug, not stamped over with stone. */
export function topKept(columns, ground, x, z) {
  return isGround(ground, voxelIndex(x, columns.topY[(z + APRON) * SPAN + (x + APRON)], z));
}

/** Whether in-chunk column (x, z) is as generation left it: its natural top cell is still ground and nothing stands on it. */
function natural(columns, blocks, ground, x, z) {
  const top = columns.topY[(z + APRON) * SPAN + (x + APRON)];
  return topKept(columns, ground, x, z) && (top + 1 >= CHUNK_HEIGHT || blocks[voxelIndex(x, top + 1, z)] === 0);
}

/**
 * The wind-grass blades (grassField.grassTops, [x, y, z, biome] in world coordinates) stood on the smooth ground. A blade
 * is drawn at its corner plus a hashed offset of under half a cell (grassVariation.bladeTransform), so its foot lies among
 * the four column centres around that corner; the surface there is their heights blended by distance, which is where
 * surface nets puts it to within a few centimetres on generated ground. A blade with an edited column among those four
 * is left out: its ground is a hollow or a hump the blend does not know. So is one with a column beside them whose top
 * cell is no longer ground (dug, or the Hearth's stone stamped over it): a dug cell is air, and the surface bends down
 * to meet it, a third of a metre under the blend; the stone's top stands over the blend, and a blade there would stand in
 * it. `topKeptOutside(x, z)` answers that for a chunk-local column
 * beyond this chunk, true when it is not known.
 */
export function liftBlades(blades, { columns, blocks, ground, originX, originZ, topKeptOutside = () => true }) {
  const out = [];
  for (const blade of blades) {
    const [wx, , wz, biome] = blade;
    const x = wx - originX, z = wz - originZ;
    let edited = false;
    for (let dz = -2; dz <= 1 && !edited; dz++) {
      for (let dx = -2; dx <= 1; dx++) {
        const cx = x + dx, cz = z + dz;
        const own = dx >= -1 && dx <= 0 && dz >= -1 && dz <= 0;
        const inside = cx >= 0 && cx < CHUNK_SIZE && cz >= 0 && cz < CHUNK_SIZE;
        const sound = !inside ? topKeptOutside(cx, cz) : own ? natural(columns, blocks, ground, cx, cz) : topKept(columns, ground, cx, cz);
        if (!sound) { edited = true; break; }
      }
    }
    if (edited) continue;
    const { px, pz } = bladeTransform(wx, 0, wz);
    // Centres of columns x - 1 and x are at x - 0.5 and x + 0.5; the offset keeps the foot strictly between them.
    const u = px - wx + 0.5, v = pz - wz + 0.5;
    const h = (cx, cz) => { const c = (cz + APRON) * SPAN + (cx + APRON); return groundHeight(columns.surface[c], columns.topY[c]); };
    const y = (1 - v) * ((1 - u) * h(x - 1, z - 1) + u * h(x, z - 1)) + v * ((1 - u) * h(x - 1, z) + u * h(x, z));
    out.push([wx, y, wz, biome]);
  }
  return out;
}
