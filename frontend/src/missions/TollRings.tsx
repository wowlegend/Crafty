// TollRings.tsx: the ring that runs out over the ground from a Toll (missions/bell/run.ts), wherever it is rung and whoever rang it.
import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { worldNow } from '../game/worldClock.ts';
import { TOLL } from './bell/run.ts';
import { RINGS, rung } from './thrown.ts';

const MS = 520;
/** It is counted from the eye of whoever rang it, and runs out at their knees, where every view has it. */
const UNDER_M = 1.05;
type Band = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
const NTH = Array.from({ length: RINGS }, (_, i) => i);

export function TollRings() {
  const bands = useRef<(Band | null)[]>([]);
  useFrame(() => {
    const now = worldNow();
    for (const i of NTH) {
      const band = bands.current[i], r = rung[i], k = r ? (now - r.t) / MS : 2;
      if (!band) continue;
      band.visible = k >= 0 && k < 1;
      if (!band.visible) continue;
      const wide = 0.6 + TOLL.reach * Math.sqrt(k);
      band.position.set(r.x, r.y - UNDER_M, r.z);
      band.scale.set(wide, 1, wide);
      band.material.opacity = 0.9 * (1 - k);
    }
  });
  return NTH.map((i) => (
    <mesh key={i} ref={(m) => { bands.current[i] = m as Band | null; }} visible={false} renderOrder={4}>
      <cylinderGeometry args={[1, 0.9, 0.5, 48, 1, true]} />
      <meshBasicMaterial color="#FFE2A0" transparent opacity={0.8} depthWrite={false} side={THREE.DoubleSide} toneMapped={false} />
    </mesh>
  ));
}
