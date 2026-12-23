// The cell a build-ray hit on smooth ground means (World W2). A cube's face lies on a cell boundary, so a step of a
// hundredth past the hit lands in the block and a hundredth before it in the cell the face looks into. Smooth ground runs
// anywhere from the middle of its top cell to the middle of the cell above, so those steps can land in the air above the
// ground (a mine that takes nothing) or in the ground itself (a place the worker refuses). There the cell is half a cell
// behind the hit along the surface normal (the ground being mined) or half a cell in front of it (the air being built in).
//
// Where a column meets a higher one, the surface over the lower column's edge rises past its top cell, and half a cell
// behind the hit is still the air above it; where it meets a lower one, half a cell in front can still be the ground.
// The column's natural top (climate.js, the worker's own column) settles those: the air cell just over the top steps down
// to it, and the top steps up to the air over it, unless the player's own edits (store.worldBlocks: a placed block, or 0
// where one was mined) say the cell is not what generation left.
import { surfaceBlockAt } from './climate.ts';
import { groundMode, GROUND_SMOOTH } from './groundMode.ts';

// On cube ground every hit is on a face, and a hit read off a face (a verb handed a point inside a cell, as the e2e
// harness hands place()) means that cell; only the page's smooth ground changes the rule.
let smoothGround = groundMode() === GROUND_SMOOTH;

/** @internal the gates switch the ground the page would read from its address. */
export function setSmoothGround(on) {
  smoothGround = Boolean(on);
}

const AXIS = 0.999;
const ON_BOUNDARY = 1e-3;

/** Whether the hit lies on a cell face: an axis-aligned normal at a whole coordinate along that axis. */
function onFace(p, n) {
  for (const axis of ['x', 'y', 'z']) {
    if (Math.abs(n[axis]) > AXIS) return Math.abs(p[axis] - Math.round(p[axis])) < ON_BOUNDARY;
  }
  return false;
}

/**
 * @param {{x:number,y:number,z:number}} hitPoint where the build ray met a collider
 * @param {?{x:number,y:number,z:number}} normal the surface normal there
 * @param {-1|1} side -1 for the cell behind the surface (mining), 1 for the cell in front of it (placing)
 * @param {Map<string, number>} [worldBlocks] the player's edits, keyed `x_y_z` (store.worldBlocks)
 * @returns {?{x:number,y:number,z:number}} the cell, or null on cube ground or a cube's face, where the face rules hold
 */
export function smoothHitCell(hitPoint, normal, side, worldBlocks) {
  if (!smoothGround || !normal || onFace(hitPoint, normal)) return null;
  const k = side * 0.5;
  const x = Math.floor(hitPoint.x + normal.x * k);
  const z = Math.floor(hitPoint.z + normal.z * k);
  let y = Math.floor(hitPoint.y + normal.y * k);
  const top = surfaceBlockAt(x, z).surfaceY;
  const edit = (cy) => worldBlocks?.get(`${x}_${cy}_${z}`);
  if (side < 0 && y === top + 1 && !(edit(y) > 0) && edit(top) !== 0) y = top;
  else if (side > 0 && y === top && edit(top) !== 0 && !(edit(top + 1) > 0)) y = top + 1;
  return { x, y, z };
}

/**
 * The cell column (x, z) stands on, from the ground probe's height there (store.getMobGroundLevel), or null where no solid
 * cell is near it. A top face (all of cube ground, and a block placed on smooth ground, whose stand-in the probe meets
 * before the worker answers and store.worldBlocks records it) lies at a whole number up to f32 noise, so the block is the
 * face rounded, less one. Smooth ground rises past its column's top cell where it meets a higher column, so the cell the
 * surface lies in can be the air over the ground: the cell steps down through the cells generation left empty (above the
 * natural top) or the player mined, to the first that is ground or a placed block.
 * @param {number} x
 * @param {number} z
 * @param {number} groundY the probe's height at the column
 * @param {Map<string, number>} [worldBlocks] the player's edits, keyed `x_y_z` (store.worldBlocks)
 * @returns {?number} the cell's y
 */
export function groundCellUnder(x, z, groundY, worldBlocks) {
  if (!smoothGround || Math.abs(groundY - Math.round(groundY)) < ON_BOUNDARY) return Math.round(groundY) - 1;
  const top = surfaceBlockAt(x, z).surfaceY;
  const edit = (cy) => worldBlocks?.get(`${x}_${cy}_${z}`);
  const air = (cy) => edit(cy) === 0 || (cy > top && !(edit(cy) > 0));
  let y = Math.floor(groundY);
  for (let i = 0; i < 3 && air(y); i++) y--;
  return air(y) ? null : y;
}
