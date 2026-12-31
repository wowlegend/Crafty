// keptPictures.ts: pictures as the graphics chip packed them (render/packPictures.ts), kept for the next visit (utils/kept.ts). Unpacking a file's pictures,
// handing them over plain, four times as large, and reading back what the chip made of them was the most of a body's wait, and every visit did it anew.
// Named by the file they come from, whose address has its content's hash in it. They lie in the browser's store and not in the page's memory.
import type { CompressedPixelFormat } from 'three';
import { shelf } from '../utils/kept.ts';
import { HALVE_WGSL, packWgsl } from './packWgsl.ts';
import type { Level } from './packPictures.ts';

/** A picture's or an array's steps one after another in a blob, and what each is. */
export interface KeptPicture { steps: readonly (readonly [width: number, height: number, bytes: number])[]; all: Blob }
/** By where each lies in its file. */
export interface Kept { format: CompressedPixelFormat; pictures: Record<string, KeptPicture> }

/** What is asked for so soon is what the next visit asks for as it begins. They are put away once that is over. */
const BEGINS_MS = 60000, AFTER_MS = 15000;
const MOST = 60;
const hash = (text: string) => { let h = 2166136261; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619); return (h >>> 0).toString(36); };
const on = shelf('pictures', hash(HALVE_WGSL + packWgsl(true) + packWgsl(false)), 'all', MOST);
/** The dev server's addresses do not say what is in a file. */
const hashed = (name: string) => /-[\w-]{8}\.\w+$/.test(name);

export const keptPictures = async (name: string) => (hashed(name) ? await on.one(name) as Kept | undefined : undefined);
export const dropPictures = (name: string) => on.drop(name);
export function keepPictures(name: string, format: CompressedPixelFormat, pictures: Record<string, readonly Level[]>) {
  if (!hashed(name) || performance.now() > BEGINS_MS) return;
  const kept = Object.fromEntries(Object.entries(pictures).map(([key, steps]) => [key, { steps: steps.map(({ width, height, data }) => [width, height, data.byteLength] as const), all: new Blob(steps.map(({ data }) => data)) } satisfies KeptPicture]));
  setTimeout(() => { void on.put([[name, { format, pictures: kept } satisfies Kept]]); }, AFTER_MS);
}
/** Its steps, each in memory of its own: they are let go one by one. */
export async function stepsOf({ steps, all }: KeptPicture): Promise<Level[]> {
  const bytes = await all.arrayBuffer();
  let at = 0;
  return steps.map(([width, height, n]) => ({ width, height, data: new Uint8Array(bytes.slice(at, at += n)) }));
}
