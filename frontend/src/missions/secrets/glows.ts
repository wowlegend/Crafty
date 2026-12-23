// glows.ts: the light the statues' secrets are drawn with: shapes that carry their own falling off in their colours, so no
// picture is fetched, and the one material that shows them.
import * as THREE from 'three';

export const GOLD = '#FFC24A';
export const smooth = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };
/** A repeatable 0 to 1 from a number and a salt. */
export const roll = (i: number, k: number) => { const s = Math.sin(i * 91.7 + k * 47.3) * 43758.5453; return s - Math.floor(s); };

const shaded = (g: THREE.BufferGeometry, bright: (x: number, y: number) => number) => {
  const p = g.getAttribute('position'), c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) c.fill(bright(p.getX(i), p.getY(i)), i * 3, i * 3 + 3);
  return g.setAttribute('color', new THREE.BufferAttribute(c, 3));
};
/** A soft patch a metre in radius, full in its middle and nothing at its edge. */
export const patch = (power: number) => shaded(new THREE.RingGeometry(0, 1, 24, 7), (x, y) => (1 - Math.min(1, Math.hypot(x, y))) ** power);
/** A tall light `w` by `h`, full down its middle; `base` is how bright it begins. */
export const streak = (w: number, h: number, base = 0) => shaded(new THREE.PlaneGeometry(1, 1, 6, 12).translate(0, 0.5, 0), (x, y) => (1 - Math.abs(x) * 2) ** 2 * Math.min(1, y * 7 + base) * Math.min(1, (1 - y) * 5)).scale(w, h, 1);
/** A film of light stretched in a ring `r` across: thin in the middle, brighter at the stone. */
export const film = (r: number) => shaded(new THREE.RingGeometry(0, 1, 40, 8), (x, y) => { const d = Math.min(1, Math.hypot(x, y)); return 0.28 + 0.72 * d ** 3; }).scale(r, r, 1);
/** Light laid over the picture, never darkening it. */
export const light = (color: string = GOLD, opacity = 0) => new THREE.MeshBasicMaterial({ color, vertexColors: true, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
