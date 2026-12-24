// A small land of blocks with the places a body gets stuck in, and how far a capsule reaches into it.
import { CHUNK_HEIGHT, CHUNK_SIZE, chunkOf, voxelIndex } from '../../src/world/chunkLayout.js';
import { DEEP_FLOOR, SEA_LEVEL } from '../../src/world/oceanProfile.js';
import { steadyEye } from '../../src/combat/swingOrigin.js';

export const AIR = 0;
const STONE = 3, SAND = 4, WATER = 9;
/** The land's top face. */
export const LAND_TOP = 30;
export const DEEP_SEABED = DEEP_FLOOR;
/** A chamber in the rock under the field, its floor at 2 and its ceiling at 5. */
export const FIELD_CAVE = { x: [-15, -2], z: [16, 29], floor: 2, ceiling: 5 };

/** From x 6 a shore steps down to a seabed at 22, and from x 24 the deep. South of z -6 a cliff stands six blocks over the land. */
function columnTop(x, z) {
  if (x >= 24) return DEEP_SEABED;
  if (x >= 6) return Math.max(22, LAND_TOP - Math.ceil((x - 5) / 2));
  if (z <= -6 && x >= -14 && x <= 2) return 36;
  return LAND_TOP;
}
export function genCell(x, y, z) {
  if (y === 32 && x >= -14 && x <= -7 && z >= 6 && z <= 12) return STONE; // a slab over open land, two metres of headroom
  if ((x === -6 || x === -5) && z >= -14 && z <= -6 && (y === 30 || y === 31)) return AIR; // a tunnel two wide and two high into the cliff
  const cave = FIELD_CAVE;
  if (x >= cave.x[0] && x <= cave.x[1] && z >= cave.z[0] && z <= cave.z[1] && y >= cave.floor && y < cave.ceiling) return AIR;
  const top = columnTop(x, z);
  if (y < top) return y >= top - 3 ? SAND : STONE;
  return y <= SEA_LEVEL ? WATER : AIR;
}

/** Whether the cell is solid in `chunks`, a Map of "cx_cz" to voxels. */
export function solidAt(chunks, x, y, z) {
  const cx = chunkOf(x), cz = chunkOf(z), voxels = chunks.get(`${cx}_${cz}`);
  if (!voxels || y < 0 || y >= CHUNK_HEIGHT) return false;
  const cell = voxels[voxelIndex(x - cx * CHUNK_SIZE, y, z - cz * CHUNK_SIZE)];
  return cell !== AIR && cell !== WATER;
}

/** The deepest the body's capsule reaches into any solid cell, and which. */
export function deepestSolid(chunks, body) {
  const t = body.translation(), c = body.collider(0), hh = c.halfHeight(), r = c.radius();
  let worst = { depth: 0, cell: null };
  for (let x = Math.floor(t.x - r); x <= Math.floor(t.x + r); x++)
    for (let y = Math.floor(t.y - hh - r); y <= Math.floor(t.y + hh + r); y++)
      for (let z = Math.floor(t.z - r); z <= Math.floor(t.z + r); z++) {
        if (!solidAt(chunks, x, y, z)) continue;
        const dx = Math.max(x - t.x, 0, t.x - (x + 1)), dy = Math.max(y - (t.y + hh), 0, (t.y - hh) - (y + 1)), dz = Math.max(z - t.z, 0, t.z - (z + 1));
        const depth = r - Math.hypot(dx, dy, dz);
        if (depth > worst.depth) worst = { depth, cell: [x, y, z] };
      }
  return worst;
}

export const eyeCell = (body) => { const e = steadyEye(body.translation(), {}); return [Math.floor(e.x), Math.floor(e.y), Math.floor(e.z)]; };
