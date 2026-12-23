// CrateModel.jsx — the weapon crate as it stands in the world: an iron-bound chest with a domed lid and light leaking out
// of the seam. Drawn from rounded boxes until a sculpted crate.glb is in src/render/models: that file replaces what
// CrateModel returns and nothing else. Its origin is its foot, its lock faces +Z, and it is about 0.9 m across.
import React, { useMemo } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const W = 0.92, D = 0.62, BODY = 0.46, DOME = 0.2;

const WOOD = ['#C26A26', '#A8571C', '#D07A32', '#B46022'];
const IRON = '#59636F';
const BRASS = '#FFC44A';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _one = new THREE.Vector3(1, 1, 1);

function tinted(geometry, colour, x, y, z, tilt = 0) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  const c = new THREE.Color(colour), n = g.getAttribute('position').count, rgb = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(rgb, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  return g.applyMatrix4(_m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(tilt, 0, 0)), _one));
}
const box = (w, h, d, colour, x, y, z, tilt = 0, r = 0.018) => tinted(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1)), colour, x, y, z, tilt);

/** What goes over the lid, as `n` flats across the dome: [y, z, tilt, length] of each. */
function overTheDome(n, lift = 0) {
  const at = (k) => { const a = (k / n) * Math.PI; return [Math.cos(a) * (D / 2 + lift), BODY + 0.05 + Math.sin(a) * (DOME + lift)]; };
  return Array.from({ length: n }, (_, k) => {
    const [z0, y0] = at(k), [z1, y1] = at(k + 1);
    return [(y0 + y1) / 2, (z0 + z1) / 2, Math.atan2(y0 - y1, z1 - z0) + Math.PI, Math.hypot(y1 - y0, z1 - z0)];
  });
}

function build() {
  const wood = [], metal = [];
  const plank = BODY / 3;
  for (let i = 0; i < 3; i++) wood.push(box(W, plank - 0.008, D, WOOD[i], 0, plank * (i + 0.5), 0));
  overTheDome(7).forEach(([y, z, tilt, long], k) => wood.push(box(W, 0.05, long + 0.012, WOOD[(k * 3) % 4], 0, y, z, tilt)));
  for (const side of [-1, 1]) {
    // The dome's end boards, a half disc each.
    const end = new THREE.CylinderGeometry(1, 1, 0.05, 14, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).scale(1, DOME, D / 2);
    wood.push(tinted(end, WOOD[1], side * (W / 2 - 0.03), BODY + 0.05, 0));
    // Straps up the body and over the lid, and the corners' irons.
    const x = side * 0.27;
    for (const z of [-1, 1]) metal.push(box(0.085, BODY + 0.01, 0.03, IRON, x, BODY / 2, z * (D / 2 + 0.006)));
    for (const [y, z, tilt, long] of overTheDome(9, 0.022)) metal.push(box(0.085, 0.03, long + 0.014, IRON, x, y, z, tilt));
    for (const z of [-1, 1]) for (const y of [0.05, BODY - 0.05]) metal.push(box(0.12, 0.1, 0.12, BRASS, side * (W / 2 - 0.045), y, z * (D / 2 - 0.045)));
  }
  metal.push(box(W + 0.03, 0.05, D + 0.03, IRON, 0, BODY - 0.022, 0), box(W + 0.03, 0.045, D + 0.03, IRON, 0, BODY + 0.062, 0));
  metal.push(box(0.2, 0.2, 0.05, BRASS, 0, BODY - 0.01, D / 2 + 0.025, 0, 0.03));
  const glow = [
    box(W + 0.012, 0.026, D + 0.012, '#ffffff', 0, BODY + 0.021, 0, 0, 0.008),
    box(0.045, 0.1, 0.02, '#ffffff', 0, BODY - 0.015, D / 2 + 0.05, 0, 0.008),
  ];
  return { wood: mergeGeometries(wood), metal: mergeGeometries(metal), glow: mergeGeometries(glow) };
}

let parts = null;
let mats = null;
const materials = () => (mats ??= {
  wood: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0, emissive: '#3A1404', emissiveIntensity: 0.55 }),
  metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.45, emissive: '#2A1206', emissiveIntensity: 0.6 }),
  glow: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.15, 0.28), toneMapped: false }),
});

export function CrateModel() {
  const { g, m } = useMemo(() => ({ g: (parts ??= build()), m: materials() }), []);
  return (
    <>
      <mesh geometry={g.wood} material={m.wood} castShadow receiveShadow />
      <mesh geometry={g.metal} material={m.metal} castShadow receiveShadow />
      <mesh geometry={g.glow} material={m.glow} />
    </>
  );
}
