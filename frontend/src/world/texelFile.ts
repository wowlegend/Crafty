// texelFile.ts: the blocks' texels as the build writes them beside the code, and as they are read (blockTexels.ts).
export type Bytes = Uint8Array<ArrayBuffer>;
// A texel is predicted from its left, upper and upper-left neighbours (JPEG-LS's median predictor) and only the miss is
// kept, with red and blue read as their difference from green: smooth paint leaves small numbers, which deflate packs a
// third tighter than the texels themselves. One plane a channel, one tile a layer; alpha is a flag a layer.
const at = (d: Bytes, i: number, ch: number) => (ch === 1 ? d[i + 1] : (d[i + ch] - d[i + 1]) & 255);
function predict(left: number, up: number, corner: number) {
  if (corner >= Math.max(left, up)) return Math.min(left, up);
  if (corner <= Math.min(left, up)) return Math.max(left, up);
  return left + up - corner;
}
const CHANNELS = [1, 0, 2]; // green first: the others are kept against it

/** The packed form of an RGBA layer stack whose every layer has one alpha throughout: for the build. */
export function packTexels(data: Bytes, size: number, layers: number) {
  const area = size * size;
  const out = new Uint8Array(layers * (1 + 3 * area));
  for (let l = 0; l < layers; l++) {
    out[l] = data[l * area * 4 + 3];
    for (let i = 0; i < area; i++) if (data[(l * area + i) * 4 + 3] !== out[l]) throw new Error(`packTexels: layer ${l} has more than one alpha`);
  }
  let o = layers;
  for (const ch of CHANNELS) for (let l = 0; l < layers; l++) for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = ((l * size + y) * size + x) * 4;
    const left = x ? at(data, i - 4, ch) : 0, up = y ? at(data, i - size * 4, ch) : 0;
    out[o++] = at(data, i, ch) - predict(left, up, x && y ? at(data, i - size * 4 - 4, ch) : 0);
  }
  return out;
}

/** The RGBA layer stack packTexels packed. */
export function unpackTexels(packed: Bytes, size: number) {
  const area = size * size;
  const layers = packed.length / (1 + 3 * area);
  if (!Number.isInteger(layers) || layers === 0) throw new Error(`unpackTexels: ${packed.length} bytes are no whole number of ${size}-texel layers`);
  const data = new Uint8Array(layers * area * 4);
  const row = size * 4;
  let o = layers;
  for (const ch of CHANNELS) for (let l = 0; l < layers; l++) for (let y = 0; y < size; y++) for (let x = 0; x < size; x++, o++) {
    const i = ((l * size + y) * size + x) * 4;
    const left = x ? at(data, i - 4, ch) : 0, up = y ? at(data, i - row, ch) : 0;
    const v = packed[o] + predict(left, up, x && y ? at(data, i - row - 4, ch) : 0);
    data[i + ch] = ch === 1 ? v : v + data[i + 1];
    if (ch === 1) data[i + 3] = packed[l];
  }
  return data;
}

const TILE = 64; // materialGrammar.ts TILE_TEXELS
/** The baked texels from their file, or null where it does not come. */
export async function readTexels(url: string): Promise<Bytes | null> {
  const res = await fetch(url);
  if (!res.ok || !res.body) return null;
  const raw = await new Response(res.body.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
  return unpackTexels(new Uint8Array(raw), TILE);
}

let baked: Bytes | null = null;
export const keepTexels = (texels: Bytes | null) => { baked = texels; };
/** The baked texels, or null where there are none. */
export const bakedTexels = () => baked;
