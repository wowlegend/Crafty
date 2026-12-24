// A mountain's flank as rain leaves it, on one repeating tile: crests, and between them gullies that run into one another on
// the way down. A few thousand drops run over a tilted plane of rough rock; each cuts where it runs fast and leaves what it
// carries where it slows. The far land lays it on every steep height (farGround.ts), for whose own shape is smooth. Pure.
import { octaves } from './farTextures.ts';

/** How the plane falls, a texel for a texel, toward +v. */
const TILT = 0.85;
const DROPS = 20_000, STEPS = 42;
/** What a drop cuts, spread over the five by five texels round it. */
const CUT = (() => {
  const k: number[] = [];
  for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) k.push(Math.max(0, 2.2 - Math.hypot(i, j)));
  const all = k.reduce((a, b) => a + b);
  return new Float32Array(k.map((v) => v / all));
})();

/** `r` and `g` how the flank leans across and down, `b` 1 in a gully's bed and 0 on a crest, `a` how much sky a point sees. */
export function cragTexture(n: number): Uint8Array<ArrayBuffer> {
  const h = new Float32Array(n * n), w = (i: number) => ((i % n) + n) % n;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const u = i / n, v = j / n;
    h[j * n + i] = octaves(u, v, 3, 5, 401, true) * 17 + octaves(u, v, 2, 3, 577) * 14;
  }
  let seed = 7;
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  for (let d = 0; d < DROPS; d++) {
    let x = random() * n, y = random() * n, dx = 0, dy = 0, speed = 1, water = 1, load = 0;
    for (let s = 0; s < STEPS; s++) {
      const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, i0 = w(i), i1 = w(i + 1), j0 = w(j) * n, j1 = w(j + 1) * n;
      const a = h[j0 + i0]!, b = h[j0 + i1]!, c = h[j1 + i0]!, e = h[j1 + i1]!;
      const gx = (b - a) * (1 - v) + (e - c) * v, gy = (c - a) * (1 - u) + (e - b) * u - TILT;
      dx = dx * 0.1 - gx * 0.9; dy = dy * 0.1 - gy * 0.9;
      const l = Math.sqrt(dx * dx + dy * dy);
      if (l < 1e-6) break;
      dx /= l; dy /= l;
      const was = a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + e * u * v;
      const X = x + dx, Y = y + dy, I = Math.floor(X), J = Math.floor(Y), U = X - I, V = Y - J, I0 = w(I), I1 = w(I + 1), J0 = w(J) * n, J1 = w(J + 1) * n;
      const now = h[J0 + I0]! * (1 - U) * (1 - V) + h[J0 + I1]! * U * (1 - V) + h[J1 + I0]! * (1 - U) * V + h[J1 + I1]! * U * V;
      const fall = now - was - dy * TILT, room = Math.max(-fall * speed * water * 1.1, 0.01);
      if (load > room || fall > 0) {
        const put = fall > 0 ? Math.min(fall, load) : (load - room) * 0.2;
        load -= put;
        h[j0 + i0]! += put * (1 - u) * (1 - v); h[j0 + i1]! += put * u * (1 - v); h[j1 + i0]! += put * (1 - u) * v; h[j1 + i1]! += put * u * v;
      } else {
        const take = Math.min((room - load) * 0.22, -fall);
        for (let q = 0, o = 0; q < 5; q++) { const row = w(Math.round(y) + q - 2) * n; for (let k = 0; k < 5; k++, o++) h[row + w(Math.round(x) + k - 2)]! -= take * CUT[o]!; }
        load += take;
      }
      speed = Math.sqrt(Math.max(0, speed * speed - fall)) * 0.93; water *= 0.985;
      x = X; y = Y;
    }
  }
  // How far a point lies under what is round it, near and wide.
  const mean = (r: number) => {
    const across = new Float32Array(n * n), out = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let s = 0; for (let k = -r; k <= r; k++) s += h[j * n + w(i + k)]!; across[j * n + i] = s / (2 * r + 1); }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let s = 0; for (let k = -r; k <= r; k++) s += across[w(j + k) * n + i]!; out[j * n + i] = s / (2 * r + 1); }
    return out;
  };
  const near = mean(3), wide = mean(11), out = new Uint8Array(n * n * 4), byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const o = j * n + i, here = h[o]!;
    out[o * 4] = byte((h[j * n + w(i - 1)]! - h[j * n + w(i + 1)]!) * 0.2 + 0.5);
    out[o * 4 + 1] = byte((h[w(j - 1) * n + i]! - h[w(j + 1) * n + i]!) * 0.2 + 0.5);
    out[o * 4 + 2] = byte(0.5 + (near[o]! - here) * 0.28 + (wide[o]! - here) * 0.07);
    out[o * 4 + 3] = byte(1 - Math.max(0, (near[o]! - here) * 0.3 + (wide[o]! - here) * 0.09));
  }
  return out;
}
