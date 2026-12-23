// jaw.mjs: the gate in Skull Rock's mouth, carved: a row of long teeth that sinks into the ground, and the jaw that stays, whose own short
// teeth close between them. 6 m from post to post. Stone, so it wears render/surface.ts's rock and only its shade is baked.
import { Mesh, clamp, clay, mix, random, smooth } from '../ship/kit.mjs';

const STONE = (hex) => { const n = parseInt(hex.slice(1), 16), l = (x) => { x /= 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return { row: 'paint', v0: 0, vh: 1, m: 1, tint: [l(n >> 16), l((n >> 8) & 255), l(n & 255)] }; };
const BONE = STONE('#efe2c0'), ROOT = STONE('#a08c66'), JAW = STONE('#a79f90'), MOSS = STONE('#6f8a4a');
const blend = (a, b, k) => ({ ...a, tint: a.tint.map((x, i) => mix(x, b.tint[i], clamp(k))) });
const smin = (a, b, k) => { const h = Math.max(0, k - Math.abs(a - b)) / k; return Math.min(a, b) - h * h * k * 0.25; };
const lump = (x, y, z, k = 0) => Math.sin(x * 2.3 + k) * Math.sin(y * 1.9 + k * 1.7) * Math.sin(z * 2.6 - k) + 0.4 * Math.sin(x * 5.9 - k) * Math.sin(y * 5.1 + k) * Math.sin(z * 6.3 + k);
/** A tooth: `c` its root's middle, `h` how tall (down when negative), `w` and `d` half as wide and deep, `lean` metres its tip strays. */
const tooth = (x, y, z, [cx, cy, cz, h, w, d, lean]) => {
  const k = (y - cy) / h, t = clamp(k), px = x - cx - lean * t * t, pz = z - cz - 0.12 * Math.sin(t * 2.4), s = 1 - 0.18 * t - 0.72 * t ** 3.4;
  const r = Math.hypot(px / (w * s), pz / (d * s)), side = (r - 1) * Math.min(w, d) * s, end = Math.max(-k, k - 1) * Math.abs(h);
  return -smin(-side, -end, 0.25) + 0.012 * lump(x * 3, y * 1.2, z * 3);
};
const cracks = (x, y, z) => 0.02 * Math.max(0, 1 - Math.abs(Math.sin(x * 3.1 + 0.9 * Math.sin(y * 1.7) + z)) * 14);

export function jaw() {
  const luck = random(5), low = [], high = [], n = 6;
  for (let i = 0; i < n; i++) { const x = mix(-2.5, 2.5, i / (n - 1)), out = Math.abs(i - 2.5) / 2.5; low.push([x, -0.6, -0.05 + 0.12 * (i % 2), 4.9 + 0.35 * luck() - 0.5 * (1 - out) + (i === 1 || i === 4 ? 0.35 : 0), 0.47 + 0.05 * luck(), 0.4, (luck() - 0.5) * 0.25]); }
  for (let i = 0; i <= n; i++) { const x = mix(-3, 3, i / n); high.push([x, 5.5 - 0.1 * x * x * 0.4, 0.1, i % n ? -1.35 - 0.35 * luck() : -2.1, 0.42, 0.36, (luck() - 0.5) * 0.1]); }
  const teeth = new Mesh();
  for (const t of low) teeth.add(clay((x, y, z) => tooth(x, y, z, t) + cracks(x, y, z), [t[0] - 0.75, -0.9, -0.75], [t[0] + 0.75, 5.4, 0.75], 0.115, BONE, { keep: 0.5, tint: (p) => blend(BONE, ROOT, 1 - smooth(-0.3, 1.5, p.y + 0.3 * Math.sin(p.x * 7))) }));
  // the gum they stand in goes down with them
  teeth.add(clay((x, y, z) => { const q = Math.hypot((y + 0.15) / 0.5, z / 0.62) - 1 + 0.1 * lump(x, y, z, 2); return Math.max(q * 0.5, Math.abs(x) - 3); }, [-3.2, -0.9, -0.95], [3.2, 0.65, 0.95], 0.15, JAW, { keep: 0.5 }));
  const frame = new Mesh();
  // an arch of jawbone: down both sides, thick in the middle, a brow over it
  const arch = (x, y, z) => {
    const a = Math.abs(x), top = 5.75 + 0.55 * (1 - (a / 3.7) ** 2), post = Math.hypot((a - 3.62 - 0.12 * Math.sin(y * 1.1)) / 0.72, z / 0.85) - 1, beam = Math.hypot((y - top) / 0.85, (z + 0.02) / 0.95) - 1;
    const p = Math.max(post * 0.75, y - 6.0, -1.2 - y), b = Math.max(beam * 0.85, a - 4.1), brow = Math.hypot((y - top - 0.55) / 0.34, (z + 0.75) / 0.42) - 1;
    return smin(smin(p, b, 0.7), Math.max(brow * 0.35, a - 3.3), 0.4) + 0.075 * lump(x, y, z, 1) + 0.03 * lump(x * 2.7, y * 2.7, z * 2.7, 4) + cracks(x * 0.7, y, z * 0.8);
  };
  frame.add(clay(arch, [-4.8, -1.4, -1.5], [4.8, 7.4, 1.3], 0.17, JAW, { keep: 0.42, tint: (p) => blend(blend(JAW, MOSS, 1.4 * smooth(5.9, 7.0, p.y + 0.5 * Math.sin(p.x * 2.6 + p.z * 3))), ROOT, 0.7 * (1 - smooth(-0.4, 1.0, p.y))) }));
  for (const t of high) frame.add(clay((x, y, z) => tooth(x, y, z, t) + cracks(x, y, z), [t[0] - 0.7, t[1] + t[3] - 0.25, -0.65], [t[0] + 0.7, t[1] + 0.3, 0.75], 0.11, BONE, { keep: 0.5, tint: (p) => blend(BONE, ROOT, smooth(4.6, 5.4, p.y)) }));
  // Laid from three sides in the game: it carries no place on the sheet.
  return { jaw: frame, 'jaw-teeth': teeth };
}
