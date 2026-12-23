// treasure.tsx: what the three maps led to. A jewel as big as a head, cut in many faces, the colour of the sun going down, with
// the gold that mends the world alight inside it and a gold band round its girdle.
import React from 'react';
import * as THREE from 'three';

const SIDES = 8;
/** The outline from the point up, [out, up]: the pavilion in two slopes, the girdle, the crown and the flat table. */
const CUT: readonly (readonly [number, number])[] = [[0, -0.42], [0.2, -0.2], [0.38, 0.02], [0.38, 0.07], [0.27, 0.2], [0, 0.21]];

function jewel() {
  // Every other ring is turned half a side, so the faces are kites and triangles and not a cup's flat bars.
  const at = (ring: number, i: number) => { const [r, y] = CUT[ring]!, a = ((i + (ring === 1 || ring === 4 ? 0.5 : 0)) / SIDES) * Math.PI * 2; return [Math.cos(a) * r, y, Math.sin(a) * r]; };
  // The light is in its middle: a face is brightest where it comes nearest to that, and no two faces are alike.
  const p: number[] = [], tint: number[] = [], c0 = new THREE.Color('#A81E00'), c1 = new THREE.Color('#FF9418'), c2 = new THREE.Color('#FFE9A0'), c = new THREE.Color();
  let faces = 0;
  const face = (...corners: number[][]) => {
    const own = (faces++ * 0.618) % 1;
    for (const v of corners) {
      p.push(...v);
      const near = 1 - Math.hypot(v[0]!, v[1]! + 0.04, v[2]!) / 0.44, k = Math.min(1, Math.max(0, near * 1.3 + own * 0.75 - 0.12));
      if (k < 0.5) c.lerpColors(c0, c1, k * 2); else c.lerpColors(c1, c2, k * 2 - 1);
      tint.push(c.r, c.g, c.b);
    }
  };
  for (let ring = 0; ring < CUT.length - 1; ring++) {
    const half = ring === 1 || ring === 4 ? 1 : 0, next = ring + 1 === 1 || ring + 1 === 4 ? 1 : 0;
    for (let i = 0; i < SIDES; i++) {
      if (half === next) { face(at(ring, i), at(ring + 1, i), at(ring + 1, i + 1)); face(at(ring, i), at(ring + 1, i + 1), at(ring, i + 1)); }
      else if (next) { face(at(ring, i), at(ring + 1, i), at(ring, i + 1)); face(at(ring, i + 1), at(ring + 1, i), at(ring + 1, i + 1)); }
      else { face(at(ring, i), at(ring + 1, i), at(ring + 1, i + 1)); face(at(ring, i), at(ring + 1, i + 1), at(ring, i + 1)); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
  g.computeVertexNormals(); // nothing is shared, so each face keeps its own
  return g;
}

let made: { stone: THREE.BufferGeometry; band: THREE.BufferGeometry; glass: THREE.Material; gold: THREE.Material } | null = null;
const parts = () => made ??= {
  stone: jewel(), band: new THREE.TorusGeometry(0.385, 0.026, 8, SIDES * 4),
  glass: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.06, metalness: 0.1, emissive: '#FF7A14', emissiveIntensity: 0.4 }),
  gold: new THREE.MeshStandardMaterial({ color: '#F2B53A', roughness: 0.28, metalness: 1 }),
};

export function Jewel() {
  const m = parts();
  return (
    <group dispose={null}>
      <mesh geometry={m.stone} material={m.glass} castShadow />
      <mesh geometry={m.band} material={m.gold} position={[0, 0.045, 0]} rotation={[Math.PI / 2, 0, 0]} />
    </group>
  );
}
