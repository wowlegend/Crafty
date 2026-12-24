// tracksSheet.ts: the prints of four feet in loose ground (scatter/tracksLook.ts), side by side.
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const smoothstep = (v: number, a: number, b: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** What made it: a boot, a paw, a cloven hoof, the point of a thin leg. */
export const FEET = ['boot', 'paw', 'hoof', 'point'] as const;
export type Foot = (typeof FEET)[number];
/** Each foot as rounds pressed into the ground: middle and half-widths, across and along, in halves of its length. */
const PRESSED: Readonly<Record<Foot, readonly (readonly [number, number, number, number])[]>> = {
  boot: [[0.03, 0.34, 0.37, 0.6], [0, -0.1, 0.24, 0.5], [-0.02, -0.66, 0.29, 0.33]],
  paw: [[0, -0.32, 0.46, 0.38], [-0.58, 0.18, 0.19, 0.27], [-0.22, 0.56, 0.2, 0.3], [0.22, 0.56, 0.2, 0.3], [0.58, 0.18, 0.19, 0.27]],
  hoof: [[-0.25, 0, 0.2, 0.78], [0.25, 0, 0.2, 0.78]],
  point: [[0, 0, 0.5, 0.62]],
};
export const SIDE = 96, REACH = 1.5;

/** The four feet side by side: which way the print slopes, across and along; how deep; and how much of the ground it has changed. */
export function tracks() {
  const w = SIDE * FEET.length, high = new Float32Array(w * SIDE), hollow = new Float32Array(w * SIDE), changed = new Float32Array(w * SIDE), px = new Uint8Array(w * SIDE * 4);
  FEET.forEach((foot, f) => {
    for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) {
      const x = ((i + 0.5) / SIDE * 2 - 1) * REACH, z = ((j + 0.5) / SIDE * 2 - 1) * REACH, o = j * w + f * SIDE + i;
      // Loose ground never breaks along a clean line.
      const crumbles = 0.024 * Math.sin(x * 13 + f) * Math.sin(z * 11 + 2) + 0.012 * Math.sin(x * 29 + z * 17);
      let d = 9;
      for (const [cx, cz, rx, rz] of PRESSED[foot]) d = Math.min(d, (Math.hypot((x - cx) / rx, (z - cz) / rz) - 1) * Math.min(rx, rz));
      d += crumbles;
      const deep = 1 - smoothstep(d, foot === 'boot' ? -0.2 : -0.11, 0.05), rim = Math.exp(-(((d - 0.17) / 0.12) ** 2)) * (0.75 - 0.25 * Math.sign(z) * Math.min(1, Math.abs(z)));
      hollow[o] = deep;
      high[o] = rim * 0.45 - deep;
      changed[o] = Math.max(deep, Math.min(1, rim * 1.15)) * (1 - smoothstep(Math.max(Math.abs(x), Math.abs(z)), REACH * 0.86, REACH * 0.97));
    }
  });
  for (let j = 0; j < SIDE; j++) for (let i = 0; i < w; i++) {
    const o = j * w + i, at = (x: number, z: number) => high[Math.min(SIDE - 1, Math.max(0, j + z)) * w + Math.min(w - 1, Math.max(0, i + x))], k = SIDE / REACH / 4 / 6;
    px[o * 4] = clamp(0.5 - (at(1, 0) - at(-1, 0)) * k / 2, 0, 1) * 255;
    px[o * 4 + 1] = clamp(0.5 - (at(0, 1) - at(0, -1)) * k / 2, 0, 1) * 255;
    px[o * 4 + 2] = hollow[o] * 255; px[o * 4 + 3] = changed[o] * 255;
  }
  return px;
}
