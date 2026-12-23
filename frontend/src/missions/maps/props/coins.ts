// coins.ts: where every coin of a heap lies, so a chestful is one coin drawn many times and not a chestful in the download. The mound under
// them is scripts/art/maps/small.mjs's, which asks the same `heapTop`. Pure.

/** How high a heap `w` by `d` stands at (x, z), `up` metres at its middle. */
export const heapTop = (x: number, z: number, w: number, d: number, up: number) => up * Math.max(0, 1 - Math.abs(x / (w / 2)) ** 2.6) * Math.max(0, 1 - Math.abs(z / (d / 2)) ** 2.6) * (0.86 + 0.2 * Math.sin(x * 9 + 1) * Math.cos(z * 11));

export interface Heap { w: number; d: number; y: number; up: number; coins: number; spilt: number }
/** The two heaps of the mission: the treasure's and a hoard's. */
export const HEAPS = Object.freeze({
  treasure: Object.freeze({ w: 1.5, d: 0.88, y: 0.6, up: 0.3, coins: 230, spilt: 36 }),
  hoard: Object.freeze({ w: 0.8, d: 0.48, y: 0.34, up: 0.14, coins: 74, spilt: 0 }),
});

/** Each coin: x, y, z, three turns (radians, XYZ) and its size. The spilt ones lie on the ground in front. */
export function coinsOf(h: Heap): readonly (readonly [number, number, number, number, number, number, number])[] {
  let s = 77;
  const luck = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const out: [number, number, number, number, number, number, number][] = [], across = Math.round(Math.sqrt(h.coins * h.w / h.d)), rows = Math.ceil(h.coins / across);
  for (let i = 0; i < h.coins; i++) {
    const x = (((i % across) + 0.05 + luck() * 0.9) / across - 0.5) * h.w * 0.96, z = ((Math.floor(i / across) + 0.05 + luck() * 0.9) / rows - 0.5) * h.d * 0.95;
    const steep = luck() < 0.2 ? 1.2 : 0.42;
    out.push([x, h.y + heapTop(x, z, h.w, h.d, h.up) - 0.002, z, (luck() - 0.5) * steep * 2, luck() * 6, (luck() - 0.5) * steep * 2, 0.95 + luck() * 0.4]);
  }
  for (let i = 0; i < h.spilt; i++) { const a = -0.3 - luck() * 2.5, r = 0.62 + luck() ** 2 * 0.7; out.push([Math.cos(a) * r * 1.35, luck() < 0.2 ? 0.024 : 0.006, Math.sin(a) * r, (luck() - 0.5) * 0.24, luck() * 6, (luck() - 0.5) * 0.24, 1.05]); }
  return out;
}
