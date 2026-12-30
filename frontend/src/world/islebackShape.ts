// The Isleback's body as scripts/art/bake-isleback.py packs it: how many points and corners, then for each point its place (a 256th of a metre) with what it
// is, which way it faces, its colour, and then the corners.
import * as THREE from 'three';

export function shapeOf(raw: ArrayBuffer): THREE.BufferGeometry {
  const [points, corners] = new Uint32Array(raw, 0, 2) as unknown as [number, number], g = new THREE.BufferGeometry();
  const place = new Int16Array(raw, 8, points * 4), xyz = new Float32Array(points * 4);
  for (let i = 0; i < points * 4; i++) xyz[i] = i % 4 === 3 ? place[i]! : place[i]! / 256;
  const all = new THREE.InterleavedBuffer(xyz, 4);
  g.setAttribute('position', new THREE.InterleavedBufferAttribute(all, 3, 0)); g.setAttribute('kind', new THREE.InterleavedBufferAttribute(all, 1, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(raw, 8 + points * 8, points * 4), 4, true));
  g.setAttribute('hue', new THREE.BufferAttribute(new Uint8Array(raw, 8 + points * 12, points * 4), 4, true));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(raw, 8 + points * 16, corners), 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 4, 8), 98);
  return g;
}
