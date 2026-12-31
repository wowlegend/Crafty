// copies.ts: how a village stood the day before, packed small: whoever started it can go back to it when somebody took it down.
/** One is taken when something changed since the last: as somebody comes to a village where nobody was, before they change anything, and every hour while friends are there. */
export const COPY_AT_WAKE_MS = 10 * 60_000, COPY_EVERY_MS = 3_600_000;
/** `n`: the blocks that stood; `lost`: how many of those stood no more in the copy after it. */
export interface Kept { at: number; key: string; n: number; lost?: number }
const LAST = 2, DAYS = 3, LOSSES = 3, FORGETS_MS = 30 * 86_400_000, DAY_MS = 86_400_000;
/** Which of them are kept, the newest first: the last two, the first of each of three days, and the three after which the most was lost in these thirty days. A copy from before a great loss
 *  is what whoever started it looks for, and who took it down would have to build and break as much three times over to push it out. `beside` stays, whatever goes. */
export function worthKeeping(all: readonly Kept[], beside?: string): Kept[] {
  const newest = [...all].sort((a, b) => b.at - a.at), firsts = new Map(newest.map((c) => [Math.floor(c.at / DAY_MS), c])), since = (newest[0]?.at ?? 0) - FORGETS_MS;
  const kept = new Set([...newest.slice(0, LAST), ...[...firsts.values()].slice(0, DAYS), ...newest.filter((c) => c.lost && c.at > since).sort((a, b) => b.lost! - a.lost!).slice(0, LOSSES), ...newest.filter((c) => c.key === beside)]);
  return newest.filter((c) => kept.has(c));
}
export interface Copy { cells: [x: number, y: number, z: number, v: number, who: number, at: number][]; chests: [cell: string, who: number, body: string][] }

const through = async (bytes: string | Uint8Array<ArrayBuffer>, by: CompressionStream | DecompressionStream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(by as unknown as ReadableWritablePair<Uint8Array, Uint8Array>)).arrayBuffer());
export const pack = (copy: Copy) => through(JSON.stringify(copy), new CompressionStream('gzip'));
export const unpack = async (packed: Uint8Array): Promise<Copy> => JSON.parse(new TextDecoder().decode(await through(packed as Uint8Array<ArrayBuffer>, new DecompressionStream('gzip')))) as Copy;

/** What has to be written so that `now` stands as `then` did. */
export function apart(now: Copy['cells'], then: Copy['cells']) {
  const key = ([x, y, z]: Copy['cells'][number]) => `${x}_${y}_${z}`, had = new Map(now.map((c) => [key(c), c])), gets = new Map(then.map((c) => [key(c), c]));
  return { gone: now.filter((c) => !gets.has(key(c))), put: then.filter((c) => { const was = had.get(key(c)); return was?.[3] !== c[3] || was[4] !== c[4]; }) };
}
const stands = (c: Copy['cells'][number]) => c[3] > 0;
export const blocksIn = (copy: Copy) => copy.cells.filter(stands).length;
/** How many of the blocks that stood in `was` stand in `now` no more. */
export function lostSince(was: Copy, now: Copy) {
  const has = new Map(now.cells.map((c) => [`${c[0]}_${c[1]}_${c[2]}`, c[3]]));
  return was.cells.filter((c) => stands(c) && has.get(`${c[0]}_${c[1]}_${c[2]}`) !== c[3]).length;
}
