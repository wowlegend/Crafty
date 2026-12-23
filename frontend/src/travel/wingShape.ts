// wingShape.ts: the kite's wing, as numbers (no three, so it is measured in node). A swift's crescent of patched cloth
// over a bent-wood frame: forward is -z, up +y, the hands' cords meet it at CORD_AT. One vertex-coloured mesh.
import type { Triple } from '../types/place.ts';

export const WING = { half: 2.75, lift: 0.86, front: -2.25, chord: 1.55, sweep: 1.35, droop: 0.42, camber: 0.17 } as const;
/** Where the two cords tie on, right side; the left mirrors it. */
export const CORD_AT = { x: 0.62, y: 0.83, z: -1.95 } as const;

type Rgb = readonly number[];
const CREAM = [0.93, 0.83, 0.62], EMBER = [0.89, 0.42, 0.16], DUSK = [0.16, 0.36, 0.44], WOOD = [0.36, 0.22, 0.13], GLOW = [2.6, 1.25, 0.35];
const PANELS = [DUSK, CREAM, EMBER, CREAM, DUSK, CREAM, CREAM, DUSK, CREAM, EMBER, CREAM, DUSK]; // span, left to right

/** A point of the wing: u across the span (-1 to 1), v from the leading edge (0) to the trailing one (1). */
export function wingPoint(u: number, v: number): Triple {
  const a = Math.abs(u);
  const front = WING.front + WING.sweep * Math.pow(a, 1.9);
  const scallop = 0.1 * Math.abs(Math.sin(a * Math.PI * 3)); // the hem bows in between the ribs
  const chord = WING.chord * Math.sqrt(Math.max(0, 1 - Math.pow(a, 2.6))) * (1 - scallop * v) + 0.03;
  return [u * WING.half, WING.lift - WING.droop * Math.pow(a, 2.1) + WING.camber * Math.sin(Math.PI * Math.min(1, v * 1.15)) * (1 - a * 0.5), front + chord * v];
}

/**
 * { positions, colors, index, sway } typed arrays. `sway` (0 to 1 a vertex) is how far the wind moves it: the hem most,
 * the frame not at all.
 */
export function buildWing() {
  const P: number[] = [], C: number[] = [], I: number[] = [], S: number[] = [];
  const quad = (a: Triple, b: Triple, c: Triple, d: Triple, color: Rgb, sway: readonly number[]) => {
    const at = P.length / 3;
    [a, b, c, d].forEach((p, i) => { P.push(...p); C.push(...color); S.push(sway[i]); });
    I.push(at, at + 1, at + 2, at, at + 2, at + 3);
  };
  // The cloth, panel by panel, so a seam is a hard line of colour.
  const V = 5, PER = 2;
  PANELS.forEach((base, p) => {
    for (let s = 0; s < PER; s++) for (let j = 0; j < V; j++) {
      const u0 = -1 + (2 * (p + s / PER)) / PANELS.length, u1 = -1 + (2 * (p + (s + 1) / PER)) / PANELS.length;
      const v0 = j / V, v1 = (j + 1) / V;
      const hem = j === V - 1 ? 0.62 : j === 0 ? 0.84 : 1; // a darker hem and leading band
      quad(wingPoint(u0, v0), wingPoint(u1, v0), wingPoint(u1, v1), wingPoint(u0, v1), base.map((c) => c * hem), [v0 * v0, v0 * v0, v1 * v1, v1 * v1]);
    }
  });
  // The frame: square rods along the leading edge, the ribs and the keel, hung just under the cloth.
  const rod = (from: Triple, to: Triple, r: number, color: Rgb) => {
    const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
    const len = Math.hypot(...d) || 1;
    const n = d.map((x) => x / len);
    const up = Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const side = [n[1] * up[2] - n[2] * up[1], n[2] * up[0] - n[0] * up[2], n[0] * up[1] - n[1] * up[0]];
    const sl = Math.hypot(...side) || 1;
    for (let i = 0; i < 3; i++) side[i] /= sl;
    const top = [side[1] * n[2] - side[2] * n[1], side[2] * n[0] - side[0] * n[2], side[0] * n[1] - side[1] * n[0]];
    const ring = (p: Triple) => [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([a, b]) => p.map((x, i) => x + (side[i] * a + top[i] * b) * r) as unknown as Triple);
    const A = ring(from), B = ring(to);
    for (let i = 0; i < 4; i++) quad(A[i], A[(i + 1) % 4], B[(i + 1) % 4], B[i], i % 2 ? color : color.map((c) => c * 0.8), [0, 0, 0, 0]);
  };
  const under = (p: Triple, by = 0.03): Triple => [p[0], p[1] - by, p[2]];
  const EDGE = 14;
  for (let i = 0; i < EDGE; i++) rod(under(wingPoint(-1 + (2 * i) / EDGE, 0), 0.015), under(wingPoint(-1 + (2 * (i + 1)) / EDGE, 0), 0.015), 0.032, WOOD);
  for (const u of [-2 / 3, -1 / 3, 0, 1 / 3, 2 / 3]) for (let j = 0; j < 3; j++) rod(under(wingPoint(u, j / 3.4)), under(wingPoint(u, (j + 1) / 3.4)), u === 0 ? 0.03 : 0.019, WOOD);
  // An ember at each tip.
  for (const u of [-1, 1]) { const p = wingPoint(u, 0.5); rod([p[0], p[1] - 0.06, p[2]], [p[0], p[1] + 0.06, p[2]], 0.06, GLOW); }
  return { positions: new Float32Array(P), colors: new Float32Array(C), sway: new Float32Array(S), index: new Uint16Array(I) };
}
