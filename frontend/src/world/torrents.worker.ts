// torrents.worker.ts: looks for the waterfall of a square of land and shapes its water and its spray (torrents.ts), up to a tenth of a second for a square with
// cliffs: a page that looked for itself was at it for as long as a player walked.
import { seedClimate, surfaceBlockAt } from './climate.ts';
import { sheetOf, sprayOf, torrentIn, type Shape, type Torrent } from './torrents.ts';

export interface AskedSquare { seed: number; cx: number; cz: number }
export type FoundThere = AskedSquare & { fall: { torrent: Torrent; water: Shape; spray: Shape } | null };

const page = self as unknown as { onmessage: ((e: MessageEvent<AskedSquare>) => void) | null; postMessage(m: FoundThere, over: ArrayBufferLike[]): void };
const ground = (x: number, z: number) => surfaceBlockAt(x, z).groundY;
page.onmessage = ({ data }) => {
  const { seed, cx, cz } = data;
  seedClimate(seed);
  const torrent = torrentIn(cx, cz, ground, seed), fall = torrent && { torrent, water: sheetOf(torrent, ground), spray: sprayOf(torrent) };
  page.postMessage({ ...data, fall }, fall ? [fall.water, fall.spray].flatMap((s) => [s.index.buffer, ...s.data.map(([, numbers]) => numbers.buffer)]) : []);
};
