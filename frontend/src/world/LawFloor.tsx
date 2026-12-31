// LawFloor.tsx: what a law (law.ts) makes solid. Under the long winter all the water bears you: a floor lies at the ice's face under whoever is about on it, and goes with
// them a few steps at a time. In a cave, a mine or a hole that goes down past it, it is not there.
import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { CuboidCollider, RigidBody, type RapierRigidBody } from '@react-three/rapier';
import { realDelta } from '../game/worldClock.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { surfaceBlockUnderfoot } from './climate.ts';
import { ICE_FACE, ICE_THICK } from './frozenBays.ts';
import { lawOf } from './law.ts';

const HALF_M = 48, STEP_M = 12, AWAY_Y = -400;
const NEAR = [[0, 0], [14, 0], [-14, 0], [0, 14], [0, -14]] as const;

function IceFloor() {
  const body = useRef<RapierRigidBody>(null), was = useRef({ x: 0, z: 0, on: false, due: 0 });
  useFrame((_, frameDelta) => {
    const b = body.current, me = useGameStore.getState().playerRigidBodyRef?.current?.translation(), w = was.current;
    if (!b || !me) return;
    w.due -= realDelta(frameDelta);
    const x = Math.round(me.x / STEP_M) * STEP_M, z = Math.round(me.z / STEP_M) * STEP_M;
    if (x === w.x && z === w.z && w.due > 0) return;
    w.due = 0.25;
    // Its feet are 0.9 under its middle. Whoever has got under the ice, by a shaft or by a fall between two frames, is not thrown out through it.
    const st = useGameStore.getState(), dug = surfaceBlockUnderfoot(me.x, me.z).isWater ? null : st.getMobFloor?.(me.x, me.z, me.y - 0.9);
    const on = me.y - 0.9 > ICE_FACE - 0.6 && !(dug != null && dug < ICE_FACE - 1) && NEAR.some(([dx, dz]) => surfaceBlockUnderfoot(me.x + dx, me.z + dz).isWater);
    if (on === w.on && x === w.x && z === w.z) return;
    w.x = x; w.z = z; w.on = on;
    b.setTranslation({ x, y: on ? ICE_FACE - ICE_THICK / 2 : AWAY_Y, z }, true);
  });
  return <RigidBody ref={body} type="fixed" colliders={false} position={[0, AWAY_Y, 0]}><CuboidCollider args={[HALF_M, ICE_THICK / 2, HALF_M]} /></RigidBody>;
}
export function LawFloor() {
  return useGameStore((s) => lawOf(s.worldSeed) === 'winter') ? <IceFloor /> : null;
}
