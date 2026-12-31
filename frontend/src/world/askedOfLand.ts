// askedOfLand.ts: what the page has the land's worker work out for it, since that knows the country already (landMessages.ts). It is quick at none of
// them, and on the page each was a frame that came late.
import { caveIn } from './caves/where.ts';
import { climateNoise } from './climate.ts';
import type { FromLand, ToLand } from './landMessages.ts';
import { drawSquare } from './landMap.ts';
import { makeTile } from './mapTile.ts';
import { SEA_LEVEL } from './oceanProfile.ts';

type Asked<K extends ToLand['type']> = Extract<ToLand, { type: K }>['payload'];
type Tell = (message: FromLand, buffers?: Transferable[]) => void;

/** Rows of the small map in one go, some five milliseconds: whatever else is asked goes between them. */
const ROWS = 14;
export function mapFor({ mx, mz }: Asked<'map'>, seed: number, tell: Tell) {
  const tile = makeTile(mx, mz, SEA_LEVEL);
  const go = () => { if (tile.fill(ROWS)) tell({ type: 'map_is', payload: { mx, mz, seed, data: tile.data } }, [tile.data.buffer]); else setTimeout(go, 0); };
  go();
}

/** A square of the land's map, some seventy milliseconds: they are asked for one at a time, with the page that shows them up and the world at rest. */
export const squareFor = ({ sx, sz }: Asked<'square'>, seed: number, tell: Tell) => { const data = drawSquare(sx, sz); tell({ type: 'square_is', payload: { sx, sz, seed, data } }, [data.buffer]); };

/** The cave of a square of the country, or null. */
export const caveFor = ({ i, j }: Asked<'cave_in'>, seed: number, tell: Tell) => { tell({ type: 'cave_is', payload: { i, j, seed, cave: caveIn(climateNoise(), i, j) } }); };
