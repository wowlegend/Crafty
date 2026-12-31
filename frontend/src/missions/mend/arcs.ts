// arcs.ts: the great ring at the Hearth, in six pieces, one for each part of the story, each with its sign cut in it. Pure
// geometry, in the ring's own frame: its middle at 0, +y up, +z the face that looks at the Hearth.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { beads, slab, type P2 } from './shards.ts';

export const RING = Object.freeze({ in: 2.9, out: 4.3, deep: 0.85 });
const HALF = RING.deep / 2, SIGN_R = (RING.in + RING.out) / 2, SIXTH = Math.PI / 3, BEVEL = 0.06;

const polar = (a: number, r: number): P2 => [Math.cos(a) * r, Math.sin(a) * r];
/** How far the break at the `b`th joint strays, radians, `r` metres out: the same for the two pieces that meet there. */
const stray = (b: number, r: number) => { const k = ((b % 6) + 6) % 6; return 0.05 * Math.sin(r * 4.3 + k * 1.9) + 0.022 * Math.sin(r * 13 + k * 3.1); };

export interface Arc { stone: THREE.BufferGeometry; gold: THREE.BufferGeometry; /** Its sign, on both faces. */ sign: THREE.BufferGeometry; /** Its middle when it stands. */ at: THREE.Vector3 }

/** How far up its piece each of the two lowest wears its sign, radians: at its middle the steps would hide it. */
const LIFTED: Readonly<Record<number, number>> = { 5: -0.3, 0: 0.3 };

/** The piece whose foot is the `k`th joint, counted from the bottom, anticlockwise from the front. */
export function arc(k: number, sign: THREE.BufferGeometry): Arc {
  const a0 = -Math.PI / 2 + k * SIXTH, a1 = a0 + SIXTH, steps = (long: number) => Math.round(long / 0.12);
  const end = (b: number, a: number, from: number, to: number) => Array.from({ length: 13 }, (_, i) => { const r = from + ((to - from) * i) / 12; return polar(a + stray(b, r), r); });
  const along = (r: number) => { const n = steps(r * SIXTH), s0 = a0 + stray(k, r), s1 = a1 + stray(k + 1, r); return Array.from({ length: n + 1 }, (_, i) => polar(s0 + ((s1 - s0) * i) / n, r)); };
  const up = end(k, a0, RING.in, RING.out), over = end(k + 1, a1, RING.in, RING.out);
  const line = [...along(RING.out), ...over.slice(1, -1).reverse(), ...along(RING.in).reverse(), ...up.slice(1, -1)];
  const middle = (a0 + a1) / 2, lift = LIFTED[k] ?? 0, mid = polar(middle, SIGN_R), seat = polar(middle + lift, SIGN_R);
  const groove = (r: number, at: number) => Math.exp(-(((r - at) / 0.05) ** 2));
  const cut = (x: number, y: number) => {
    const r = Math.hypot(x, y), d = Math.hypot(x - seat[0], y - seat[1]), dish = Math.min(1, Math.max(0, (0.56 - d) / 0.06));
    return 0.07 * (groove(r, RING.in + 0.2) + groove(r, RING.out - 0.2)) * (d < 0.62 ? 0 : 1) + 0.055 * dish - 0.012 * Math.sin(x * 3.1 + 1) * Math.sin(y * 2.7);
  };
  const broke = (x: number, y: number) => { const r = Math.hypot(x, y); return r > RING.in + 0.03 && r < RING.out - 0.03; };
  const stone = slab(line, mid, HALF, BEVEL, k * 5 + 2, 13, cut, broke);
  // The gold: up both ends, and a vein that runs from one to the other round the sign.
  const half = (l: P2[]): [P2[], P2[]] => [l.slice(0, 7), l.slice(6)];
  const [upIn, upOut] = half(up), [overIn, overOut] = half(over);
  const vein = (from: P2, to: P2, n: number) => Array.from({ length: n + 1 }, (_, i): P2 => {
    const t = i / n, w = Math.sin(t * Math.PI), j = 0.05 * Math.sin(t * 9 + k * 2) * w;
    return [from[0] + (to[0] - from[0]) * t + j, from[1] + (to[1] - from[1]) * t - j];
  });
  const low = RING.in + 0.13, p1 = polar(middle - 0.24, low + (lift < 0 ? 0 : 0.08)), p2 = polar(middle + 0.2, low);
  const lines = [upIn, upOut, overIn, overOut, vein(upIn[lift < 0 ? 1 : 6], p1, 7), vein(p1, p2, 9), vein(p2, overIn[lift > 0 ? 1 : 6], 7), ...(lift < 0 ? [] : [vein(p1, polar(middle - 0.3, RING.out), 11)]), ...(lift > 0 ? [] : [vein(p2, polar(middle + 0.27, RING.out), 11)])];
  const gold = beads(lines, RING.out, HALF).translate(-mid[0], -mid[1], 0);
  const x = seat[0] - mid[0], y = seat[1] - mid[1], front = sign.clone().translate(x, y, HALF - 0.05), back = sign.clone().rotateY(Math.PI).translate(x, y, -HALF);
  return { stone, gold, sign: mergeGeometries([front, back]), at: new THREE.Vector3(mid[0], mid[1], 0) };
}

type Draw = (s: THREE.Shape) => void;
const shape = (draw: Draw) => { const s = new THREE.Shape(); draw(s); return s; };
const disc = (x: number, y: number, rx: number, ry = rx, turn = 0) => shape((s) => { s.absellipse(x, y, rx, ry, 0, Math.PI * 2, false, turn); });
const poly = (...pts: P2[]) => shape((s) => { pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.closePath(); });
const holed = (s: THREE.Shape, x: number, y: number, r: number) => { const h = new THREE.Path(); h.absellipse(x, y, r, r, 0, Math.PI * 2, true); s.holes.push(h); return s; };

/** Each part of the story's sign, about 0.42 m round: a bell, a mirror in the sun, a paw, an hourglass, crossed chart marks, a crown. */
export const SIGNS: Readonly<Record<string, () => THREE.Shape[]>> = {
  bell: () => [
    shape((s) => { s.moveTo(-0.34, -0.2); s.quadraticCurveTo(-0.22, -0.1, -0.21, 0.08); s.quadraticCurveTo(-0.19, 0.31, 0, 0.32); s.quadraticCurveTo(0.19, 0.31, 0.21, 0.08); s.quadraticCurveTo(0.22, -0.1, 0.34, -0.2); s.closePath(); }),
    disc(0, -0.3, 0.075), disc(0, 0.38, 0.05),
  ],
  mirror: () => [holed(disc(0, 0, 0.25), 0, 0, 0.17), disc(0, 0, 0.09),
    ...Array.from({ length: 8 }, (_, i) => { const a = (i * Math.PI) / 4, at = (r: number, b: number): P2 => [Math.cos(a + b) * r, Math.sin(a + b) * r]; return poly(at(0.29, -0.16), at(0.42, 0), at(0.29, 0.16)); })],
  pup: () => [shape((s) => { s.moveTo(0, 0.06); s.bezierCurveTo(0.14, 0.06, 0.2, -0.08, 0.24, -0.18); s.bezierCurveTo(0.28, -0.32, 0.1, -0.32, 0, -0.26); s.bezierCurveTo(-0.1, -0.32, -0.28, -0.32, -0.24, -0.18); s.bezierCurveTo(-0.2, -0.08, -0.14, 0.06, 0, 0.06); }),
    disc(-0.29, 0.07, 0.075, 0.11, 0.4), disc(-0.11, 0.24, 0.08, 0.12, 0.1), disc(0.11, 0.24, 0.08, 0.12, -0.1), disc(0.29, 0.07, 0.075, 0.11, -0.4)],
  tower: () => [poly([-0.26, 0.3], [0.26, 0.3], [0.03, 0], [-0.03, 0]), poly([-0.03, 0], [0.03, 0], [0.26, -0.3], [-0.26, -0.3]), poly([-0.32, 0.33], [0.32, 0.33], [0.32, 0.41], [-0.32, 0.41]), poly([-0.32, -0.41], [0.32, -0.41], [0.32, -0.33], [-0.32, -0.33])],
  maps: () => [poly([-0.32, -0.24], [-0.24, -0.32], [0.32, 0.24], [0.24, 0.32]), poly([0.32, -0.24], [0.24, -0.32], [0.05, -0.12], [0.13, -0.04]), poly([-0.32, 0.24], [-0.24, 0.32], [-0.05, 0.12], [-0.13, 0.04]),
    disc(0.38, 0, 0.045), disc(-0.38, 0, 0.045), disc(0, 0.38, 0.045), disc(0, -0.38, 0.045)],
  giant: () => [poly([-0.36, -0.2], [-0.4, 0.26], [-0.19, 0.03], [0, 0.36], [0.19, 0.03], [0.4, 0.26], [0.36, -0.2]), poly([-0.36, -0.34], [0.36, -0.34], [0.36, -0.25], [-0.36, -0.25])],
};
/** A sign as a raised plate, its foot at z = 0. */
export const signShape = (id: string) => mergeGeometries(SIGNS[id]().map((s) => new THREE.ExtrudeGeometry(s, { depth: 0.035, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.012, bevelOffset: -0.012, bevelSegments: 1, curveSegments: 8 })));
