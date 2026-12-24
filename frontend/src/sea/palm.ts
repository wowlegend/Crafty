// palm.ts — a coconut palm, one geometry coloured by the corner: a leaning ringed trunk, a crown of long fronds with every
// leaflet its own blade, the old ones hanging brown. Made once and stood wherever palmSpots says.
import * as THREE from 'three';

const luck = (i: number, k: number) => { const x = Math.sin(i * 77.1 + k * 31.7) * 7919.77; return x - Math.floor(x); };
export const PALM_H = 7.6;
/** The trunk's middle at a share `t` of its height: it leans out, then rights itself. */
const trunkAt = (t: number, out: THREE.Vector3) => out.set(1.5 * Math.pow(t, 1.7), PALM_H * t, 0.25 * Math.sin(t * 2.6));
/** A palm where it stands in the world: its foot, its turn and its size. */
export interface Stood { x: number; y: number; z: number; scale: number; yaw: number }
/** How far its foot is sunk in the sand. */
export const SUNK_M = 0.15;
/** The trunk of a palm that stands at `p` as straight lengths, from the foot up: what a body, a blade and the hook meet. */
export function trunkOf(p: Stood): { a: THREE.Vector3; b: THREE.Vector3; r: number }[] {
  const at = (t: number) => trunkAt(t, new THREE.Vector3()).multiplyScalar(p.scale).applyAxisAngle(UP, p.yaw).add({ x: p.x, y: p.y - SUNK_M, z: p.z } as THREE.Vector3);
  return [0, 0.4, 0.72].map((t, i, all) => ({ a: at(t), b: at(all[i + 1] ?? 1), r: 0.2 * p.scale }));
}
const UP = new THREE.Vector3(0, 1, 0);

/** `far`: the palm as it looks past a stone's throw, a twelfth of the triangles: a plain trunk, and each frond one long blade. */
export function buildPalm(far = false) {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [];
  const c = new THREE.Color(), n = new THREE.Vector3(), p = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  const put = (v: THREE.Vector3, w: THREE.Vector3, k: THREE.Color) => { pos.push(v.x, v.y, v.z); nor.push(w.x, w.y, w.z); col.push(k.r, k.g, k.b); return pos.length / 3 - 1; };

  // The trunk: every ring flares a little at its top, where a frond once stood.
  const RINGS = far ? 3 : 15, SIDES = far ? 4 : 7;
  for (let i = 0; i <= RINGS * 2; i++) {
    const step = Math.floor(i / 2), lip = i % 2, t = Math.min(1, (step + (lip ? 0.94 : 0)) / RINGS);
    trunkAt(t, p);
    const r = (0.21 - 0.09 * t + 0.16 * Math.exp(-t * 14)) * (lip ? 1.1 : 0.97);
    for (let k = 0; k <= SIDES; k++) {
      const u = (k / SIDES) * Math.PI * 2;
      n.set(Math.cos(u), lip ? -0.25 : 0.35, Math.sin(u)).normalize();
      c.set(lip ? '#B69A74' : '#7F6547').multiplyScalar(0.85 + 0.25 * luck(step, 3));
      put(a.set(p.x + Math.cos(u) * r, p.y, p.z + Math.sin(u) * r), n, c);
      if (i > 0 && k > 0) { const q = pos.length / 3 - 1, o = q - SIDES - 1; idx.push(o - 1, q - 1, o, o, q - 1, q); }
    }
  }
  const crown = trunkAt(1, new THREE.Vector3());
  // Nuts under the crown.
  for (let i = 0; i < (far ? 0 : 6); i++) {
    const g = new THREE.IcosahedronGeometry(0.16, 0), u = i * 1.05 + 0.4, at = g.getAttribute('position');
    const base = pos.length / 3;
    c.set(i % 2 ? '#8A6A2E' : '#6E8A34');
    for (let k = 0; k < at.count; k++) { a.fromBufferAttribute(at, k); n.copy(a).normalize(); put(a.add(b.set(crown.x + Math.cos(u) * 0.27, crown.y - 0.22 - 0.09 * (i % 3), crown.z + Math.sin(u) * 0.27)), n, c); }
    for (let k = 0; k < at.count; k++) idx.push(base + k);
  }
  // Fronds.
  const FRONDS = 13, LEAVES = 14, side = new THREE.Vector3(), run = new THREE.Vector3(), up = new THREE.Vector3(), tip = new THREE.Vector3();
  const green = new THREE.Color(), pale = new THREE.Color();
  for (let f = 0; f < FRONDS; f++) {
    const dead = f >= FRONDS - 2, u = f * 2.39996 + 0.3 * luck(f, 4), rise = dead ? -0.75 : 1.0 - 1.25 * (f / FRONDS) + 0.15 * luck(f, 5), long = dead ? 2.4 : 3.5 + 0.7 * luck(f, 6), droop = dead ? 0.6 : 1.5 + 0.5 * luck(f, 7);
    const at = (t: number, out: THREE.Vector3) => { const g = rise - droop * t * t * 0.62, d = long * (t - 0.12 * t * t * t); return out.set(crown.x + Math.cos(u) * d * Math.cos(rise * 0.5), crown.y + 0.05 + long * (Math.sin(rise) * t * 0.62 + (g - rise) * t * 0.75), crown.z + Math.sin(u) * d * Math.cos(rise * 0.5)); };
    side.set(-Math.sin(u), 0, Math.cos(u));
    green.set(dead ? '#9A7A3C' : ['#4E9A2E', '#5FAE36', '#3F8A34', '#6DB63C'][f % 4]).multiplyScalar(0.85 + 0.3 * luck(f, 8));
    pale.copy(green).lerp(c.set(dead ? '#C9A35C' : '#C6E268'), 0.55);
    if (far) {
      // One blade, bent twice, folded along its rib.
      for (let i = 0; i <= 3; i++) {
        const t = i / 3, w = 0.62 * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.88)) + 0.04;
        at(t, p);
        for (const h of [-1, 0, 1]) { a.copy(p).addScaledVector(side, h * w); a.y -= Math.abs(h) * w * 0.42; put(a, n.set(side.x * h * 0.5, 1, side.z * h * 0.5).normalize(), h ? pale : green); }
        if (i) { const q = pos.length / 3; idx.push(q - 6, q - 5, q - 3, q - 5, q - 2, q - 3, q - 5, q - 4, q - 2, q - 4, q - 1, q - 2); }
      }
      continue;
    }
    // The rib.
    for (let i = 0; i <= 8; i++) {
      at(i / 8, p);
      const w = 0.05 * (1 - i / 9);
      for (const h of [-1, 1]) put(a.copy(p).addScaledVector(side, h * w), n.set(0, 1, 0), pale);
      if (i) { const q = pos.length / 3; idx.push(q - 4, q - 3, q - 2, q - 3, q - 1, q - 2); }
    }
    for (let i = 1; i <= LEAVES; i++) for (const h of [-1, 1]) {
      const t = 0.1 + 0.9 * (i / LEAVES), s = Math.sin(Math.PI * Math.min(1, 0.16 + t * 0.86)) ** 0.7, len = (dead ? 0.7 : 1.08) * s + 0.12;
      at(t, p); at(Math.min(1, t + 0.02), run).sub(p).normalize();
      if (run.lengthSq() < 0.5) at(t, run).sub(at(t - 0.02, a)).normalize();
      up.crossVectors(side, run).normalize(); if (up.y < 0) up.negate();
      // A leaflet reaches out and forward and hangs from its own weight.
      tip.copy(side).multiplyScalar(h * len * 0.84).addScaledVector(run, len * 0.5);
      tip.y -= len * (0.34 + 0.3 * t + 0.16 * luck(f * 40 + i, h + 9));
      const w = 0.068;
      n.copy(up).addScaledVector(side, h * 0.55).normalize();
      const r0 = put(a.copy(p).addScaledVector(run, -w), n, green), r1 = put(a.copy(p).addScaledVector(run, w), n, green);
      const m0 = put(a.copy(p).addScaledVector(tip, 0.55).addScaledVector(run, -w * 0.85).addScaledVector(up, 0.07 * len), n, green), m1 = put(a.copy(p).addScaledVector(tip, 0.55).addScaledVector(run, w * 0.85).addScaledVector(up, 0.07 * len), n, pale);
      const end = put(a.copy(p).add(tip), n, pale);
      if (h > 0) idx.push(r0, r1, m0, r1, m1, m0, m0, m1, end); else idx.push(r1, r0, m0, r1, m0, m1, m1, m0, end);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}
