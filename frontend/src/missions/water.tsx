// water.tsx — a mission's still water: one flat sheet over a room, whose material (halls/waterNode.ts) does the rippling.
import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { hallWater } from './halls/waterNode.ts';
import type { Span } from './blueprint.ts';

let water: THREE.Material | undefined;

/** The water over the local box `box` with its face where `faceAt()` says, metres in the mission's frame; under `floor` it is
 *  not drawn. */
export function RoomWater({ box, faceAt, floor = 0 }: { box: { readonly x: Span; readonly z: Span }; faceAt(): number | null; floor?: number }) {
  const mesh = useRef<THREE.Mesh>(null);
  const geometry = useMemo(() => new THREE.PlaneGeometry(box.x[1] - box.x[0], box.z[1] - box.z[0]).rotateX(-Math.PI / 2).translate((box.x[0] + box.x[1]) / 2, 0, (box.z[0] + box.z[1]) / 2), [box]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useFrame(() => {
    if (!mesh.current) return;
    const face = faceAt();
    mesh.current.visible = face !== null && face > floor + 0.03;
    if (face !== null) mesh.current.position.y = face;
  });
  return <mesh ref={mesh} geometry={geometry} material={water ??= hallWater()} renderOrder={3} visible={false} />;
}
