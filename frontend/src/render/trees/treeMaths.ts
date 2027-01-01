// What trees are grown with (growTree.ts): places, directions and colours as threes, a curve through points, and things set round in a ring.
export const TAU = Math.PI * 2;
/** A place, a direction or a colour in linear light. */
export type V3 = readonly number[];
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const smooth = (a: number, b: number, v: number) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const add = (a: V3, b: V3, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: V3, b: V3) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V3) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const times = (a: V3, k: number) => [a[0] * k, a[1] * k, a[2] * k];
export const mix3 = (a: V3, b: V3, t: number) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

/** An sRGB hex as linear light. */
export const hex = (h: string) => [1, 3, 5].map((i: number) => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });

/** A point along a list of points, `t` 0 to 1, with a soft curve through them (Catmull-Rom). */
export function along(pts: readonly V3[], t: number) {
  const n = pts.length - 1, f = clamp01(t) * n, i = Math.min(n - 1, Math.floor(f)), k = f - i;
  const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(n, i + 2)];
  return [0, 1, 2].map((x) => 0.5 * (2 * b[x] + (c[x] - a[x]) * k + (2 * a[x] - 5 * b[x] + 4 * c[x] - d[x]) * k * k + (3 * b[x] - a[x] - 3 * c[x] + d[x]) * k * k * k));
}

export const ringed = <T>(r: () => number, n: number, off: number, f: (a: number, i: number) => T) => Array.from({ length: n }, (_, i) => f(off + (i + (r() - 0.5) * 0.45) / n * TAU, i));
