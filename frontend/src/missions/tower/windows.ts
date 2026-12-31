// windows.ts: the tower's windows, as numbers: inside.ts builds them, roomLight.ts has the sun come through them.
import * as THREE from 'three';
import { GALLERY, ROOMS, cutOf, type RoomName } from './plan.ts';
import type { V3 } from './shapes.ts';

export type Kind = 'arch' | 'round' | 'rose';
/** On wall `k` of a room, `x` from its middle and `y` over its floor: an arch's sill, a round one's middle. `h`: an arch's height; a round one is `w` across. */
export interface Window { room: RoomName; k: number; x: number; y: number; w: number; h: number; kind: Kind; /** How far the wall it is in stands behind the room's own. */ back?: number }
const arch = (room: RoomName, k: number, x: number, y: number, w: number, h: number): Window => ({ room, k, x, y, w, h, kind: 'arch' });
const rose = (room: RoomName, k: number, x: number, y: number, r: number, back = 0): Window => ({ room, k, x, y, w: r * 2, h: r * 2, kind: 'rose', back });
const round = (room: RoomName, k: number, x: number, y: number, r: number): Window => ({ room, k, x, y, w: r * 2, h: r * 2, kind: 'round' });
export const WINDOWS: readonly Window[] = [
  rose('attic', 4, 0, 3.3, 1.35), rose('attic', 2, 0, 3.55, 0.8), arch('attic', 6, 1.35, 2, 0.9, 2.2), arch('attic', 6, -1.35, 2, 0.9, 2.2),
  ...[1, 3, 5, 7].map((k) => arch('attic', k, 0, 2.6, 1.05, 2.1)),
  ...[1, 3].map((k) => arch('library', k, 0, 6.55, 2.1, 3.7)), ...[-1.75, 0, 1.75].map((x) => arch('library', 2, x, 6.55, 1.15, 3.7)),
  rose('library', 0, 0.1, 8.45, 1.5), arch('library', 0, 0, 1, 1.7, 3.4), arch('library', 4, 0.45, 6.55, 1.9, 3.7),
  ...[5, 7].flatMap((k) => [arch('library', k, 0, 7.1, 1.7, 2.9), round('library', k, 0, 3.35, 0.72)]),
  round('library', 6, 0.5, 9.75, 0.62), ...[-1.1, 1.1].map((x) => round('library', 6, x, 3.2, 0.6)),
  ...[1, 3, 5, 7].map((k) => arch('works', k, 0, 2.9, 1.7, 4.2)), rose('works', 2, 0, 5.6, 1.45),
  ...[1, 3, 5, 7].map((k) => arch('hall', k, 0, 2.3, 1.9, 5.7)), ...[2, 6].flatMap((k) => [-2.75, 2.75].map((x) => arch('hall', k, x, 2.6, 0.95, 5))),
  ...[0, 4].flatMap((k) => [rose('hall', k, 0, 7.45, 1.25), arch('hall', k, -2.92, 3.6, 0.6, 4.2), arch('hall', k, 2.92, 3.6, 0.6, 4.2)]), rose('hall', 4, 0, 2.9, 1.3, 5.98),
];

/** Toward the sun, in the tower's own frame, whichever way up it stands: whoever walks on its ceilings sees the light fall upward. */
const AROUND = 1.2, UP = 0.74;
export const SUN: V3 = [Math.sin(AROUND) * Math.cos(UP), Math.sin(UP), Math.cos(AROUND) * Math.cos(UP)];

/** A window's place: the middle of its sill or of its round, the way along its wall, and the way out through it. */
export function placed({ room, k, x, y, back = 0 }: Window): { at: V3; along: V3; out: V3 } {
  const { a, n } = ROOMS[room], q = (k * Math.PI) / 4, d = (k % 2 ? (cutOf(a) - 0.05) / Math.SQRT2 : a - 0.03) + back, along: V3 = [-Math.cos(q), 0, Math.sin(q)], out: V3 = [Math.sin(q), 0, Math.cos(q)];
  return { at: [out[0] * d + along[0] * x, n[0] + y, out[2] * d + along[2] * x], along, out };
}
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** Whether the sun stands before a window rather than behind its wall. */
export const sunlit = (w: Window) => dot(placed(w).out, SUN) > 0.12;

/** Where the light through a point of the room's edge ends: on its floor, on a wall over against it, or in the library on the gallery. */
export function falls(room: RoomName, p: V3): V3 {
  const { a, n } = ROOMS[room];
  let t = (p[1] - n[0]) / SUN[1];
  for (let k = 0; k < 8; k++) {
    const q = (k * Math.PI) / 4, o: V3 = [Math.sin(q), 0, Math.cos(q)], away = -dot(o, SUN), d = k % 2 ? cutOf(a) / Math.SQRT2 : a;
    if (away > 0.01) t = Math.min(t, (d - dot(o, p)) / away);
  }
  const over = (p[1] - GALLERY.n[1]) / SUN[1];
  if (room === 'library' && over > 0 && p[0] - SUN[0] * over < GALLERY.x[1]) t = Math.min(t, over);
  return [p[0] - SUN[0] * t, p[1] - SUN[1] * t, p[2] - SUN[2] * t];
}

/** The way the sun takes through each window it stands before, as far as it goes: `position` and `color` of a mesh that shaftMaterial draws. */
export function shaftGeometry(): THREE.BufferGeometry {
  const position: number[] = [], normal: number[] = [], color: number[] = [];
  for (const w of WINDOWS.filter(sunlit)) {
    const { at, along } = placed(w), r = w.w / 2, seg = 14, top = w.h - r;
    const outline = w.kind === 'arch' ? [[-r, 0], ...Array.from({ length: seg + 1 }, (_, k) => { const a = Math.PI - (k / seg) * Math.PI; return [Math.cos(a) * r, top + Math.sin(a) * r]; }), [r, 0]]
      : Array.from({ length: seg * 2 }, (_, k) => { const a = -(k / (seg * 2)) * Math.PI * 2; return [Math.cos(a) * r, Math.sin(a) * r]; });
    const ring = outline.map(([u, v]): V3 => [at[0] + along[0] * u, at[1] + v, at[2] + along[2] * u]), ends = ring.map((p) => falls(w.room, p)), c = w.kind === 'rose' ? [1, 0.6, 0.42] : [1, 0.68, 0.3];
    const mid = [0, 1, 2].map((i) => ring.reduce((s, p) => s + p[i], 0) / ring.length);
    for (let k = 0; k < ring.length; k++) {
      const j = (k + 1) % ring.length, quad = [ring[k], ring[j], ends[j], ring[k], ends[j], ends[k]];
      quad.forEach((p, i) => {
        const from = [0, 3, 5].includes(i) && i !== 5 ? ring[k] : i === 1 ? ring[j] : i === 5 ? ring[k] : ring[j], o = from.map((v, a) => v - mid[a]), l = Math.hypot(...o) || 1;
        position.push(...p); normal.push(o[0] / l, o[1] / l, o[2] / l);
        const far = i === 2 || i === 4 || i === 5 ? 0.55 : 1;
        color.push(c[0] * far, c[1] * far, c[2] * far);
      });
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  return g;
}
