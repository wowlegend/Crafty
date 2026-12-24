// groundIndex.js — the floors and the top of every ground column, read off the chunks' own triangles with no physics ray.
// Terrain.jsx registers its floorAt, topAt and rev as the store's getMobFloor, getMobGroundLevel and getGroundRev.
//
// Everything a mob can stand on is a chunk's mesh, its trees' collider shape or a placed cell waiting for its chunk to
// re-mesh, and the main thread holds all three as plain arrays: a vertical line through them is a handful of 2D
// point-in-triangle tests, where a Rapier cast walks every collider's tree across the wasm border, once for each face. An
// aggro mob asks for 81 columns fifteen times a second, always at their centres (game/localPath.js cellCentre), so a
// centre's faces are also kept until something over that column changes.
//
// WHAT CHANGES A COLUMN, and nothing else does:
//  - its chunk's mesh lands, is replaced or goes (setChunk, dropChunk: world/land.js, with the trimesh);
//  - a cell is placed, or its stand-in retires (addCell, removeCell: world/placedCellColliders.js, with the cuboid).
// So this and the colliders the player stands on hold the same ground at the same moment. A column no chunk covers has no
// faces, which the callers read as "no data", as they read a cast that met nothing.
//
// A BUILDING IS A WALL AND NOT GROUND (setWalls): to a body beside it floorAt answers Infinity in its columns, so a monster
// walks round it and none spawns there. A body in a cellar under it, a point that asks for no headroom (a drop, an orb) and
// topAt still find the land there (world/structureColliders.js).
//
// A CHUNK'S SMOOTH GROUND REACHES HALF A CELL PAST IT, and stops as far short of its other side: its quads are those of the
// sample edges that start in it, each quad's corners in the four cells round its edge (world/smoothMesher.js). So a point in
// an outer column reads the neighbour's mesh too. A column's centre never does: the four corners of the quad on its own
// vertical edge lie one in each quarter round it, and every other quad stops at it. So a neighbour changes no kept answer.
import { CHUNK_SIZE, CHUNK_HEIGHT, CHUNK_AREA, chunkOf, columnIndex } from './chunkLayout.ts';
import { columnFaces, floorInColumn, reachesFloor } from '../game/mobFloor.ts';

/** A chunk's columns and one more on each side, for the triangles that reach past it. */
const SPAN = CHUNK_SIZE + 2;
/** Nothing above this is looked at: the top of the world. */
const SKY = 255;
/** A floor is first looked for this far under the feet, metres: a mover, a leg or a drop is nearly always this near it. */
const FIRST_LOOK = 3;
/** Asked for (x, z), a column is read here, off the seam between cells: a caller may hand a whole number. */
export const OFF_SEAM = 0.1;
/** A point this far outside an edge, in metres times the edge's length, is on it: the two chunks of a seam hold its vertices rounded apart. */
const ON_EDGE = 1e-5;

/**
 * A chunk's or a column's key: small enough for the engine to keep as a plain integer, which a crowd's look-ups are
 * measured by. Two share one only 32768 apart on an axis, and what is loaded at one time lies round one player.
 */
const keyOf = (x: number, z: number) => ((x & 0x7fff) << 15) | (z & 0x7fff);

/** Whether a point this far into its column is its centre: a whole number, 0.4 and OFF_SEAM do not always sum to it exactly. */
const isCentre = (f: number) => Math.abs(f - 0.5) < 1e-6;

/** The bins, 0 the column at -1, that a triangle's range of x or z from `lo` or up to `hi` reaches. */
const binLo = (lo: number) => Math.max(0, Math.floor(lo - ON_EDGE) + 1);
const binHi = (hi: number) => Math.min(SPAN - 1, Math.floor(hi + ON_EDGE) + 1);

// One triangle's bins and height while a mesh is binned, five numbers each; kept between meshes and grown to the largest.
let boxes = new Int16Array(0);

/** A collider's triangles, in chunk-local metres, wound toward the air. */
interface Triangles { positions: Float32Array; indices: ArrayLike<number> }
/**
 * The mesh's triangles by column: `at[c]` to `at[c + 1]` are column c's in `tri`, each the place of its first corner in the
 * mesh's `indices`, with `hi` a whole height it does not rise over; the highest first, so a question can stop at the height
 * it needs. A triangle standing on edge, a wall, is left out: a vertical line runs along it and never through it.
 */
function binTriangles({ positions: p, indices: ix }: Triangles) {
  const n = ix.length / 3;
  if (boxes.length < n * 5) boxes = new Int16Array(n * 5);
  const at = new Uint32Array(SPAN * SPAN + 1);
  const byHeight = new Uint32Array(CHUNK_HEIGHT + 2); // [h] to [h + 1]: the triangles of height CHUNK_HEIGHT - h
  for (let t = 0, o = 0; t < n * 3; t += 3, o += 5) {
    const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3;
    const ax = p[a], az = p[a + 2], bx = p[b], bz = p[b + 2], cx = p[c], cz = p[c + 2];
    if (Math.abs((bz - az) * (cx - ax) - (bx - ax) * (cz - az)) < 1e-12) { boxes[o] = -1; continue; }
    const x0 = (boxes[o] = binLo(Math.min(ax, bx, cx))), x1 = (boxes[o + 1] = binHi(Math.max(ax, bx, cx)));
    const z0 = (boxes[o + 2] = binLo(Math.min(az, bz, cz))), z1 = (boxes[o + 3] = binHi(Math.max(az, bz, cz)));
    const h = (boxes[o + 4] = Math.min(CHUNK_HEIGHT, Math.max(0, Math.ceil(Math.max(p[a + 1], p[b + 1], p[c + 1])))));
    byHeight[CHUNK_HEIGHT - h + 1]++;
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) at[z * SPAN + x + 1]++;
  }
  for (let h = 0; h <= CHUNK_HEIGHT; h++) byHeight[h + 1] += byHeight[h];
  for (let i = 0; i < SPAN * SPAN; i++) at[i + 1] += at[i];
  const order = new Uint32Array(byHeight[CHUNK_HEIGHT + 1]);
  for (let k = 0; k < n; k++) if (boxes[k * 5] >= 0) order[byHeight[CHUNK_HEIGHT - boxes[k * 5 + 4]]++] = k;
  const tri = new Uint32Array(at[SPAN * SPAN]), hi = new Uint16Array(tri.length), next = at.slice();
  for (const k of order) {
    const o = k * 5;
    for (let z = boxes[o + 2]; z <= boxes[o + 3]; z++) {
      for (let x = boxes[o]; x <= boxes[o + 1]; x++) {
        const i = next[z * SPAN + x]++;
        tri[i] = k * 3;
        hi[i] = boxes[o + 4];
      }
    }
  }
  return { positions: p, indices: ix, at, tri, hi };
}

/** Whose crossing it is (game/mobFloor.ts columnFaces): the land's, what grows on it, or a placed cell's. They stand in one another. */
const LAND = 1, GROWN = 2, PLACED = 4;

/** How far over a building's wall the question where a walker could stand may still come from, metres. */
const ASKED_FROM_ABOVE_M = 2.5;

export function createGroundIndex() {
  const chunks = new Map<number, { meshes: Triangles[]; /** How many of them are the land, first; the rest is what grows on it. */ land: number; bins: ReturnType<typeof binTriangles>[] | null; centres: (number[] | null)[] }>();
  /** The y of each placed cell over a column. */
  const cells = new Map<number, number[]>();
  /** The columns a building stands in, a wall to feet between `wallFoot` and `wallTop`. */
  let walls = new Set<number>(), wallFoot = 0, wallTop = 0;

  // One column's crossings, the highest first; scratch, so a question allocates nothing. None under `cut` is taken.
  const ys: number[] = [], entering: boolean[] = [], of: number[] = [], faces: number[] = [];
  let count = 0, cut = -Infinity, topOnly = false, landOnly = false;
  let changes = 0;

  function cross(y: number, enters: boolean, whose: number) {
    if (y > SKY || y < cut) return;
    let i = count++;
    for (; i > 0 && ys[i - 1] < y; i--) { ys[i] = ys[i - 1]; entering[i] = entering[i - 1]; of[i] = of[i - 1]; }
    ys[i] = y;
    entering[i] = enters;
    of[i] = whose;
    if (topOnly) cut = ys[0];
  }

  /** The crossings of chunk (cx, cz)'s triangles with the vertical through its local point (lx, lz). */
  function crossChunk(cx: number, cz: number, lx: number, lz: number) {
    const chunk = chunks.get(keyOf(cx, cz));
    if (!chunk) return;
    // Built by the first question about the chunk, not by its landing: most chunks are never asked about.
    chunk.bins ??= chunk.meshes.map(binTriangles);
    const bin = (Math.floor(lz) + 1) * SPAN + Math.floor(lx) + 1;
    for (let m = 0; m < (landOnly ? chunk.land : chunk.bins.length); m++) {
      const { positions: p, indices: ix, at, tri, hi } = chunk.bins[m];
      for (let i = at[bin], end = at[bin + 1]; i < end && hi[i] >= cut; i++) {
        const t = tri[i];
        const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3;
        const ax = p[a] - lx, az = p[a + 2] - lz, bx = p[b] - lx, bz = p[b + 2] - lz, qx = p[c] - lx, qz = p[c + 2] - lz;
        // Each corner's weight is the area across from it; all three share the triangle's sign, which is the way it faces.
        const wa = bz * qx - bx * qz, wb = qz * ax - qx * az, wc = az * bx - ax * bz;
        const area = wa + wb + wc;
        if (area > 0 ? wa < -ON_EDGE || wb < -ON_EDGE || wc < -ON_EDGE : wa > ON_EDGE || wb > ON_EDGE || wc > ON_EDGE) continue;
        // Its height is read ON the triangle: over the edge a steep one's plane ran 0.2 mm off its neighbour's, the pair came in the wrong order, and a
        // cave's guard fell 30 m through the rock there.
        const up = area > 0, ka = up === wa > 0 ? wa : 0, kb = up === wb > 0 ? wb : 0, kc = up === wc > 0 ? wc : 0;
        cross((ka * p[a + 1] + kb * p[b + 1] + kc * p[c + 1]) / (ka + kb + kc), up, m < chunk.land ? LAND : GROWN);
      }
    }
  }

  /** Whether the land at a point of chunk (cx, cz) has come, with its neighbour's (sx, sz) where the point lies in the half cell they share. Read too
   *  soon, the rim of what is loaded had its caves' floors and no land over them: a monster made there was set down on one, and the rock closed round it. */
  function whole(cx: number, cz: number, sx: number, sz: number) {
    return chunks.has(keyOf(cx, cz)) && (!sx || chunks.has(keyOf(cx + sx, cz))) && (!sz || chunks.has(keyOf(cx, cz + sz)))
      && (!(sx && sz) || chunks.has(keyOf(cx + sx, cz + sz)));
  }

  function crossCells(px: number, pz: number) {
    const placed = cells.size ? cells.get(keyOf(Math.floor(px), Math.floor(pz))) : undefined;
    if (placed) for (const y of placed) { cross(y + 1, true, PLACED); cross(y, false, PLACED); }
  }

  /** The crossings over world (px, pz) from the sky down to `from`, into the scratch; for `top`, only that the first is right. */
  function crossings(px: number, pz: number, from: number, top = false) {
    count = 0;
    cut = from;
    topOnly = top;
    const cx = chunkOf(px), cz = chunkOf(pz);
    const lx = px - cx * CHUNK_SIZE, lz = pz - cz * CHUNK_SIZE;
    const sx = lx < 1 ? -1 : lx >= CHUNK_SIZE - 1 ? 1 : 0, sz = lz < 1 ? -1 : lz >= CHUNK_SIZE - 1 ? 1 : 0;
    if (whole(cx, cz, lx < 0.5 ? -1 : lx > CHUNK_SIZE - 0.5 ? 1 : 0, lz < 0.5 ? -1 : lz > CHUNK_SIZE - 0.5 ? 1 : 0)) {
      crossChunk(cx, cz, lx, lz);
      if (sx) crossChunk(cx + sx, cz, lx - sx * CHUNK_SIZE, lz);
      if (sz) crossChunk(cx, cz + sz, lx, lz - sz * CHUNK_SIZE);
      if (sx && sz) crossChunk(cx + sx, cz + sz, lx - sx * CHUNK_SIZE, lz - sz * CHUNK_SIZE);
    }
    crossCells(px, pz);
  }

  /** The faces of the column at world (px, pz) that the floor under `feet` can hang on. Read them before the next question. */
  function facesAt(px: number, pz: number, feet: number) {
    const x = Math.floor(px), z = Math.floor(pz);
    if (isCentre(px - x) && isCentre(pz - z)) {
      const cx = chunkOf(x), cz = chunkOf(z);
      const chunk = chunks.get(keyOf(cx, cz));
      if (chunk) {
        const lx = x - cx * CHUNK_SIZE, lz = z - cz * CHUNK_SIZE;
        const kept = chunk.centres[columnIndex(lx, lz)];
        if (kept) return kept;
        count = 0;
        cut = -Infinity;
        topOnly = false;
        crossChunk(cx, cz, lx + 0.5, lz + 0.5);
        crossCells(x, z);
        return (chunk.centres[columnIndex(lx, lz)] = columnFaces(ys, entering, count, [], of));
      }
    }
    crossings(px, pz, feet - FIRST_LOOK);
    if (reachesFloor(columnFaces(ys, entering, count, faces, of), feet)) return faces;
    crossings(px, pz, -Infinity);
    return columnFaces(ys, entering, count, faces, of);
  }

  /** A cell came or went over the column. */
  function forgetColumn(x: number, z: number) {
    changes++;
    const cx = chunkOf(x), cz = chunkOf(z);
    const chunk = chunks.get(keyOf(cx, cz));
    if (chunk) chunk.centres[columnIndex(x - cx * CHUNK_SIZE, z - cz * CHUNK_SIZE)] = null;
  }

  return {
    /** The columns [[x, z]] that buildings stand in, walls to feet between the heights `foot` and `top`; replaces the last. */
    setWalls(columns: readonly (readonly [x: number, z: number])[], foot: number, top: number) {
      walls = new Set(columns.map(([x, z]) => keyOf(x, z)));
      changes++;
      wallFoot = foot;
      wallTop = top;
    },
    /**
     * Chunk (cx, cz)'s ground is now `meshData`'s: the arrays its trimeshes are made from (`treeShape` the trees'), in
     * chunk-local metres, wound toward the air. They are kept, not copied. An empty mesh is a chunk with no ground.
     */
    setChunk(cx: number, cz: number, meshData: (Triangles & { treeShape?: Triangles | null }) | null | undefined) {
      const meshes = [meshData, meshData?.treeShape].filter((m): m is Triangles => !!(m?.positions && m.indices));
      changes++;
      chunks.set(keyOf(cx, cz), { meshes, land: meshes[0] === meshData ? 1 : 0, bins: null, centres: new Array(CHUNK_AREA).fill(null) });
    },
    /** The chunk unloaded. */
    dropChunk(cx: number, cz: number) {
      if (chunks.delete(keyOf(cx, cz))) changes++;
    },
    /** The placed cell at world (x, y, z) is solid from now. */
    addCell(x: number, y: number, z: number) {
      const key = keyOf(x, z);
      const column = cells.get(key);
      if (column) column.push(y);
      else cells.set(key, [y]);
      forgetColumn(x, z);
    },
    /** Its stand-in is gone: the chunk's mesh holds it, or it went with the chunk. */
    removeCell(x: number, y: number, z: number) {
      const key = keyOf(x, z);
      const column = cells.get(key);
      const i = column ? column.indexOf(y) : -1;
      if (!column || i < 0) return;
      column.splice(i, 1);
      if (!column.length) cells.delete(key);
      forgetColumn(x, z);
    },
    /**
     * (x, z, feet, clearance?, reach?) -> the floor under a mover at those feet | Infinity (the column is a wall to it) |
     * null (no data). `clearance` and `reach` default to a mob's (game/mobFloor.js floorInColumn).
     */
    floorAt(x: number, z: number, feet: number, clearance?: number, reach?: number) {
      const px = x + OFF_SEAM, pz = z + OFF_SEAM;
      // A blow (no headroom, no reach: combat/blowPath.ts) meets the wall as high as it stands. Whoever walks is asked from
      // over their head too (game/chaseField.ts LOOK_FROM), and a house is no way through from there either.
      const blow = clearance === 0 && reach === 0;
      if ((clearance !== 0 || blow) && feet > wallFoot && feet < (blow ? wallTop : wallTop + ASKED_FROM_ABOVE_M) && walls.has(keyOf(Math.floor(px), Math.floor(pz)))) return Infinity;
      return floorInColumn(facesAt(px, pz, feet), feet, clearance, reach);
    },
    /** A number that goes up whenever any of this ground changes: what was worked out from it at the same number still holds. */
    rev: () => changes,
    /** (x, z) -> the height of the first ground down from the sky | null (no data); with `land`, through whatever grows there. */
    topAt(x: number, z: number, land = false) {
      landOnly = land;
      crossings(x + OFF_SEAM, z + OFF_SEAM, -Infinity, true);
      landOnly = false;
      return count ? ys[0] : null;
    },
  };
}
