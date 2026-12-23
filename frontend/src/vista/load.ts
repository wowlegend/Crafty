import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { Pack, Part, Picture, Plants } from './engine.ts';

type Coded = { codec: 'v' | 'i' | 'r'; n: number; stride: number; at: [file: string, from: number, size: number] };
type Listed = { files?: string[]; layers?: number; stack?: number; w?: number; h?: number; data?: Coded };
type Manifest = { plants: Omit<Plants, 'arrays'>; arrays: Record<string, Coded & Plants['arrays'][string]>; parts: (Omit<Part, 'points' | 'index'> & { v: Coded; i: Coded })[]; tex: Record<string, Listed>; sh: Pack['sh']; volume: { n: number; ny: number; levels: number; cell: number[]; a: number[]; top: number[]; centre: [number, number]; stuff: Coded; solid: Coded; floor: Coded; heights: Coded } };
export type Fetched = { w: number; h: number; rgba: Uint8Array };

/** Unpacks what scripts/vista's builder wrote. `get` brings a file, `picture` opens one that is a picture. */
export async function loadPack(get: (name: string) => Promise<ArrayBuffer>, picture: (file: ArrayBuffer) => Promise<Fetched>): Promise<Pack> {
  await MeshoptDecoder.ready;
  const open = async (name: string) => { const file = await get(`${name}.pack`), h = new Uint8Array(file, 0, 2); return h[0] === 0x1f && h[1] === 0x8b ? new Response(new Blob([file]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : file; }, man = JSON.parse(new TextDecoder().decode(await open('vista'))) as Manifest;
  const bodies = Object.fromEntries(await Promise.all(['solids', 'plants', 'rest'].map(async (n) => [n, await open(n)] as const)));
  const take = (c: Coded): Uint8Array => {
    const from = new Uint8Array(bodies[c.at[0]], c.at[1], c.at[2]); if (c.codec === 'r') return from.slice();
    const out = new Uint8Array(c.n * c.stride); if (c.codec === 'v') MeshoptDecoder.decodeVertexBuffer(out, c.n, c.stride, from); else MeshoptDecoder.decodeIndexBuffer(out, c.n, 4, from); return out;
  };
  const data = Object.fromEntries(Object.entries(man.arrays).map(([n, a]) => [n, take(a)]));
  const parts = man.parts.map(({ v, i, ...p }) => ({ ...p, points: take(v), index: new Uint32Array(take(i).buffer) }));
  const pictures = Object.fromEntries(await Promise.all(Object.entries(man.tex).map(async ([n, t]): Promise<[string, Picture]> => {
    if (t.data) return [n, { format: 'rgb9e5ufloat', w: t.w!, h: t.h!, layers: 1, data: take(t.data) }];
    if (t.stack) { const { w, h, rgba } = await picture(await get(t.files![0])), n4 = h / 4, one = w * n4, data = new Uint8Array(one * 4); for (let k = 0; k < 4; k++) for (let i = 0; i < one; i++) data[i * 4 + k] = rgba[(k * one + i) * 4]; return [n, { format: 'rgba8unorm', w, h: n4, layers: 1, data }]; }   // four grey pictures, one over the other: a number each
    const [colour, alpha] = await Promise.all(t.files!.map(async (f) => picture(await get(f)))), layers = t.layers ?? 1; if (alpha) for (let i = 0; i < colour.rgba.length; i += 4) colour.rgba[i + 3] = alpha.rgba[i];
    return [n, { format: 'rgba8unorm', w: colour.w, h: colour.h / layers, layers, data: colour.rgba }];
  })));
  const { volume: v } = man, floor = { n: v.n, levels: v.levels, cell: v.cell, centre: v.centre, heights: new Float32Array(take(v.heights).buffer) }, air = { ...v, stuff: take(v.stuff), solid: take(v.solid), floor: take(v.floor) };
  return { floor, air, plants: { ...man.plants, arrays: man.arrays } as Plants, data, parts, pictures, sh: man.sh };
}
