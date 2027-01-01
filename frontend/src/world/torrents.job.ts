// torrents.job.ts: looks for the waterfall of a square of land and shapes its water, its spray and its stones (torrents.ts), up to a tenth of a second for a square with
// cliffs: a page that looked for itself was at it for as long as a player walked.
import { seedClimate, surfaceBlockAt } from './climate.ts';
import type { Tell } from '../utils/helper.worker.ts';
import { sheetOf, sprayOf, stonesOf, torrentIn, type Shape, type Torrent } from './torrents.ts';

export interface AskedSquare { seed: number; cx: number; cz: number }
export type FoundThere = AskedSquare & { fall: { torrent: Torrent; water: Shape; spray: Shape; stones: Shape } | null };

const ground = (x: number, z: number) => surfaceBlockAt(x, z).groundY;
/** And where that ground is drawn (world/smoothChunk.ts): half a metre over its number, and a column's height over the column's middle. The brooks lay a hand's breadth under it. */
const drawn = (x: number, z: number) => ground(x - 0.5, z - 0.5) + 0.5;
export const job = (data: AskedSquare, tell: Tell) => {
  const { seed, cx, cz } = data;
  seedClimate(seed);
  const torrent = torrentIn(cx, cz, ground, seed), fall = torrent && { torrent, water: sheetOf(torrent, drawn), spray: sprayOf(torrent), stones: stonesOf(torrent, drawn) };
  tell({ ...data, fall } satisfies FoundThere, fall ? [fall.water, fall.spray, fall.stones].flatMap((s) => [s.index.buffer, ...s.data.map(([, numbers]) => numbers.buffer)]) as ArrayBuffer[] : []);
};
