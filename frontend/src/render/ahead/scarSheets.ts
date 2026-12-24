// scarSheets.ts: the three pictures of what a slam leaves in the ground (fight/scars.ts).
export const SIDE = 384;

/** Its earth, dark where it is deep (and how much of it there is); which way it slopes; and its cracks alone. */
export function scar() {
  const earth = new Uint8Array(SIDE * SIDE * 4), slope = new Uint8Array(SIDE * SIDE * 4), fire = new Uint8Array(SIDE * SIDE * 4);
  const whose = new Uint8Array(SIDE * SIDE), high = new Float32Array(SIDE * SIDE), bare = new Float32Array(SIDE * SIDE), crack = new Float32Array(SIDE * SIDE);
  let seed = 11;
  const R = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const grain = new Float32Array(33 * 33).map(R), noise = (x: number, y: number) => { // -1 to 1 across the picture, `x` and `y` in its own cells
    const i = Math.floor(x) & 31, j = Math.floor(y) & 31, u = x - Math.floor(x), v = y - Math.floor(y), a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), g = (p: number, q: number) => grain[(q & 31) * 33 + (p & 31)];
    return ((g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b) * 2 - 1;
  };
  /** Everything within `r` of (x, y), in halves of the picture. */
  const about = (x: number, y: number, r: number, f: (o: number, d: number) => void) => {
    const from = (v: number) => Math.max(1, Math.floor(((v - r + 1) / 2) * SIDE)), to = (v: number) => Math.min(SIDE - 2, Math.ceil(((v + r + 1) / 2) * SIDE));
    for (let j = from(y); j <= to(y); j++) for (let i = from(x); i <= to(x); i++) {
      const d = Math.hypot(((i + 0.5) / SIDE) * 2 - 1 - x, ((j + 0.5) / SIDE) * 2 - 1 - y);
      if (d < r) f(j * SIDE + i, d / r);
    }
  };
  // It breaks in plates, small where the blow fell and larger outward, each tipped its own way, up at its outer edge more often than not.
  const plates: { x: number; y: number; dx: number; dy: number; up: number }[] = [];
  for (const [ring, many] of [[0.06, 3], [0.17, 8], [0.29, 13], [0.42, 18], [0.57, 23], [0.75, 27]]) for (let i = 0; i < many; i++) {
    const a = ((i + (R() - 0.5) * 0.75) / many) * 6.283, r = ring * (0.86 + R() * 0.28), tip = (0.1 + R() * 0.45) * (R() < 0.8 ? 1 : -0.6), off = a + (R() - 0.5) * 1.8;
    plates.push({ x: Math.cos(a) * r, y: Math.sin(a) * r, dx: Math.cos(off) * tip, dy: Math.sin(off) * tip, up: (R() - 0.5) * 0.2 });
  }
  for (let j = 1; j < SIDE - 1; j++) {
    for (let i = 1; i < SIDE - 1; i++) {
      const u = i / SIDE, v = j / SIDE, x = u * 2 - 1 + noise(u * 26, v * 26) * 0.024 + noise(u * 61, v * 61) * 0.011, y = v * 2 - 1 + noise(u * 26 + 9, v * 26) * 0.024 + noise(u * 61 + 5, v * 61) * 0.011, o = j * SIDE + i;
      const far = Math.hypot(x, y), r = far * (1 + 0.2 * noise(u * 8, v * 8) + 0.1 * noise(u * 23 + 5, v * 23));
      if (r > 0.95) continue;
      let one = 9, two = 9, on = 0, next = 0;
      for (let k = 0; k < plates.length; k++) { const d = Math.hypot(x - plates[k].x, y - plates[k].y); if (d < one) { two = one; next = on; one = d; on = k; } else if (d < two) { two = d; next = k; } }
      // How open the crack between two of them is: wide at the blow, a hair at the rim, and some there never broke apart.
      const holds = r > 0.24 && (Math.min(on, next) * 31 + Math.max(on, next) * 17) % 10 < 4 ? 0.12 : 1, open = Math.max(0, 0.02 * (1 - r / 0.7)) + 0.0035, edge = (two - one) * 0.5;
      crack[o] = holds * Math.max(0, 1 - (edge / open) ** 2) * Math.min(1, (0.88 - r) * 5);
      bare[o] = Math.max(0, Math.min(1, (0.62 - r) * 5), crack[o] * 0.9);
      high[o] = (-0.3 * Math.max(0, 1 - (r / 0.5) ** 2) + plates[on].up + 0.035 * noise(u * 60, v * 60)) * bare[o];
      whose[o] = on;
    }
  }
  // Clods about it.
  for (let i = 0; i < 130; i++) {
    const a = R() * 6.283, off = 0.2 + 0.7 * R() ** 1.3, r = 0.006 + R() ** 2 * 0.034 * (1.2 - off);
    about(Math.cos(a) * off, Math.sin(a) * off, r, (o, d) => { bare[o] = Math.max(bare[o], Math.min(1, (1 - d) * 3)); high[o] += 0.12 * Math.sqrt(1 - d * d); });
  }
  for (let o = 0; o < SIDE * SIDE; o++) {
    const h = (k: number) => { const p = Math.min(SIDE * SIDE - 1, Math.max(0, o + k)); return high[p] - crack[p] * 0.5; }, at = o * 4;
    const light = Math.max(0.2, (1.02 + high[o] * 0.7 + 0.08 * noise((o % SIDE) * 0.13, Math.floor(o / SIDE) * 0.13) + 0.05 * noise((o % SIDE) * 0.41, Math.floor(o / SIDE) * 0.41)) * (1 - 0.7 * crack[o]));
    earth[at] = earth[at + 1] = earth[at + 2] = Math.min(1, light) * 255; earth[at + 3] = bare[o] * 255;
    const lie = plates[whose[o]], x = (h(-1) - h(1)) * 3 - lie.dx * bare[o], y = (h(-SIDE) - h(SIDE)) * 3 - lie.dy * bare[o], l = Math.hypot(x, y, 1);
    slope[at] = (x / l * 0.5 + 0.5) * 255; slope[at + 1] = (y / l * 0.5 + 0.5) * 255; slope[at + 2] = (0.5 / l + 0.5) * 255; slope[at + 3] = 255;
    fire[at] = fire[at + 1] = fire[at + 2] = crack[o] ** 2.2 * 255; fire[at + 3] = 255;
  }
  return { earth, slope, fire };
}
