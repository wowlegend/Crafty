// FriendWays.tsx: what goes with a friend beside their own body, once their page first tells of it (net/ways.ts): the storm hounds, the hook's line, the
// rod. Each is the player's own seen on another, and comes with the part of play it belongs to.
import { memo, useCallback, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import type * as THREE from 'three';
import { lazySlot } from '../../utils/late.ts';
import type { Ways } from '../ways.ts';
import { hookOf, type Carried } from './carried.ts';

const Hounds = lazySlot(() => import('../../pets/FriendHounds.tsx'));
const Hook = lazySlot(() => import('../../travel/FriendHook.tsx'));
const Rod = lazySlot(() => import('../../fishing/FriendRod.tsx'));

interface Hands { palm: THREE.Object3D; fistR: THREE.Object3D }
const NONE: Ways = {};
type Seen = { hounds: boolean; hook: boolean; rod: boolean };

export const FriendWays = memo(function FriendWays({ f, carried, hero }: { f: { x: number; y: number; z: number; alive: boolean; ways: Ways }; carried: Carried; hero: Hands | null }) {
  // Once seen it stays at hand: a hook is thrown again a moment later.
  const [seen, setSeen] = useState<Seen>({ hounds: false, hook: false, rod: false });
  useFrame(() => {
    const w = f.ways ?? NONE, hounds = seen.hounds || !!w.ride || !!w.pup, hook = seen.hook || !!w.hook, rod = seen.rod || !!w.rod;
    if (hounds !== seen.hounds || hook !== seen.hook || rod !== seen.rod) setSeen({ hounds, hook, rod });
  });
  /** A hand of theirs in the world, by the bone; where they stand while they have no body yet. */
  const at = useCallback((bone: THREE.Object3D | null | undefined, out: THREE.Vector3) => (bone ? bone.getWorldPosition(out) : out.set(f.x, f.y - 0.5, f.z)), [f]);
  const throws = useCallback((_: THREE.Camera, out: THREE.Vector3) => at(hero?.palm, out), [at, hero]);
  // What the fist held is on their back: the hand is what it hangs from.
  const holds = useCallback((out: THREE.Vector3) => at(hero?.fistR.parent, out), [at, hero]);
  const hook = useCallback(() => hookOf(f), [f]), faces = useCallback(() => carried.yaw, [carried]);
  return (
    <>
      {seen.hounds && <Hounds f={f} seat={carried} />}
      {seen.hook && <Hook hook={hook} hand={throws} />}
      {seen.rod && <Rod f={f} faces={faces} hand={holds} />}
    </>
  );
});
