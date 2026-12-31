// cellHash.ts: a number of its own for each cell of a grid laid over the world, in a shader. three's `hash` counts in whole numbers from 0 up, and on the
// card every number below 0 is 0: handed a cell as it is, it gave the whole northern half of the world one and the same number.
// oxlint-disable-next-line crafty/never -- handed nothing below 0 here
import { floor, fract, hash } from 'three/tsl';
import type { Float, Vec2 } from '../types/nodes.ts';

/** From 0 to 1, for the cell that `at` lies in, counted in cells. It begins again after 256 of them. */
export const cellHash = (at: Vec2): Float => {
  const cell = floor(fract(floor(at).add(0.5).div(256)).mul(256));
  return hash(cell.x.add(cell.y.mul(256)));
};
