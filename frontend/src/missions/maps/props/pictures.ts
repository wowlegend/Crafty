// pictures.ts: the few soft pictures the mission's light and air are drawn with, painted once in memory: a tongue of flame, a star of
// light, a ball of haze, a wall of fog. White or nearly, with the shape in the alpha, so each takes the colour it is given.
import * as THREE from 'three';
import { smoothstep } from '../../../utils/maths.ts';

type Shape = (u: number, v: number) => number;
const made = new Map<string, THREE.DataTexture>();
function paint(name: string, w: number, h: number, shape: Shape, wrap = false, tone: Shape = () => 1): THREE.DataTexture {
  let t = made.get(name);
  if (t) return t;
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4;
    data[o] = data[o + 1] = data[o + 2] = Math.round(255 * Math.min(1, tone((x + 0.5) / w, (y + 0.5) / h)));
    data[o + 3] = Math.round(255 * Math.min(1, Math.max(0, shape((x + 0.5) / w, (y + 0.5) / h))));
  }
  t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  if (wrap) t.wrapS = THREE.RepeatWrapping;
  t.needsUpdate = true;
  made.set(name, t);
  return t;
}

/** Noise that joins up with itself every `n` cells across, and up and down as well when it is `round`: 0 to 1. */
function field(seed: number, round = false) {
  const hash = (i: number, j: number) => { let h = Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1) ^ Math.imul(seed, 0x9e3779b9); h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h ^= h >>> 13; return (h >>> 0) / 4294967296; };
  const cell = (x: number, y: number, n: number, up: number) => {
    const i = Math.floor(x), j = Math.floor(y), fx = smoothstep(0, 1, x - i), fy = smoothstep(0, 1, y - j), at = (a: number, b: number) => hash(((a % n) + n) % n, round ? ((b % up) + up) % up : b);
    return (at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fy) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fy;
  };
  return (u: number, v: number, n: number, tall: number) => { let s = 0, a = 0.5, all = 0; for (let k = 0; k < 4; k++) { const m = n << k; s += a * cell(u * m, v * tall * (1 << k), m, tall << k); all += a; a *= 0.5; } return s / all; };
}

/** A tongue of flame: round at its foot, drawn to a point, its edge licked. */
export const flamePicture = () => {
  const n = field(3);
  return paint('flame', 64, 128, (u, v) => {
    const x = (u - 0.5) * 2 + (n(u * 0.5, v, 4, 5) - 0.5) * 0.7 * v, w = 0.62 * Math.pow(Math.sin(Math.PI * Math.min(1, Math.pow(v * 0.94 + 0.03, 0.62))), 0.8) + 0.02;
    return smoothstep(1, 0.15, Math.abs(x) / w) * smoothstep(0, 0.1, v) * smoothstep(1, 0.72, v) * (0.75 + 0.5 * n(u, v * 1.3, 4, 6));
  });
};
/** A soft round light. */
export const ballPicture = () => paint('ball', 64, 64, (u, v) => { const r = Math.hypot(u - 0.5, v - 0.5) * 2; return Math.pow(Math.max(0, 1 - r), 2.2); });
/** A glint: a small hot middle and four thin rays. */
export const glintPicture = () => paint('glint', 64, 64, (u, v) => {
  const x = Math.abs(u - 0.5) * 2, y = Math.abs(v - 0.5) * 2, ray = (a: number, b: number) => Math.max(0, 1 - a) ** 2.2 * Math.exp(-((b / (0.055 * (1 - a) + 0.012)) ** 2));
  return ray(x, y) + ray(y, x) + 1.1 * Math.max(0, 1 - Math.hypot(x, y) * 3.2) ** 2;
});
/** Smoke that joins up with itself both ways: how thick it is, and in its tone how each billow is rounded. */
export const smokePicture = () => {
  const n = field(47, true), m = field(61, true), thick = (u: number, v: number) => { const w = 0.09 * (m(u, v, 4, 4) - 0.5); return n(u + w, v + w, 5, 5); };
  const t = paint('smoke', 256, 256, (u, v) => smoothstep(0.24, 0.76, thick(u, v)), true, (u, v) => 0.5 + 2.4 * (thick(u, v - 0.012) - thick(u, v + 0.012)));
  t.wrapT = THREE.RepeatWrapping;
  return t;
};
/** Two narrow eyes, side by side. */
export const eyesPicture = () => paint('eyes', 128, 64, (u, v) => {
  const x = Math.abs(u - 0.5) * 2 - 0.5, y = (v - 0.5) - x * 0.24, r = Math.hypot(x / 0.34, y / 0.17), slit = smoothstep(0.02, 0.05, Math.abs(x) + Math.abs(y) * 0.12);
  return smoothstep(1, 0.72, r) * (0.15 + 0.85 * slit) + 0.3 * Math.exp(-r * r * 0.9);
});
/** A bank of fog seen from the side, joined round: billows heaped on each other, lit on their tops, thinning to nothing at the water and above. */
export const fogPicture = () => {
  const n = field(11), m = field(29), top = (u: number) => 0.34 + 0.62 * n(u, 0.4, 6, 3) ** 1.15;
  return paint('fog', 512, 128, (u, v) => smoothstep(top(u) + 0.05, top(u) - 0.24, v) * smoothstep(0, 0.12, v) * Math.min(1, 0.62 + 0.9 * (m(u, v * 1.1, 8, 4) - 0.3)), true,
    (u, v) => 0.8 + 0.14 * smoothstep(0.1, 0.9, v / top(u)) + 0.22 * (m(u, v * 1.1 - 0.05, 8, 4) - m(u, v * 1.1 + 0.05, 8, 4)) + 0.1 * n(u, v, 8, 4));
};
