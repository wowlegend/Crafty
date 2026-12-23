import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { Pack, Part, Picture, Plants } from './engine.ts';

type Coded = { codec: 'v' | 'i' | 'r'; n: number; stride: number; at: [number, number] };
type Listed = { files?: string[]; layers?: number; w?: number; h?: number; data?: Coded };
type Manifest = { plants: Omit<Plants, 'arrays'>; arrays: Record<string, Coded & Plants['arrays'][string]>; parts: (Omit<Part, 'points' | 'index'> & { v: Coded; i: Coded })[]; tex: Record<string, Listed>; sh: Pack['sh']; volume: { n: number; ny: number; levels: number; cell: number[]; a: number[]; top: number[]; centre: [number, number]; data: Coded; groundData: Coded } };
export type Fetched = { w: number; h: number; rgba: Uint8Array };

/** Unpacks what scripts/vista's builder wrote. `get` brings a file, `picture` opens one that is a picture. */
export async function loadPack(get: (name: string) => Promise<ArrayBuffer>, picture: (file: ArrayBuffer) => Promise<Fetched>): Promise<Pack> {
  await MeshoptDecoder.ready;
  const zipped = await get('vista.bin'), open = new Uint8Array(zipped, 0, 2), body = open[0] === 0x1f && open[1] === 0x8b ? await new Response(new Blob([zipped]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : zipped;
  const size = new Uint32Array(body, 0, 1)[0], man = JSON.parse(new TextDecoder().decode(new Uint8Array(body, 4, size))) as Manifest, base = Math.ceil((4 + size) / 16) * 16;
  const take = (c: Coded): Uint8Array => {
    const from = new Uint8Array(body, base + c.at[0], c.at[1]); if (c.codec === 'r') return from.slice();
    const out = new Uint8Array(c.n * c.stride); if (c.codec === 'v') MeshoptDecoder.decodeVertexBuffer(out, c.n, c.stride, from); else MeshoptDecoder.decodeIndexBuffer(out, c.n, 4, from); return out;
  };
  const data = Object.fromEntries(Object.entries(man.arrays).map(([n, a]) => [n, take(a)]));
  const parts = man.parts.map(({ v, i, ...p }) => ({ ...p, points: take(v), index: new Uint32Array(take(i).buffer) }));
  const pictures = Object.fromEntries(await Promise.all(Object.entries(man.tex).map(async ([n, t]): Promise<[string, Picture]> => {
    if (t.data) return [n, { format: 'rgb9e5ufloat', w: t.w!, h: t.h!, layers: 1, data: take(t.data) }];
    const [colour, alpha] = await Promise.all(t.files!.map(async (f) => picture(await get(f)))), layers = t.layers ?? 1; if (alpha) for (let i = 0; i < colour.rgba.length; i += 4) colour.rgba[i + 3] = alpha.rgba[i];
    return [n, { format: 'rgba8unorm', w: colour.w, h: colour.h / layers, layers, data: colour.rgba }];
  })));
  const { volume: v } = man, floor = { n: v.n, levels: v.levels, cell: v.cell, centre: v.centre, heights: new Float32Array(take(v.groundData).buffer) };
  return { floor, plants: { ...man.plants, arrays: man.arrays } as Plants, data, parts, pictures, sh: man.sh };
}
