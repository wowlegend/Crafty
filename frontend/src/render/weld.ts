// weld.ts: a shape whose every triangle brings three corners of its own has the card work each corner out as many times as triangles meet there, some six, for the picture and again for
// the sun's. Corners alike in all they carry become one here.
import { BufferAttribute, BufferGeometry } from 'three';

/** How fine two corners are told apart: a tenth of a millimetre, a thousandth of a turn. */
const FINE = 1e4, TURN = 1e3;

/** The same shape with one corner where several were the same, or itself where it has an index already or nothing would be won. */
export function weld(g: BufferGeometry): BufferGeometry {
  if (g.index || !g.getAttribute('position')) return g;
  const names = Object.keys(g.attributes), all = names.map((n) => g.getAttribute(n) as BufferAttribute), n = all[0]!.count;
  const wide = all.reduce((sum, a) => sum + a.itemSize, 0), keys = new Int32Array(n * wide);
  let at = 0;
  for (const [i, a] of all.entries()) {
    const fine = !(a.array instanceof Float32Array) ? 1 : names[i] === 'normal' ? TURN : FINE, size = a.itemSize, from = a.array;
    for (let v = 0; v < n; v++) for (let c = 0; c < size; c++) keys[v * wide + at + c] = Math.round(from[v * size + c]! * fine);
    at += size;
  }
  let slots = 4;
  while (slots < n * 2) slots *= 2;
  const table = new Int32Array(slots).fill(-1), first: number[] = [], index = n > 65_535 ? new Uint32Array(n) : new Uint16Array(n);
  const alike = (a: number, b: number) => { for (let c = 0; c < wide; c++) if (keys[a * wide + c] !== keys[b * wide + c]) return false; return true; };
  for (let v = 0; v < n; v++) {
    let h = 0;
    for (let c = 0; c < wide; c++) h = Math.imul(h ^ keys[v * wide + c]!, 0x5bd1e995) + (h >>> 13);
    h = (h ^ (h >>> 15)) & (slots - 1);
    while (table[h]! >= 0 && !alike(first[table[h]!]!, v)) h = (h + 1) & (slots - 1);
    if (table[h]! < 0) { table[h] = first.length; first.push(v); }
    index[v] = table[h]!;
  }
  if (first.length > n * 0.8) return g;
  const out = new BufferGeometry();
  for (const [i, a] of all.entries()) {
    const size = a.itemSize, to = new (a.array.constructor as new (n: number) => Float32Array)(first.length * size);
    first.forEach((v, k) => { for (let c = 0; c < size; c++) to[k * size + c] = a.array[v * size + c]!; });
    out.setAttribute(names[i]!, new BufferAttribute(to, size, a.normalized));
  }
  out.setIndex(new BufferAttribute(index, 1));
  out.boundingSphere = g.boundingSphere;
  out.userData = g.userData;
  return out;
}
