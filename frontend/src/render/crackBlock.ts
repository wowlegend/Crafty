// The cracks of mendedGold.ts as numbers: a block of SIDE cubed points that repeats through space, two bytes each, how far
// the point is from the nearest crack and a noise that ruffles how gold rises. A stone breaks between the points it broke
// from, so the cracks are the walls between scattered seeds, bent a little. PURE; render/crackWorker.ts runs it.
export const SIDE = 96;
const CELLS = 4;

const hash = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
const mod = (v: number, n: number) => ((v % n) + n) % n;

/** A noise that repeats `n` times a side, 0..1, from its lattice's own numbers. */
function noise(n: number, seed: number) {
  const at = Float32Array.from({ length: n ** 3 }, (_, i) => hash(seed + i));
  const s = (t: number) => t * t * (3 - 2 * t), lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  return (x: number, y: number, z: number) => {
    const ix = Math.floor(x * n), iy = Math.floor(y * n), iz = Math.floor(z * n), fx = s(x * n - ix), fy = s(y * n - iy), fz = s(z * n - iz);
    const jx = (ix + 1) % n, y0 = iy * n, y1 = ((iy + 1) % n) * n, z0 = iz * n * n, z1 = ((iz + 1) % n) * n * n;
    return lerp(lerp(lerp(at[ix + y0 + z0], at[jx + y0 + z0], fx), lerp(at[ix + y1 + z0], at[jx + y1 + z0], fx), fy), lerp(lerp(at[ix + y0 + z1], at[jx + y0 + z1], fx), lerp(at[ix + y1 + z1], at[jx + y1 + z1], fx), fy), fz);
  };
}

/** The whole block: `tile` metres across, distances told up to `reach` metres. */
export function crackBlock(tile: number, reach: number): Uint8Array {
  const out = new Uint8Array(SIDE ** 3 * 2), step = tile / CELLS, cells = CELLS ** 3;
  const bend = [noise(10, 11), noise(10, 1057), noise(10, 2091)], slow = noise(4, 3023), quick = noise(11, 4071);
  const seeds = Float32Array.from({ length: cells * 3 }, (_, i) => hash(i * 1.37 + 0.17));
  // A stone does not break along every line: some walls are whole.
  const whole = Uint8Array.from({ length: cells * cells }, (_, i) => { const a = i % cells, b = Math.floor(i / cells); return hash((a + b) * 0.731 + a * b * 0.0137) < 0.3 ? 1 : 0; });
  const px = new Float32Array(27), py = new Float32Array(27), pz = new Float32Array(27), id = new Uint8Array(27);
  let o = 0;
  for (let k = 0; k < SIDE; k++) for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) {
    const u = i / SIDE, v = j / SIDE, w = k / SIDE;
    const x = u * CELLS + (bend[0](u, v, w) - 0.5) * 0.3, y = v * CELLS + (bend[1](u, v, w) - 0.5) * 0.3, z = w * CELLS + (bend[2](u, v, w) - 0.5) * 0.3;
    const cx = Math.floor(x), cy = Math.floor(y), cz = Math.floor(z);
    let own = 0, least = Infinity, n = 0;
    for (let c = cz - 1; c <= cz + 1; c++) for (let b = cy - 1; b <= cy + 1; b++) for (let a = cx - 1; a <= cx + 1; a++, n++) {
      const s = id[n] = mod(a, CELLS) + CELLS * (mod(b, CELLS) + CELLS * mod(c, CELLS));
      const dx = px[n] = a + seeds[s * 3] - x, dy = py[n] = b + seeds[s * 3 + 1] - y, dz = pz[n] = c + seeds[s * 3 + 2] - z, d = dx * dx + dy * dy + dz * dz;
      if (d < least) { least = d; own = n; }
    }
    let d = reach / step;
    for (let m = 0; m < 27; m++) {
      if (m === own || whole[id[own] + cells * id[m]]) continue;
      const ex = px[m] - px[own], ey = py[m] - py[own], ez = pz[m] - pz[own], l = Math.sqrt(ex * ex + ey * ey + ez * ez);
      d = Math.min(d, ((px[own] + px[m]) * ex + (py[own] + py[m]) * ey + (pz[own] + pz[m]) * ez) / (2 * l));
    }
    out[o++] = Math.round(((d * step) / reach) * 255);
    out[o++] = Math.round(255 * (0.65 * slow(u, v, w) + 0.35 * quick(u, v, w)));
  }
  return out;
}
