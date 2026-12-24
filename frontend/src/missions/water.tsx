// water.tsx — a mission's still water: a faceted sheet whose corners rise and fall on the processor, so one standard material
// draws it on either renderer. A body of water is a room's size, a few hundred corners.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { worldNow } from '../game/worldClock.js';
import { WEBGPU } from '../render/rendererBackend.js';
import type { Span } from './blueprint.ts';

let clear: Promise<THREE.Material> | null = null;

/** The water over the local box `box` with its face where `faceAt()` says, metres in the mission's frame; under `floor` it is
 *  not drawn. */
export function RoomWater({ box, faceAt, floor = 0, cell = 0.8 }: { box: { readonly x: Span; readonly z: Span }; faceAt(): number | null; floor?: number; cell?: number }) {
  const mesh = useRef<THREE.Mesh>(null), [water, setWater] = useState<THREE.Material | null>(null);
  useEffect(() => { if (WEBGPU) void (clear ??= import('./halls/waterNode.ts').then((m) => m.hallWater())).then(setWater); }, []);
  const { geometry, rest } = useMemo(() => {
    const w = box.x[1] - box.x[0], d = box.z[1] - box.z[0];
    const g = new THREE.PlaneGeometry(w, d, Math.max(2, Math.round(w / cell)), Math.max(2, Math.round(d / cell)));
    g.rotateX(-Math.PI / 2);
    g.translate((box.x[0] + box.x[1]) / 2, 0, (box.z[0] + box.z[1]) / 2);
    return { geometry: g, rest: g.attributes.position.array.slice() };
  }, [box, cell]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useFrame(() => {
    if (!mesh.current) return;
    const face = faceAt();
    const on = face !== null && face > floor + 0.03;
    mesh.current.visible = on;
    if (!on) return;
    mesh.current.position.y = face;
    if (water) return; // it leans by itself
    const t = worldNow() / 1000;
    const p = geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = rest[i * 3], z = rest[i * 3 + 2];
      p.array[i * 3 + 1] = 0.05 * Math.sin(x * 1.1 + t * 1.5) + 0.045 * Math.sin(z * 1.3 - t * 1.15 + x * 0.4) + 0.025 * Math.sin((x + z) * 2.7 + t * 2.3);
    }
    p.needsUpdate = true;
  });
  return (
    <mesh ref={mesh} geometry={geometry} renderOrder={3} visible={false} {...(water ? { material: water } : null)}>
      {!water && <meshStandardMaterial color="#38C7B8" emissive="#0B5B66" emissiveIntensity={0.55} roughness={0.18} metalness={0.05}
        transparent opacity={0.72} depthWrite={false} flatShading side={THREE.DoubleSide} />}
    </mesh>
  );
}
