// curves.ts: the small sums in which things fade, grow and are strewn.

export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** 0 at `a`, 1 at `b`, eased at both ends. */
export const smoothstep = (a: number, b: number, v: number) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };

export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** A number in [0, 1) that looks thrown, the same for the same place. */
export const hash = (x: number, y = 0) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
