// boxesGeometry.js — several still boxes as one painted geometry, so a building of boxes is one draw and one ink hull,
// not one of each a box.
import * as THREE from 'three';

const PARTS = ['position', 'normal', 'uv'];

/** @param {{at: number[], size: number[], color: string}[]} boxes each box's centre, its size and its colour, painted
 *  into a `color` attribute for a white material with vertexColors. */
export function boxesGeometry(boxes) {
  const out = { position: [], normal: [], uv: [], color: [] };
  const index = [];
  const c = new THREE.Color();
  for (const { at, size, color } of boxes) {
    const g = new THREE.BoxGeometry(...size).translate(...at);
    const first = out.position.length / 3;
    for (const name of PARTS) out[name].push(...g.getAttribute(name).array);
    c.set(color);
    for (let i = 0; i < g.getAttribute('position').count; i++) out.color.push(c.r, c.g, c.b);
    for (const i of g.index.array) index.push(first + i);
    g.dispose();
  }
  const merged = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(out)) merged.setAttribute(name, new THREE.Float32BufferAttribute(a, name === 'uv' ? 2 : 3));
  merged.setIndex(index);
  merged.computeBoundingSphere();
  return merged;
}
