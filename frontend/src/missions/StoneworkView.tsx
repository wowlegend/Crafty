// StoneworkView.tsx — a mission's dressed stone (stonework.ts), and the sky its metal mirrors.
import { useEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { BLOCK_ID } from '../world/blockIds.js';
import { skyFrameRef } from '../render/mood.js';
import { mirroredSky, surface, surfacesHere, type SurfaceKind } from '../render/surface.ts';
import { stonework, stoneworkSteps, type Shade } from './stonework.ts';

/** Milliseconds of a frame that may go to laying it. */
const LAY_MS = 3;

interface Dress { kind: SurfaceKind; color: string; tile?: number; rough?: number }

export function Stonework({ plan, ground, shade, wall, floor }: { plan: Parameters<typeof stonework>[0]; ground: number; shade: Shade; wall: Dress; floor: Dress }) {
  const [laid, setLaid] = useState<{ part: ReturnType<typeof stonework>; plan: typeof plan; ground: number } | null>(null);
  const laying = useRef<ReturnType<typeof stoneworkSteps> | null>(null);
  useEffect(() => {
    laying.current = stoneworkSteps(plan, BLOCK_ID.tidestone, ground, shade);
  }, [plan, ground, shade]);
  const [here, setHere] = useState(false);
  useEffect(() => {
    let on = true;
    surfacesHere([wall.kind, floor.kind]).then(() => { if (on) setHere(true); });
    return () => { on = false; };
  }, [wall.kind, floor.kind]);
  useEffect(() => () => { laid?.part.floor.dispose(); laid?.part.wall.dispose(); }, [laid]);
  useFrame(() => {
    mirroredSky.paint(skyFrameRef.current, 8);
    for (const until = performance.now() + LAY_MS; laying.current && performance.now() < until;) {
      const { done, value } = laying.current.next();
      if (done) { laying.current = null; setLaid({ part: value, plan, ground }); }
    }
  });
  // Until the first is laid the voxels under it stand in. In another shade it stays as it is until the new one is ready.
  if (!here || laid?.plan !== plan || laid.ground !== ground) return null;
  const { part } = laid;
  return (
    <group>
      <mesh geometry={part.wall} material={surface(wall.kind, { ...wall, shaded: true, square: true })} castShadow receiveShadow />
      <mesh geometry={part.floor} material={surface(floor.kind, { ...floor, shaded: true, square: true })} receiveShadow />
    </group>
  );
}
