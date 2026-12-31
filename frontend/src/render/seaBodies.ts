// seaBodies.ts: the bodies of what swims (render/Shoals.tsx), a metre long or, for a manta, across, the nose toward -z. `color` holds how far down its
// side a corner is, how much of a mark, how much of its eye, and how thin (a fin): shoalMaterial.ts paints from that.

export interface SeaBody { p: number[]; n: number[]; c: number[]; index: number[] }
function body() {
  const p: number[] = [], n: number[] = [], c: number[] = [], index: number[] = [];
  const put = (x: number, y: number, z: number, nx: number, ny: number, nz: number, down: number, bar: number, eye: number, thin: number) => { p.push(x, y, z); n.push(nx, ny, nz); c.push(down, bar, eye, thin); return p.length / 3 - 1; };
  /** A ball drawn out to `size`, painted by `look(up, x, z)`: how far down and how much of a mark. */
  const ball = (at: readonly number[], size: readonly number[], rings: number, sides: number, look: (up: number, x: number, z: number) => readonly [number, number], eye = 0) => {
    const first = p.length / 3;
    for (let i = 0; i <= rings; i++) for (let j = 0; j < sides; j++) {
      const v = (i / rings) * Math.PI, a = (j / sides) * Math.PI * 2, x = Math.sin(v) * Math.cos(a), y = Math.sin(v) * Math.sin(a), z = -Math.cos(v);
      put(at[0]! + x * size[0]!, at[1]! + y * size[1]!, at[2]! + z * size[2]!, x / size[0]!, y / size[1]!, z / size[2]!, ...look(y, x, z), eye, 0);
    }
    for (let i = 0; i < rings; i++) for (let j = 0; j < sides; j++) { const a = first + i * sides + j, b = first + i * sides + ((j + 1) % sides); index.push(a, a + sides, b, b, a + sides, b + sides); }
  };
  return { p, n, c, index, put, ball };
}
const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** One fish a metre long, its nose toward -z: a body of rings, a forked tail and fins. */
export function fishBody(): SeaBody {
  const { p, n, c, index, put } = body(), SIDES = 8, RINGS = 9;
  const bar = (z: number) => Math.max(0, Math.sin(z * 21 + 1.2)) ** 0.7;
  for (let i = 0; i <= RINGS; i++) {
    const u = i / RINGS, z = -0.5 + u * 0.74, full = u < 0.36 ? Math.sin((u / 0.36) * Math.PI * 0.5) ** 0.7 : 1 - 0.85 * ((u - 0.36) / 0.64) ** 1.4;
    for (let j = 0; j < SIDES; j++) {
      const a = ((j + 0.5) / SIDES) * Math.PI * 2, s = Math.sin(a), k = Math.cos(a);
      put(k * full * 0.075, s * full * 0.15, z, k, s * 0.5, u < 0.3 ? -0.5 : 0.2, Math.min(1, Math.max(0, 0.75 - s * 0.95)), u > 0.18 ? bar(z) : 0, 0, 0);
    }
  }
  for (let i = 0; i < RINGS; i++) for (let j = 0; j < SIDES; j++) { const a = i * SIDES + j, b = i * SIDES + ((j + 1) % SIDES); index.push(a, a + SIDES, b, b, a + SIDES, b + SIDES); }
  const fin = (points: readonly (readonly [number, number])[], down: number, x = 0) => { const at = points.map(([z, y]) => put(x, y, z, 0.8, 0.5, 0, down, 0.6, 0, 1)); for (let i = 1; i + 1 < at.length; i++) index.push(at[0]!, at[i]!, at[i + 1]!); };
  fin([[0.2, 0], [0.24, 0.03], [0.5, 0.2], [0.4, 0.02], [0.4, -0.02], [0.5, -0.2], [0.24, -0.03]], 0.4);
  fin([[-0.18, 0.13], [-0.02, 0.235], [0.16, 0.13], [0.1, 0.08]], 0.1);
  fin([[0.02, -0.12], [0.14, -0.2], [0.18, -0.07]], 0.5);
  for (const s of [-1, 1]) {
    const a = put(s * 0.06, -0.03, -0.22, s, 0.3, 0, 0.7, 0, 0, 1), b = put(s * 0.15, -0.06, -0.08, s, 0.3, 0, 0.7, 0, 0, 1), d = put(s * 0.07, -0.09, -0.12, s, 0.3, 0, 0.7, 0, 0, 1);
    index.push(a, b, d);
    const mid = put(s * 0.068, 0.035, -0.395, s, 0.2, -0.3, 1, 0, 1, 0), ring = Array.from({ length: 6 }, (_, k) => { const q = (k / 6) * Math.PI * 2; return put(s * 0.056, 0.035 + Math.sin(q) * 0.03, -0.395 + Math.cos(q) * 0.024, s, 0.2, -0.3, 1, 0, 1, 0); });
    for (let k = 0; k < 6; k++) index.push(mid, ring[k]!, ring[(k + 1) % 6]!);
  }
  return { p, n, c, index };
}

/** A manta ray: two wings that are nearly all of it, dark above and white below, horns before its mouth and a whip of a tail. */
export function mantaBody(): SeaBody {
  const { p, n, c, index, put, ball } = body(), ACROSS = 20, LONG = 7;
  for (const top of [1, 0]) {
    const first = p.length / 3;
    for (let i = 0; i <= ACROSS; i++) for (let j = 0; j <= LONG; j++) {
      const x = i / ACROSS - 0.5, out = Math.abs(x) * 2, t = j / LONG;
      const front = -0.26 + 0.05 * smooth(0.16, 0, out) + 0.36 * out ** 1.8, chord = (0.43 - 0.08 * smooth(0, 0.3, out)) * (1 - out ** 1.35) + 0.012, z = front + chord * t;
      const thick = 0.075 * (1 - out) ** 1.35 * Math.sin(Math.PI * Math.min(1, 0.06 + t * 0.94)) ** 0.7 + 0.003, y = top ? thick : -thick * 0.6;
      // Two pale patches on its shoulders, and grey along the edge of what is white below.
      const patch = smooth(0.09, 0.03, Math.hypot(out * 0.5 - 0.13, (z + 0.12) * 0.8)), edge = smooth(0.7, 1, out) * 0.55 + smooth(0.8, 1, t) * 0.3;
      put(x, y, z, x * 0.9, top ? 1 : -1, (t - 0.4) * 0.35, top ? 0 : 1 - edge, top ? patch : 0, 0, smooth(0.5, 1, out) * 0.5);
    }
    for (let i = 0; i < ACROSS; i++) for (let j = 0; j < LONG; j++) { const a = first + i * (LONG + 1) + j, b = a + LONG + 1; index.push(a, a + 1, b, b, a + 1, b + 1); }
  }
  for (const s of [-1, 1]) {
    const at = [[0.055, -0.24], [0.085, -0.22], [0.08, -0.33], [0.06, -0.335]].map(([x, z]) => put(s * x!, -0.008, z!, 0, 1, 0, 0.1, 0, 0, 0.5));
    index.push(at[0]!, at[1]!, at[2]!, at[0]!, at[2]!, at[3]!);
    ball([s * 0.098, 0.012, -0.215], [0.011, 0.01, 0.014], 4, 6, () => [0, 0], 1);
  }
  const tail = [0.012, 0.007, 0.004, 0.0015].map((w, k) => { const z = 0.14 + k * 0.14; return [put(-w, 0, z, -0.5, 1, 0, 0, 0, 0, 0), put(w, 0, z, 0.5, 1, 0, 0, 0, 0, 0), put(0, w, z, 0, 1, 0, 0, 0, 0, 0)] as const; });
  for (let k = 0; k < 3; k++) for (let e = 0; e < 3; e++) { const f = (e + 1) % 3, a = tail[k]!, b = tail[k + 1]!; index.push(a[e]!, b[e]!, a[f]!, a[f]!, b[e]!, b[f]!); }
  return { p, n, c, index };
}

/** A sea turtle: a shell of plates, a blunt head, and long front flippers it flies with. */
export function turtleBody(): SeaBody {
  const { p, n, c, index, put, ball } = body();
  // The seams between the plates.
  const plate = (x: number, z: number) => { const u = Math.abs(((z * 2 + 9) % 1) - 0.5), v = Math.abs(((Math.abs(x) * 1.5 + 0.02) % 1) - 0.5); return Math.max(smooth(0.2, 0.05, u), smooth(0.16, 0.04, v)); };
  ball([0, 0, 0.04], [0.27, 0.135, 0.36], 26, 26, (up, x, z) => [up > 0.05 ? 0.12 : smooth(0.05, -0.25, up), up > 0 ? plate(x, z) : 0]);
  ball([0, 0.01, -0.41], [0.07, 0.062, 0.105], 8, 10, (up, x, z) => [up > -0.2 ? 0.45 : 0.9, up > 0 ? smooth(0.55, 0.9, Math.sin(x * 9) * Math.sin(z * 8)) * 0.6 : 0]);
  for (const s of [-1, 1]) {
    ball([s * 0.058, 0.028, -0.455], [0.012, 0.014, 0.014], 4, 6, () => [0, 0], 1);
    for (const [root, tip, wide, back] of [[[0.2, -0.2], [0.62, 0.06], 0.16, 0], [[0.16, 0.3], [0.31, 0.46], 0.12, 1]] as const) {
      const STEPS = 7, first = p.length / 3;
      for (let i = 0; i <= STEPS; i++) {
        const t = i / STEPS, bow = back ? 0 : -0.07 * Math.sin(Math.PI * t), x = root[0] + (tip[0] - root[0]) * t, z = root[1] + (tip[1] - root[1]) * t + bow, w = wide * (0.55 + 0.6 * Math.sin(Math.PI * Math.min(1, 0.25 + t * 0.6))) * (1 - 0.82 * t * t), scale = i % 2 ? 0.75 : 0.35;
        for (const [k, y] of [[-0.45, 0], [0, 0.014], [0.55, 0], [0, -0.012]] as const) put(s * x, -0.035 + y * (1 - t * 0.7), z + k * w, 0, y < 0 ? -1 : 1, k * 0.3, y < 0 ? 0.95 : 0.4, y < 0 ? 0 : scale, 0, 0.35);
      }
      for (let i = 0; i < STEPS; i++) for (let k = 0; k < 4; k++) { const a = first + i * 4 + k, b = first + i * 4 + ((k + 1) % 4); index.push(a, b, a + 4, b, b + 4, a + 4); }
    }
  }
  return { p, n, c, index };
}

/** A dolphin a metre long, or an orca. `color` holds its own paint (linear) and, in w, how much it shines. */
export function podBody(orca: boolean): SeaBody {
  const { p, n, c, index } = body(), SIDES = 20, RINGS = 34;
  const put = (x: number, y: number, z: number, nx: number, ny: number, nz: number, rgb: readonly number[], shine: number) => { p.push(x, y, z); n.push(nx, ny, nz); c.push(rgb[0]!, rgb[1]!, rgb[2]!, shine); return p.length / 3 - 1; };
  const BACK = orca ? [0.006, 0.007, 0.01] : [0.07, 0.13, 0.2], SIDE = orca ? BACK : [0.3, 0.42, 0.52], BELLY = orca ? [0.86, 0.87, 0.86] : [0.92, 0.9, 0.88], EYE = [0.004, 0.004, 0.005], SADDLE = [0.24, 0.26, 0.29];
  const mixed = (a: readonly number[], b: readonly number[], t: number) => a.map((v, k) => v + (b[k]! - v) * t);
  // How thick it is from the tip of its beak (0) to the root of its flukes (1), and where its middle runs.
  const beak = orca ? 0.02 : 0.06, girth = orca ? 0.125 : 0.105;
  const thick = (u: number) => {
    const head = orca ? smooth(-0.03, 0.2, u) ** 0.62 : u < beak ? 0.3 * Math.sqrt(Math.max(0, u / beak)) + 0.04 * (u / beak) : 0.34 + 0.38 * smooth(beak - 0.01, beak + 0.06, u) + 0.28 * smooth(beak + 0.03, 0.34, u);
    return Math.max(0.004, girth * head * (1 - 0.86 * smooth(0.4, 0.97, u)));
  };
  const paint = (u: number, up: number) => {
    if (orca) {
      // White under the chin and belly, a lobe of it up each flank behind, an oval behind each eye, grey behind the fin.
      const lobe = smooth(0.5, 0.56, u) * smooth(0.76, 0.7, u) * 0.75, white = Math.max(smooth(-0.62, -0.72, up - lobe) * smooth(0.02, 0.05, u) * smooth(0.86, 0.8, u), smooth(1, 0.72, Math.hypot((u - 0.185) / 0.055, (up - 0.3) / 0.2)));
      return mixed(mixed(BACK, SADDLE, smooth(1, 0.5, Math.hypot((u - 0.5) / 0.075, (up - 0.85) / 0.35))), BELLY, white);
    }
    // A dark cape, grey flanks and a pale belly, a dark line from beak to eye.
    const cape = smooth(0.3, 0.7, up + 0.22 * Math.sin(u * 7 + 0.6)), under = smooth(-0.05, -0.4, up - 0.12 * Math.sin(u * 9));
    return mixed(mixed(mixed(SIDE, BACK, cape), BELLY, under), BACK, smooth(0.09, 0.03, Math.abs(up - 0.02 - (u - 0.12) * 1.2)) * smooth(0.18, 0.15, u) * smooth(0.05, 0.08, u) * 0.8);
  };
  const LONG = 0.93, at = (u: number) => -0.5 + u * LONG, drop = (u: number) => (orca ? 0 : -0.016 * smooth(0.14, 0.02, u));
  for (let i = 0; i <= RINGS; i++) {
    const u = (i / RINGS) ** 1.25, w = thick(u), e = 0.012, slope = (thick(Math.min(1, u + e)) - thick(Math.max(0, u - e))) / (2 * e * LONG);
    const flat = 1 - 0.55 * smooth(0.62, 0.95, u); // its tail stock is a blade on edge
    for (let j = 0; j < SIDES; j++) {
      const a = (j / SIDES) * Math.PI * 2, x = Math.cos(a), y = Math.sin(a);
      put(x * w * flat * 0.94, y * w * 1.06 + drop(u), at(u), x / flat, y, -slope, paint(u, y), 1);
    }
  }
  for (let i = 0; i < RINGS; i++) for (let j = 0; j < SIDES; j++) { const a = i * SIDES + j, b = i * SIDES + ((j + 1) % SIDES); index.push(a, a + SIDES, b, b, a + SIDES, b + SIDES); }
  /** A fin: ribs from `from` to `to`, each `chord` long at its root, swept as they go; `flat` one lies level. */
  const fin = (root: readonly [number, number, number], out: readonly [number, number, number], chord: number, sweep: number, thickness: number, rgb: readonly number[], under: readonly number[], blunt = 0) => {
    const STEPS = 8, first = p.length / 3, len = Math.hypot(...out), side = [out[1] / len, -out[0] / len, 0] as const; // across it
    for (let i = 0; i <= STEPS; i++) {
      const t = i / STEPS, w = chord * (blunt ? 1 - t ** 3.2 : (1 - t) ** 1.15) + 0.004, back = sweep * t ** 1.5, h = thickness * (1 - t * 0.85);
      for (const [k, s] of [[0, 0], [0.32, 1], [1, 0], [0.32, -1]] as const) put(root[0] + out[0] * t + side[0] * h * s, root[1] + out[1] * t + side[1] * h * s, root[2] + back + k * w, side[0] * (s || 0.4), side[1] * (s || 0.4), k === 0 ? -0.7 : k === 1 ? 0.5 : 0, side[1] * s < -0.3 ? under : rgb, 0.7);
    }
    for (let i = 0; i < STEPS; i++) for (let k = 0; k < 4; k++) { const a = first + i * 4 + k, b = first + i * 4 + ((k + 1) % 4); index.push(a, b, a + 4, b, b + 4, a + 4); }
  };
  if (orca) fin([0, 0.112, -0.085], [0, 0.2, 0], 0.13, 0.085, 0.012, BACK, BACK);
  else fin([0, 0.09, -0.02], [0, 0.1, 0], 0.13, 0.115, 0.01, BACK, BACK);
  for (const s of [-1, 1]) {
    if (orca) fin([s * 0.095, -0.065, -0.29], [s * 0.15, -0.075, 0], 0.12, 0.05, 0.012, BACK, BACK, 1);
    else fin([s * 0.075, -0.058, -0.27], [s * 0.105, -0.075, 0], 0.075, 0.095, 0.009, BACK, BACK);
    fin([s * 0.004, 0, at(1) - 0.075], [s * (orca ? 0.16 : 0.145), 0, 0], 0.1, 0.075, 0.009, BACK, orca ? BELLY : SIDE);
    // The eye.
    const u = orca ? 0.13 : 0.148, w = thick(u), first = p.length / 3, r = orca ? 0.006 : 0.0085;
    put(s * w * 0.975, 0.005 + drop(u), at(u), s, 0.1, 0, EYE, 1.6);
    for (let k = 0; k < 8; k++) { const q = (k / 8) * Math.PI * 2; put(s * w * 0.945, 0.005 + drop(u) + Math.sin(q) * r, at(u) + Math.cos(q) * r * 1.2, s, 0.1, 0, EYE, 1.6); }
    for (let k = 0; k < 8; k++) index.push(first, first + 1 + k, first + 1 + ((k + 1) % 8));
  }
  return { p, n, c, index };
}

/** A jellyfish a metre across: a ribbed bell, four frilled arms under it and a skirt of threads. `color` w is 1 for the bell alone, which closes. */
export function jellyBody(): SeaBody {
  const { p, n, c, index, put } = body(), SIDES = 24, RINGS = 8;
  for (let i = 0; i <= RINGS; i++) for (let j = 0; j < SIDES; j++) {
    const v = i / RINGS, a = (j / SIDES) * Math.PI * 2, scallop = 1 + (j % 3 === 0 ? 0.05 : 0) * v ** 4, r = 0.5 * Math.sin(v * Math.PI * 0.56) ** 0.85 * scallop, y = 0.36 * Math.cos(v * Math.PI * 0.56) - (j % 3 === 0 ? 0.03 * v ** 6 : 0);
    put(Math.cos(a) * r, y, Math.sin(a) * r, Math.cos(a) * v, 1.1 - v, Math.sin(a) * v, v * v, j % 3 === 0 ? 0.25 + 0.75 * v : i === RINGS ? 0.8 : 0, 0, 1);
  }
  for (let i = 0; i < RINGS; i++) for (let j = 0; j < SIDES; j++) { const a = i * SIDES + j, b = i * SIDES + ((j + 1) % SIDES); index.push(a, b, a + SIDES, b, b + SIDES, a + SIDES); }
  /** A ribbon that hangs from (x, z), `wide` across the way `a` faces, frilled by `frill`. */
  const ribbon = (x: number, z: number, a: number, long: number, wide: number, frill: number, steps: number, mark: number) => {
    const first = p.length / 3;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, w = wide * (1 - t * 0.8), f = frill * Math.sin(i * 1.9), y = 0.06 - t * long;
      for (const s of [-1, 1]) put(x + Math.cos(a) * w * s - Math.sin(a) * f * s, y, z + Math.sin(a) * w * s + Math.cos(a) * f * s, -Math.sin(a), 0.2, Math.cos(a), 1 - t * 0.5, mark * (1 - t), 0, 0.5);
    }
    for (let i = 0; i < steps; i++) { const k = first + i * 2; index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  };
  for (let k = 0; k < 4; k++) { const a = (k / 4) * Math.PI * 2 + 0.4; ribbon(Math.cos(a) * 0.09, Math.sin(a) * 0.09, a, 1.15 + (k % 2) * 0.3, 0.075, 0.05, 12, 0.9); }
  for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; ribbon(Math.cos(a) * 0.4, Math.sin(a) * 0.4, a + 1.2, 1.3 + ((k * 7) % 5) * 0.16, 0.008, 0, 7, 0.3); }
  return { p, n, c, index };
}
