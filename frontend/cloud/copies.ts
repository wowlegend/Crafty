// copies.ts: how a village stood the day before, packed small: whoever started it can go back to it when somebody took it down.
/** One is taken when so long has gone since the last, and something changed since, before anybody changes anything more; so many are kept. */
export const COPY_EVERY_MS = 20 * 3_600_000, COPIES = 3;
export interface Copy { cells: [x: number, y: number, z: number, v: number, who: number, at: number][]; chests: [cell: string, who: number, body: string][] }

const through = async (bytes: string | Uint8Array<ArrayBuffer>, by: CompressionStream | DecompressionStream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(by as unknown as ReadableWritablePair<Uint8Array, Uint8Array>)).arrayBuffer());
export const pack = (copy: Copy) => through(JSON.stringify(copy), new CompressionStream('gzip'));
export const unpack = async (packed: Uint8Array): Promise<Copy> => JSON.parse(new TextDecoder().decode(await through(packed as Uint8Array<ArrayBuffer>, new DecompressionStream('gzip')))) as Copy;

/** What has to be written so that `now` stands as `then` did. */
export function apart(now: Copy['cells'], then: Copy['cells']) {
  const key = ([x, y, z]: Copy['cells'][number]) => `${x}_${y}_${z}`, had = new Map(now.map((c) => [key(c), c])), gets = new Map(then.map((c) => [key(c), c]));
  return { gone: now.filter((c) => !gets.has(key(c))), put: then.filter((c) => { const was = had.get(key(c)); return was?.[3] !== c[3] || was[4] !== c[4]; }) };
}
