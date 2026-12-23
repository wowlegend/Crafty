// JawGate.tsx: the mouth of Skull Rock: a carved jaw that stays, and the row of teeth in it that grinds down into the ground.
import React, { useRef, useState } from 'react';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import type * as THREE from 'three';
import { surface } from '../../../render/surface.ts';
import { worldNow } from '../../../game/worldClock.js';
import { useGoing } from './ease.ts';
import { useParts } from './parts.ts';

const DOWN_M = 5.9, SECONDS = 2.5;
const STONE = { kind: 'rock', look: { color: '#ffffff', shaded: true, tile: 2.1, rough: 0.8 } } as const;

/** `wide` metres from post to post (the posts stand outside that, a metre and a half each), 6.9 m to the brow's top, 4.4 m clear under the upper teeth. */
export function JawGate({ open, wide = 6 }: { open: boolean; wide?: number }) {
  const parts = useParts('isles'), teeth = useRef<THREE.Mesh>(null), [shut, setShut] = useState(!open);
  useGoing(open ? 1 : 0, SECONDS, (k) => {
    const m = teeth.current;
    if (m) {
      // It sticks, gives, and runs: stone on stone.
      const run = k * k * (3 - 2 * k), t = worldNow() / 1000, moving = k > 0 && k < 1 ? 1 : 0;
      m.position.set(moving * 0.03 * Math.sin(t * 61), -DOWN_M * (0.9 * run + 0.1 * k) + moving * 0.03 * Math.sin(t * 43), 0);
      m.visible = k < 1;
    }
    if (shut !== k < 0.75) setShut(k < 0.75);
    return !!m;
  });
  const s = wide / 6;
  return (
    <>
      {parts && (
        <group scale={[s, 1, 1]}>
          <mesh geometry={parts.shape('jaw')} material={surface(STONE.kind, STONE.look)} castShadow receiveShadow dispose={null} />
          <mesh ref={teeth} geometry={parts.shape('jaw-teeth')} material={surface(STONE.kind, STONE.look)} castShadow receiveShadow dispose={null} />
        </group>
      )}
      <RigidBody type="fixed" colliders={false}>
        {[-1, 1].map((q) => <CuboidCollider key={q} args={[0.62 * s, 3.4, 0.75]} position={[q * 3.66 * s, 2.4, 0]} />)}
        <CuboidCollider args={[3.9 * s, 0.7, 0.8]} position={[0, 6.0, 0]} />
        {shut && <CuboidCollider args={[3 * s, 2.7, 0.42]} position={[0, 2.2, 0]} />}
      </RigidBody>
    </>
  );
}
