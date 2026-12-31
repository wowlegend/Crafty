// herdFlesh.ts: what lies under the skin of a beast one stands beside (herdShape.ts): its barrel, neck and legs melt into each other, and shoulder, ribs, haunch and cheek stand out
// of it. A point of its skin is put where they say, and turned as they turn.

/** A ring of a limb: its middle, how wide it is to each side, how far it reaches up and down from there. */
export type Bone = readonly (readonly [y: number, z: number, wide: number, up: number, down: number])[];
/** A limb, `x` to either side of the middle, and over how much it melts into what it stands on. */
export interface Part { bone: Bone; x: number; melts: number }
/** What stands out of the skin by `out` metres, or lies in it: round (y, z), or along the way from there to a second place; `wide` is how far it runs out. */
export type Relief = readonly [y: number, z: number, out: number, wide: number, y1?: number, z1?: number];

/** How far off the skin of one limb is: under nought inside it. */
function limb({ bone, x: off }: Part, x: number, y: number, z: number) {
  let best = 1e3;
  for (let i = 1; i < bone.length; i++) {
    const a = bone[i - 1]!, b = bone[i]!, dy = b[0] - a[0], dz = b[1] - a[1], l2 = dy * dy + dz * dz;
    if (l2 < 1e-9) continue;
    const py = y - a[0], pz = z - a[1], t = (py * dy + pz * dz) / l2, k = t < 0 ? 0 : t > 1 ? 1 : t, l = Math.sqrt(l2);
    // Across the bone, to its back or its belly, and round a bend; at either end it is cut off flat.
    const s = dz < -Math.abs(dy) ? -1 : 1, v = ((py - dy * k) * dz - (pz - dz * k) * dy) / l * s, past = (t - k) * l, flat = (t < 0 && i === 1) || (t > 1 && i === bone.length - 1), h = flat ? v : Math.hypot(v, past);
    const wide = a[2] + (b[2] - a[2]) * k, tall = v > 0 ? a[3] + (b[3] - a[3]) * k : a[4] + (b[4] - a[4]) * k, q = x - off, n = Math.sqrt((q / wide) ** 2 + (h / tall) ** 2), r = Math.hypot(q, h);
    const near = n < 1e-6 ? -Math.min(wide, tall) : r - r / n, far = flat ? Math.hypot(Math.max(near, 0), past) : near;
    if (far < best) best = far;
  }
  return best;
}
const meet = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };

export function flesh(parts: readonly Part[], relief: readonly Relief[]) {
  const at = (px: number, y: number, z: number) => {
    const x = Math.abs(px);
    let d = 1e3;
    for (const p of parts) d = d > 900 ? limb(p, x, y, z) : meet(d, limb(p, x, y, z), p.melts);
    return d > 0.12 ? d : d - stands(x, y, z);
  };
  const stands = (px: number, y: number, z: number) => {
    const aside = Math.min(1, Math.abs(px) / 0.05);
    let more = 0;
    for (const [y0, z0, out, wide, y1, z1] of relief) {
      let ey = y - y0, ez = z - z0;
      if (y1 !== undefined && z1 !== undefined) { const wy = y1 - y0, wz = z1 - z0, k = Math.max(0, Math.min(1, (ey * wy + ez * wz) / (wy * wy + wz * wz))); ey -= wy * k; ez -= wz * k; }
      const r = (ey * ey + ez * ez) / (wide * wide);
      if (r < 6) more += out * aside * Math.exp(-r);
    }
    return more;
  };
  const E = 0.004;
  const turn = (x: number, y: number, z: number): [number, number, number] => {
    const gx = at(x + E, y, z) - at(x - E, y, z), gy = at(x, y + E, z) - at(x, y - E, z), gz = at(x, y, z + E) - at(x, y, z - E), l = Math.hypot(gx, gy, gz) || 1;
    return [gx / l, gy / l, gz / l];
  };
  return {
    turn,
    /** How far the skin stands out there from what it lies on; under nought in a hollow. */
    stands,
    /** How far off the skin of all but limb `own` is. */
    apart: (own: number, x: number, y: number, z: number) => parts.reduce((d, p, i) => (i === own ? d : Math.min(d, limb(p, Math.abs(x), y, z))), 1e3),
    /** The place of the skin nearest (x, y, z), by a few steps. */
    skin(x: number, y: number, z: number): [number, number, number] {
      for (let i = 0; i < 4; i++) {
        const d = at(x, y, z);
        if (Math.abs(d) < 5e-4) break;
        const [nx, ny, nz] = turn(x, y, z), go = Math.max(-0.06, Math.min(0.06, d));
        x -= nx * go; y -= ny * go; z -= nz * go;
      }
      return [x, y, z];
    },
  };
}
