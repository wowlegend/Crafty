// clay.ts — a shape as plain arrays, so that the tower's big ones can be made in a worker (clay.job.ts) and handed over
// without a copy. Made on the page, the outside alone stopped the game for a third of a second just after it began.
import { BufferAttribute, BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { weld } from '../../render/weld.ts';

type Numbers = Float32Array | Uint8Array | Uint16Array | Uint32Array;
export interface Clay { attributes: Record<string, readonly [array: Numbers, size: number]>; index: Numbers | null }
/** What a maker answers: shapes and raw numbers by name. */
export type Lumps = Record<string, Clay | Numbers>;

/** A shape's arrays, from lists of numbers: name to [list, size of one]. */
export const clay = (lists: Record<string, readonly [ArrayLike<number>, number]>, index: ArrayLike<number> | null = null): Clay => ({
  attributes: Object.fromEntries(Object.entries(lists).map(([k, [list, size]]) => [k, [new Float32Array(list), size]])),
  index: index && new Uint32Array(index),
});
export const clayOf = (loose: BufferGeometry): Clay => {
  const g = weld(loose);
  return {
    attributes: Object.fromEntries(Object.entries(g.attributes).map(([k, a]) => [k, [a.array as Numbers, a.itemSize]])),
    index: g.index ? g.index.array as Numbers : null,
  };
};
/** Lists of shapes, each made one: what a part is drawn as, a material each. */
export const cast = <K extends string>(lists: Record<K, BufferGeometry[]>) => Object.fromEntries(Object.entries<BufferGeometry[]>(lists).map(([k, list]) => [k, clayOf(list.length > 1 ? mergeGeometries(list) : list[0])])) as Record<K, Clay>;
export function shaped(c: Clay): BufferGeometry {
  const g = new BufferGeometry();
  for (const [k, [array, size]] of Object.entries(c.attributes)) g.setAttribute(k, new BufferAttribute(array, size));
  if (c.index) g.setIndex(new BufferAttribute(c.index, 1));
  return g;
}
/** Every buffer in some lumps, to be handed over instead of copied. */
export const buffersOf = (lumps: Lumps): ArrayBuffer[] => [...new Set(Object.values(lumps)
  .flatMap((l) => ('attributes' in l ? [...Object.values(l.attributes).map(([a]) => a), ...(l.index ? [l.index] : [])] : [l]))
  .map((a) => a.buffer as ArrayBuffer))];
