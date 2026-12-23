// groundDrape.ts: how a mark is laid on uneven ground. The dragon's decals (render/dragonTelegraphs.js) and the monsters'
// (systems/MobHazardSystem.tsx) lie by the same two numbers, and a hazard's own rule for what ground is in it reads them too.
import type { FloorAt } from '../game/mobFloor.ts';
import type { Flat, Point } from '../types/place.ts';

type Sheet = Float32Array;

/** How far above the ground a decal is drawn: over the grass, which hid it. */
export const DECAL_LIFT = 0.32;
/** How far the ground may rise or fall between two drape samples beyond the samples' own spacing (two blocks and a
 *  little): a step inside a mark reads red on its top, while a canopy or a cliff top over it is a jump past this and
 *  leaves that point at the last ground walked. A slope of any length is followed, since each sample is held to the one
 *  before it toward the centre, not to the centre's height. */
export const DRAPE_STEP = 2.2;

/** A mark's sheet: columns round a ring or along a lane, by rows from its middle out. The last row of a ring, and the first
 *  and last of a lane, stand up from its rim: a low wall of light, which is what an eye near the ground sees of it. */
export const SHEET = Object.freeze({ cols: 57, rows: 12 });
export const SHEET_VERTS = SHEET.cols * SHEET.rows;

/** The triangles of `sheets` sheets, one behind another in one buffer. */
export function sheetIndex(sheets: number) {
  const out = new Uint32Array(sheets * (SHEET.cols - 1) * (SHEET.rows - 1) * 6);
  let k = 0;
  for (let s = 0; s < sheets; s++) {
    for (let i = 0; i < SHEET.cols - 1; i++) {
      for (let j = 0; j < SHEET.rows - 1; j++) {
        const a = s * SHEET_VERTS + i * SHEET.rows + j, b = a + SHEET.rows;
        out[k++] = a; out[k++] = a + 1; out[k++] = b;
        out[k++] = b; out[k++] = a + 1; out[k++] = b + 1;
      }
    }
  }
  return out;
}

/** The most a sheet climbs at a step: a placed block, not a trunk or a cactus, whose foot it passes under instead. */
const CLIMB = 1.05;
const held = (ground: number | null, last: number, spacing: number) => (typeof ground === 'number' && Number.isFinite(ground) && ground - last <= spacing + CLIMB && last - ground <= spacing + DRAPE_STEP ? ground : last);
const put = (pos: Sheet, cell: Sheet, v: number, x: number, y: number, z: number, a: number, b: number, up: number) => {
  pos[v * 3] = x; pos[v * 3 + 1] = y + DECAL_LIFT; pos[v * 3 + 2] = z;
  cell[v * 4] = a; cell[v * 4 + 1] = b; cell[v * 4 + 2] = up;
};

/**
 * Lay sheet `s` as a disc of radius `r` about (x, z), whose ground is `y`. Without `floorAt` it lies flat.
 * Positions are the world's; a cell is (metres east, metres south, standing up) from the middle.
 */
export function layDisc(pos: Sheet, cell: Sheet, s: number, { x, y, z, r }: Point & { r: number }, floorAt: FloorAt | null) {
  const base = s * SHEET_VERTS, rings = SHEET.rows - 2;
  for (let i = 0; i < SHEET.cols - 1; i++) {
    const a = (i / (SHEET.cols - 1)) * Math.PI * 2, c = Math.cos(a), n = Math.sin(a);
    let h = y;
    for (let j = 0; j <= rings; j++) {
      const d = (r * j) / rings;
      if (j > 0 && floorAt) h = held(floorAt(x + c * d, z + n * d, h), h, r / rings);
      put(pos, cell, base + i * SHEET.rows + j, x + c * d, h, z + n * d, c * d, n * d, 0);
    }
    put(pos, cell, base + i * SHEET.rows + rings + 1, x + c * r, h, z + n * r, c * r, n * r, 1);
  }
  const last = base + (SHEET.cols - 1) * SHEET.rows; // the seam: the first column again
  pos.copyWithin(last * 3, base * 3, (base + SHEET.rows) * 3);
  cell.copyWithin(last * 4, base * 4, (base + SHEET.rows) * 4);
}

/**
 * Lay sheet `s` as a lane `r` to each side of the way from (fx, fz) to (x, z). A cell is (metres along, metres to the right
 * of the way, standing up).
 */
export function layLane(pos: Sheet, cell: Sheet, s: number, { x, z, fx, fy, fz, r }: Flat & { fx: number; fy: number; fz: number; r: number }, floorAt: FloorAt | null) {
  const base = s * SHEET_VERTS, inner = SHEET.rows - 3, mid = inner >> 1;
  const len = Math.hypot(x - fx, z - fz) || 1e-3, ux = (x - fx) / len, uz = (z - fz) / len;
  let way = fy;
  for (let i = 0; i < SHEET.cols; i++) {
    const along = (len * i) / (SHEET.cols - 1), cx = fx + ux * along, cz = fz + uz * along;
    if (floorAt) way = held(floorAt(cx, cz, way + (i === 0 ? 0.5 : 0)), way, len / (SHEET.cols - 1));
    for (let side = 0; side < 2; side++) {
      let h = way, px = cx, pz = cz, across = 0;
      for (let j = side ? mid + 1 : mid; side ? j <= inner : j >= 0; j += side ? 1 : -1) {
        across = r * ((2 * j) / inner - 1);
        px = cx - uz * across; pz = cz + ux * across;
        if (floorAt) h = held(floorAt(px, pz, h), h, (2 * r) / inner);
        put(pos, cell, base + i * SHEET.rows + j + 1, px, h, pz, along, across, 0);
      }
      put(pos, cell, base + i * SHEET.rows + (side ? inner + 2 : 0), px, h, pz, along, across, 1);
    }
  }
  return len;
}
