// Wreck.tsx: the wreck on Wrecker's Isle, whole or with her side blown in, and the walls that make her a place to walk into.
import React, { useMemo } from 'react';
import { CuboidCollider, RigidBody, TrimeshCollider } from '@react-three/rapier';
import { TIMBER } from '../../../world/structureColliders.ts';
import { PooledLight } from '../../../render/lightPool.jsx';
import { useParts } from './parts.ts';
import { wreckWalls } from './wreckWalls.ts';

/** `open` false: whole, a patch of odd boards over her weak place and powder against it. True: a way in 2.2 m wide and 2.5 m high. */
export function Wreck({ open }: { open: boolean }) {
  const parts = useParts('isles');
  const walls = useMemo(() => wreckWalls(), []);
  return (
    <>
      {parts && (
        <>
          <mesh geometry={parts.shape('wreck')} material={parts.solid} castShadow receiveShadow />
          <mesh geometry={parts.shape(open ? 'wreck-torn' : 'wreck-patch')} material={parts.solid} castShadow receiveShadow />
        </>
      )}
      {open && <PooledLight position={[-1.4, 2.3, -0.6]} color="#ffd9a0" intensity={9} distance={11} decay={1.6} />}
      <RigidBody type="fixed" colliders={false} userData={TIMBER}>
        <TrimeshCollider args={[walls.points, walls.faces]} />
        {!open && <CuboidCollider args={[1.7, 1.9, 0.55]} position={[0, 1.0, -3.2]} />}
        {!open && <CuboidCollider args={[1.3, 0.5, 0.45]} position={[-0.3, 0.2, -4.3]} />}
      </RigidBody>
    </>
  );
}
