// Stonework.tsx — a mission's dressed stone (stonework.ts), and the sky its metal mirrors.
import { useEffect, useMemo, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { BLOCK_ID } from '../world/blockIds.ts';
import { skyFrameRef } from '../render/mood.js';
import { mirroredSky, surface, surfacesHere, type SurfaceKind } from '../render/surface.ts';
import { stonework, type Shade } from './stonework.ts';

interface Dress { kind: SurfaceKind; color: string; tile?: number; rough?: number }

export function Stonework({ plan, ground, shade, wall, floor }: { plan: Parameters<typeof stonework>[0]; ground: number; shade: Shade; wall: Dress; floor: Dress }) {
  const part = useMemo(() => stonework(plan, BLOCK_ID.tidestone, ground, shade), [plan, ground, shade]);
  const [here, setHere] = useState(false);
  useEffect(() => {
    let on = true;
    surfacesHere([wall.kind, floor.kind]).then(() => { if (on) setHere(true); });
    return () => { on = false; };
  }, [wall.kind, floor.kind]);
  useEffect(() => () => { part.floor.dispose(); part.wall.dispose(); }, [part]);
  useFrame(() => { mirroredSky.paint(skyFrameRef.current); });
  if (!here) return null; // the voxels under it stand in
  return (
    <group dispose={null}>
      <mesh geometry={part.wall} material={surface(wall.kind, { ...wall, shaded: true, square: true })} castShadow receiveShadow />
      <mesh geometry={part.floor} material={surface(floor.kind, { ...floor, shaded: true, square: true })} receiveShadow />
    </group>
  );
}
