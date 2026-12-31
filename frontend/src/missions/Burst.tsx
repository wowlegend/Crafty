// Burst.tsx: a throw of broken pieces, up and out and down again: coral off a struck bell, silt from under a guardian. The
// same on every screen: each piece's flight is worked out from its number.
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { worldNow } from '../game/worldClock.js';
import { surface } from '../render/surface.ts';
import type { Look } from './pieces.tsx';
import { rockShape } from './rocks.ts';

const roll = (i: number, k: number) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s); };
const m = new THREE.Matrix4(), q = new THREE.Quaternion(), at = new THREE.Vector3(), size = new THREE.Vector3(), spin = new THREE.Euler();

export interface BurstShape {
  /** When it went off, on the world's clock, or anything below 0 for never. */
  when: () => number;
  n: number;
  /** How wide the ring it starts from is, how fast it goes up and out (m/s), how big a piece is, how long it lasts, s. */
  ring: number; up: number; out: number; size: number; secs: number;
  look: Look;
  position?: [number, number, number];
}

export function Burst({ when, n, ring, up, out, size: big, secs, look, position }: BurstShape) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const [shape, skin] = useMemo(() => [rockShape(2), surface(look.kind, look)], [look]);
  useFrame(() => {
    const parts = mesh.current;
    if (!parts) return;
    const from = when(), t = (worldNow() - from) / 1000;
    parts.visible = from >= 0 && t > 0 && t < secs;
    if (!parts.visible) return;
    for (let i = 0; i < n; i++) {
      const a = roll(i, 1) * Math.PI * 2, r = ring * (0.4 + 0.6 * roll(i, 2)) + out * (0.4 + 0.6 * roll(i, 3)) * t;
      at.set(Math.cos(a) * r, up * (0.45 + 0.55 * roll(i, 4)) * t - 5.5 * t * t, Math.sin(a) * r);
      q.setFromEuler(spin.set(t * 7 * roll(i, 5), t * 6 * roll(i, 6), a));
      size.setScalar(big * (0.4 + 0.8 * roll(i, 7)) * Math.min(1, (secs - t) * 2));
      parts.setMatrixAt(i, m.compose(at, q, size));
    }
    parts.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={mesh} args={[shape, skin, n]} position={position} visible={false} frustumCulled={false} castShadow />;
}
