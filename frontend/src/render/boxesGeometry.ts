// boxesGeometry.js — several still boxes as one painted geometry, so a building of boxes is one draw and one ink hull,
// not one of each a box.
import * as THREE from 'three';
import type { Triple } from '../types/place.ts';

const PARTS = ['position', 'normal', 'uv'] as const;

/** Each box's centre, its size and its colour, painted into a `color` attribute for a white material with vertexColors. */
export function boxesGeometry(boxes: readonly { at: Triple | number[]; size: Triple | number[]; color: string }[]) {
  const out: Record<typeof PARTS[number] | 'color', number[]> = { position: [], normal: [], uv: [], color: [] };
  const index: number[] = [];
  const c = new THREE.Color();
  for (const { at: [x, y, z], size: [w, h, d], color } of boxes) {
    const g = new THREE.BoxGeometry(w, h, d).translate(x, y, z);
    const first = out.position.length / 3;
    for (const name of PARTS) out[name].push(...g.getAttribute(name).array);
    c.set(color);
    for (let i = 0; i < g.getAttribute('position').count; i++) out.color.push(c.r, c.g, c.b);
    for (const i of g.index!.array) index.push(first + i);
    g.dispose();
  }
  const merged = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(out)) merged.setAttribute(name, new THREE.Float32BufferAttribute(a, name === 'uv' ? 2 : 3));
  merged.setIndex(index);
  merged.computeBoundingSphere();
  return merged;
}
