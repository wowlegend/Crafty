// buildFootprint.ts: the cells one placement or one use of the Delete Tool takes, by the mode and the size picked in the Building Tools.
import type { Point } from '../types/place.ts';

/** The most cells one press takes: what a player who has been mining may well carry, and as many re-meshed blocks as a frame can stand. */
export const MAX_CELLS = 64;

export type BuildMode = 'single' | 'wall' | 'floor' | 'cube' | 'delete';
/** The size at which each mode comes to MAX_CELLS: a wall is a column, a floor a square. */
export const MAX_SIZE: Readonly<Record<BuildMode, number>> = {
  single: 1,
  wall: MAX_CELLS,
  floor: Math.floor(Math.sqrt(MAX_CELLS)),
  cube: Math.floor(Math.cbrt(MAX_CELLS)),
  delete: Math.floor(Math.cbrt(MAX_CELLS)),
};

/**
 * The cells, `cell` among them, for the block face the ray hit (`normal`; none reads as a top). What is built grows out of that face, centred
 * across it, and upward, or down from a ceiling. What is deleted grows into it from the block that was hit.
 */
export function buildFootprint(mode: BuildMode, size: number, cell: Point, normal?: Point | null): Point[] {
  const n = Math.max(1, Math.min(Math.floor(size), MAX_SIZE[mode]));
  if (n === 1) return [{ x: cell.x, y: cell.y, z: cell.z }];
  const nx = normal ? normal.x : 0, ny = normal ? normal.y : 1, nz = normal ? normal.z : 0;
  const removal = mode === 'delete', sideways = Math.abs(ny) < 0.5, alongX = sideways && Math.abs(nx) >= Math.abs(nz);
  const grow = (v: number) => (removal ? -Math.sign(v) : Math.sign(v)) || 1;
  const centred = Array.from({ length: n }, (_, i) => i - Math.floor(n / 2));
  const outward = (sign: number) => Array.from({ length: n }, (_, i) => i * sign);
  const xs = sideways && alongX ? outward(grow(nx)) : centred;
  const zs = sideways && !alongX ? outward(grow(nz)) : centred;
  const ys = sideways ? (removal ? centred : outward(1)) : outward(grow(ny));
  if (mode === 'wall') return outward(ny < -0.5 ? -1 : 1).map((dy) => ({ x: cell.x, y: cell.y + dy, z: cell.z }));
  if (mode === 'floor') return xs.flatMap((dx) => zs.map((dz) => ({ x: cell.x + dx, y: cell.y, z: cell.z + dz })));
  return xs.flatMap((dx) => ys.flatMap((dy) => zs.map((dz) => ({ x: cell.x + dx, y: cell.y + dy, z: cell.z + dz }))));
}
