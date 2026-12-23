// Glitter.tsx: points of light that wink on gold: one draw, each star turned to the eye.
import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { worldNow } from '../../../game/worldClock.js';
import { glintPicture } from './pictures.ts';

type V3 = readonly [number, number, number];
let quad: THREE.PlaneGeometry | null = null, look: THREE.MeshBasicMaterial | null = null;
const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), turn = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1);

export function Glitter({ count, at, spread, size, color = '#fff0b8' }: { count: number; at: V3; spread: V3; size: number; color?: string }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const material = useMemo(() => {
    look ??= new THREE.MeshBasicMaterial({ map: glintPicture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
    if (color === '#fff0b8') { look.color.set(color).multiplyScalar(1.8); return look; }
    const own = look.clone(); own.color.set(color).multiplyScalar(1.8); return own;
  }, [color]);
  quad ??= new THREE.PlaneGeometry(1, 1);
  useFrame(({ camera }) => {
    const it = ref.current;
    if (!it) return;
    const t = worldNow() / 1000;
    it.getWorldQuaternion(q).invert().multiply(camera.quaternion);
    for (let i = 0; i < count; i++) {
      const beat = t * (0.5 + 0.13 * (i % 5)) + i * 0.618, n = Math.floor(beat), k = Math.sin((beat - n) * Math.PI) ** 6;
      const a = Math.sin((i * 91 + n * 47) * 12.9898) * 43758.5453, b = Math.sin((i * 57 + n * 83) * 78.233) * 43758.5453, u = (a - Math.floor(a)) * 2 - 1, v = (b - Math.floor(b)) * 2 - 1;
      p.set(at[0] + u * spread[0], at[1] + (1 - u * u) * (1 - v * v) * spread[1], at[2] + v * spread[2]);
      it.setMatrixAt(i, m.compose(p, turn.setFromAxisAngle(Z, t * 0.4 + i).premultiply(q), s.setScalar(size * k * (0.6 + 0.4 * ((i * 7) % 5) / 4))));
    }
    it.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={ref} args={[quad, material, count]} frustumCulled={false} renderOrder={13} dispose={null} />;
}
