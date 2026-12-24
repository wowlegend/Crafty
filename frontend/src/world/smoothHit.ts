// The cell a build-ray hit on smooth ground means (World W2). A cube's face lies on a cell boundary, so a step of a
// hundredth past the hit lands in the block and a hundredth before it in the cell the face looks into. Smooth ground runs
// anywhere from the middle of its top cell to the middle of the cell above, so those steps can land in the air above the
// ground (a mine that takes nothing) or in the ground itself (a place the worker refuses). There the cell is half a cell
// behind the hit along the surface normal (the ground being mined) or half a cell in front of it (the air being built in).
//
// Where a column meets a higher one, the surface over the lower column's edge rises past its top cell, and half a cell
// behind the hit is still the air above it; where it meets a lower one, half a cell in front can still be the ground.
// The column's natural top (climate.ts, the worker's own column) settles those: the air cell just over the top steps down
// to it, and the top steps up to the air over it, unless the player's own edits (store.worldBlocks: a placed block, or 0
// where one was mined) say the cell is not what generation left, or a cave's way in took the top away.
import { caveTook } from './caves/where.ts';
import { climateNoise, surfaceBlockAt } from './climate.ts';
import { groundMode, GROUND_SMOOTH } from './groundMode.ts';
import type { Point } from '../types/place.ts';

/** The player's edits, keyed `x_y_z` (store.worldBlocks). */
export type Edits = ReadonlyMap<string, number>;

// On cube ground every hit is on a face, and a hit read off a face (a verb handed a point inside a cell, as the e2e
// harness hands place()) means that cell; only the page's smooth ground changes the rule.
let smoothGround = groundMode() === GROUND_SMOOTH;

/** @internal the gates switch the ground the page would read from its address. */
export function setSmoothGround(on: unknown) {
  smoothGround = Boolean(on);
}

const AXIS = 0.999;
const ON_BOUNDARY = 1e-3;

/** Whether the hit lies on a cell face: an axis-aligned normal at a whole coordinate along that axis. */
export function onFace(p: Point, n: Point) {
  for (const axis of ['x', 'y', 'z'] as const) {
    if (Math.abs(n[axis]) > AXIS) return Math.abs(p[axis] - Math.round(p[axis])) < ON_BOUNDARY;
  }
  return false;
}

/**
 * The cell a build ray's hit means, from where it met a collider and the surface normal there: `side` -1 for the cell behind
 * the surface (mining), 1 for the cell in front of it (placing). Null on cube ground or a cube's face, where the face rules hold.
 */
export function smoothHitCell(hitPoint: Point, normal: Point | null | undefined, side: -1 | 1, worldBlocks?: Edits | null): Point | null {
  if (!smoothGround || !normal || onFace(hitPoint, normal)) return null;
  const k = side * 0.5;
  const x = Math.floor(hitPoint.x + normal.x * k);
  const z = Math.floor(hitPoint.z + normal.z * k);
  let y = Math.floor(hitPoint.y + normal.y * k);
  const top = surfaceBlockAt(x, z).surfaceY;
  const edit = (cy: number) => worldBlocks?.get(`${x}_${cy}_${z}`);
  const topStands = () => (edit(top) ?? (caveTook(climateNoise(), x, top, z) ? 0 : 1)) !== 0;
  if (side < 0 && y === top + 1 && !((edit(y) ?? 0) > 0) && topStands()) y = top;
  else if (side > 0 && y === top && !((edit(top + 1) ?? 0) > 0) && topStands()) y = top + 1;
  return { x, y, z };
}

/**
 * The cell column (x, z) stands on, from the ground probe's height there (store.getMobGroundLevel), or null where no solid
 * cell is near it. A top face (all of cube ground, and a block placed on smooth ground, whose stand-in the probe meets
 * before the worker answers and store.worldBlocks records it) lies at a whole number up to f32 noise, so the block is the
 * face rounded, less one. Smooth ground rises past its column's top cell where it meets a higher column, so the cell the
 * surface lies in can be the air over the ground: the cell steps down through the cells generation left empty (above the
 * natural top) or the player mined, to the first that is ground or a placed block.
 */
export function groundCellUnder(x: number, z: number, groundY: number, worldBlocks?: Edits | null) {
  if (!smoothGround || Math.abs(groundY - Math.round(groundY)) < ON_BOUNDARY) return Math.round(groundY) - 1;
  const top = surfaceBlockAt(x, z).surfaceY;
  const edit = (cy: number) => worldBlocks?.get(`${x}_${cy}_${z}`);
  const air = (cy: number) => edit(cy) === 0 || (cy > top && !((edit(cy) ?? 0) > 0));
  let y = Math.floor(groundY);
  for (let i = 0; i < 3 && air(y); i++) y--;
  return air(y) ? null : y;
}
