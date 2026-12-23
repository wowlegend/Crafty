// Ground built of cells, read by the game's own index (world/groundIndex.js): what a fight's test stands its walls on.
import { createGroundIndex } from '../../src/world/groundIndex.js';

/** The floor's height. */
export const G = 50;

/** Level ground at G, or `heightOf(x, z)` over it, 25 columns each way from the middle, with `cells` ([x, y over G, z]) on it
 *  and nothing where `hollow(x, y over G, z)`. */
export function builtLand(cells = [], heightOf = () => 0, hollow = () => false) {
  const ground = createGroundIndex();
  for (let x = -25; x <= 25; x++) for (let z = -25; z <= 25; z++) for (let y = -4; y < heightOf(x, z); y++) if (!hollow(x, y, z)) ground.addCell(x, G + y, z);
  for (const [x, y, z] of cells) ground.addCell(x, G + y, z);
  return ground;
}

/** The cells of a room 3 x 3 inside, its middle column (0, 0), its walls one block thick; `open` leaves a wall's column out. */
export function hut({ high = 2, roof = false, corners = true, open = () => false } = {}) {
  const cells = [];
  for (let x = -2; x <= 2; x++) {
    for (let z = -2; z <= 2; z++) {
      const edge = Math.max(Math.abs(x), Math.abs(z)) === 2;
      if (edge && (corners || Math.abs(x) !== Math.abs(z)) && !open(x, z)) for (let y = 0; y < high; y++) cells.push([x, y, z]);
      if (roof) cells.push([x, high, z]);
    }
  }
  return cells;
}
