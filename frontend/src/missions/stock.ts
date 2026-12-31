// stock.ts: shapes that take milliseconds each and are made once a page. A worker makes them all as the game loads (missions/shapes.ts) and they are kept here;
// whoever wants one sooner makes it. Made on the page in its idle moments, one was still a frame lost, and there are some thirty.
import { BufferAttribute, BufferGeometry, Quaternion, Sphere, Vector3 } from 'three';
import { weld } from '../render/weld.ts';

const made = new Map<string, unknown>();
export interface Stocked<T> { (): T; readonly key: string }
export function stocked<T>(key: string, make: () => T): Stocked<T> {
  return Object.assign(() => { if (!made.has(key)) made.set(key, make()); return made.get(key) as T; }, { key });
}

interface Packed { of: 'geometry' | 'vector' | 'turn' | 'list' | 'thing' | 'plain'; it: unknown }
type Numbers = [name: string, numbers: BufferAttribute['array'], size: number, normalized: boolean];
/** What a message can carry of a made thing: numbers, and what they were. */
export function pack(v: unknown): Packed {
  if (v instanceof BufferGeometry) {
    const w = weld(v);
    if (!v.boundingSphere) v.computeBoundingSphere();
    const { center: { x, y, z }, radius } = v.boundingSphere!;
    // Copied: another shape may be made of this one after it has gone.
    const data = Object.entries(w.attributes as Record<string, BufferAttribute>).map(([name, a]): Numbers => [name, a.array.slice(), a.itemSize, a.normalized]);
    return { of: 'geometry', it: { data, index: w.index?.array.slice() ?? null, ball: [x, y, z, radius] } };
  }
  if (v instanceof Vector3) return { of: 'vector', it: v.toArray() };
  if (v instanceof Quaternion) return { of: 'turn', it: v.toArray() };
  if (Array.isArray(v)) return { of: 'list', it: v.map(pack) };
  if (v && typeof v === 'object') return { of: 'thing', it: Object.fromEntries(Object.entries(v).map(([k, one]) => [k, pack(one)])) };
  return { of: 'plain', it: v };
}
export function unpack({ of, it }: Packed): unknown {
  if (of === 'geometry') {
    const { data, index, ball: [x, y, z, radius] } = it as { data: Numbers[]; index: BufferAttribute['array'] | null; ball: [number, number, number, number] }, g = new BufferGeometry();
    for (const [name, numbers, size, normalized] of data) g.setAttribute(name, new BufferAttribute(numbers, size, normalized));
    if (index) g.setIndex(new BufferAttribute(index, 1));
    g.boundingSphere = new Sphere(new Vector3(x, y, z), radius);
    return g;
  }
  if (of === 'vector') return new Vector3().fromArray(it as number[]);
  if (of === 'turn') return new Quaternion().fromArray(it as [number, number, number, number]);
  if (of === 'list') return (it as Packed[]).map(unpack);
  if (of === 'thing') return Object.fromEntries(Object.entries(it as Record<string, Packed>).map(([k, one]) => [k, unpack(one)]));
  return it;
}
export type Load = Record<string, Packed>;
export const packAll = (all: readonly Stocked<unknown>[]): Load => Object.fromEntries(all.map((one) => [one.key, pack(one())]));
/** Keeps what has come, but for what was wanted sooner and is made: something shows it already. */
export const keepAll = (load: Load) => { for (const [key, packed] of Object.entries(load)) if (!made.has(key)) made.set(key, unpack(packed)); };
