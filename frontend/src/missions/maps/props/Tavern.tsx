// Tavern.tsx: the harbour tavern at the cove. Its door stays shut; its windows are warm after dark.
import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import { TIMBER } from '../../../world/structureColliders.ts';
import type * as THREE from 'three';
import { PooledLight } from '../../../render/lightPool.jsx';
import { surface } from '../../../render/surface.ts';
import { useGameStore } from '../../../store/useGameStore';
import { realDelta, worldNow } from '../../../game/worldClock.js';
import { useParts } from './parts.ts';

const STONE = { color: '#ffffff', shaded: true, tile: 1.5, rough: 0.9 } as const;
/** Half its sizes and its middle: the house, the lean-to, the porch's boards, barrels and crates. */
const SOLID: readonly [readonly [number, number, number], readonly [number, number, number]][] = [
  [[4.3, 1.4, 3.6], [0, 1.4, 0]], [[4.45, 3.2, 3.85], [0, 5.8, -0.2]], [[0.98, 1.1, 2.7], [5.15, 1.1, 0.2]],
  [[2.85, 0.055, 0.95], [-0.8, 0.055, -4.62]], [[0.85, 0.3, 0.2], [1.95, 0.3, -4.12]], [[0.72, 0.5, 0.5], [3.8, 0.5, -4.35]], [[0.34, 0.45, 0.34], [3.85, 0.45, -4.8]], [[0.4, 0.33, 0.4], [-4.95, 0.33, -2.5]], [[0.4, 0.9, 0.3], [-4.1, 0.9, -4.2]],
];

/** 8.7 m wide, 7.7 deep, 9.5 to its ridge, on 12 m of level ground. `night` 0 to 1 lights its windows; left out, the hour does. */
export function Tavern({ night }: { night?: number }) {
  const parts = useParts('cove'), lamp = useRef<THREE.PointLight>(null), dark = useRef<number | null>(null);
  const glass = useMemo(() => parts?.lit.clone() ?? null, [parts]);
  React.useEffect(() => () => glass?.dispose(), [glass]);
  useFrame((_, delta) => {
    const want = night ?? (useGameStore.getState().isDay === false ? 1 : 0), t = worldNow() / 1000;
    dark.current = dark.current === null ? want : dark.current + (want - dark.current) * (1 - Math.exp(-0.8 * (realDelta(delta) as number)));
    if (glass) glass.emissiveIntensity = 0.42 + dark.current * (2.1 + 0.1 * Math.sin(t * 2.1) + 0.06 * Math.sin(t * 6.3));
    if (lamp.current) lamp.current.intensity = dark.current * 16;
  });
  return (
    <>
      {parts && glass && (
        <>
          <mesh geometry={parts.shape('tavern')} material={parts.solid} castShadow receiveShadow />
          <mesh geometry={parts.shape('tavern-stone')} material={surface('rock', STONE)} castShadow receiveShadow />
          <mesh geometry={parts.shape('tavern-glow')} material={glass} />
        </>
      )}
      <PooledLight ref={lamp} position={[-0.9, 1.9, -5.2]} color="#ffb258" intensity={0} distance={15} decay={1.6} />
      <RigidBody type="fixed" colliders={false} userData={TIMBER}>
        {SOLID.map(([half, at], i) => <CuboidCollider key={i} args={[...half]} position={[...at]} />)}
      </RigidBody>
    </>
  );
}
