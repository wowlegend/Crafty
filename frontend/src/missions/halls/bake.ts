// bake.ts — a hall as it goes to the card: every corner with the light that lies on it already worked out (mason.ts lightAt), in
// the smallest numbers that hold it.
import { lightAt, type Heap, type Light, type Mason, type P3, type Stuff } from './mason.ts';

/** One stuff's corners: place, way, colour times how open it is, the lamps' light on it with whether the sun can come there, and the triangles. */
export interface Baked { position: Float32Array; normal: Int8Array; color: Uint8Array; lit: Uint8Array; index: Uint32Array }
export type Hall = Partial<Record<Stuff, Baked>>;
/** Colours and light are sent as bytes, this much to 255. */
export const FULL = 2;

export function bake(m: Mason, light: Light): Hall {
  const hall: Hall = {}, known = new Map<string, ReturnType<typeof lightAt>>();
  /** What a place gets, from a grid of a third of a metre and the way it looks to the nearest of a few. */
  const at = (h: Heap, i: number) => {
    const p: P3 = [h.p[i], h.p[i + 1], h.p[i + 2]], n: P3 = [h.n[i], h.n[i + 1], h.n[i + 2]];
    const key = `${Math.round(p[0] * 2.5)},${Math.round(p[1] * 2.5)},${Math.round(p[2] * 2.5)},${Math.round(n[0] * 2)},${Math.round(n[1] * 2)},${Math.round(n[2] * 2)}`;
    let l = known.get(key);
    if (!l) known.set(key, l = lightAt(light, p, n));
    return l;
  };
  for (const [stuff, h] of m.heaps) {
    const color = new Uint8Array(h.p.length), lit = new Uint8Array((h.p.length / 3) * 4), byte = (v: number) => Math.max(0, Math.min(255, Math.round((v / FULL) * 255)));
    for (let i = 0; i < h.p.length; i += 3) {
      const l = at(h, i), shade = stuff === 'glass' || stuff === 'shaft' ? 1 : l.open ** 1.6 * (0.78 + 0.9 * l.day);
      for (let c = 0; c < 3; c++) { color[i + c] = byte(h.c[i + c] * shade); lit[(i / 3) * 4 + c] = byte(h.c[i + c] * l.lamps[c]); }
      lit[(i / 3) * 4 + 3] = Math.min(255, l.day * 1500);
    }
    hall[stuff] = { position: new Float32Array(h.p), normal: new Int8Array(h.n.map((v) => Math.round(v * 127))), color, lit, index: new Uint32Array(h.i) };
  }
  return hall;
}
