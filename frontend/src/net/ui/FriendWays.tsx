// FriendWays.tsx: what goes with a friend beside their own body, once their page first tells of it (net/ways.ts): the storm hounds, the hook's line, the serpent on theirs. Each is the player's own seen on another, and comes with the part of play it belongs to.
import { memo, useCallback, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import type * as THREE from 'three';
import { lazySlot } from '../../utils/late.ts';
import type { Ways } from '../ways.ts';
import { hookOf, wyrmOf, type Carried } from './carried.ts';

const Hounds = lazySlot(() => import('../../pets/FriendHounds.tsx'));
const Hook = lazySlot(() => import('../../travel/FriendHook.tsx'));
const Light = lazySlot(() => import('../../night/fireViews.tsx').then((m) => ({ default: m.HandLight })));
const Wyrm = lazySlot(() => import('../../fishing/FriendSerpent.tsx'));

interface Hands { palm: THREE.Object3D }
const NONE: Ways = {};
type Seen = { hounds: boolean; hook: boolean; wyrm: boolean; light: boolean };

export const FriendWays = memo(function FriendWays({ f, carried, hero }: { f: { x: number; y: number; z: number; alive: boolean; ways: Ways }; carried: Carried; hero: Hands | null }) {
  // Once seen it stays at hand: a hook is thrown again a moment later.
  const [seen, setSeen] = useState<Seen>({ hounds: false, hook: false, wyrm: false, light: false });
  useFrame(() => {
    const w = f.ways ?? NONE, hounds = seen.hounds || !!w.ride || !!w.pup, hook = seen.hook || !!w.hook, wyrm = !!wyrmOf(f), light = !!w.light && f.alive;
    if (hounds !== seen.hounds || hook !== seen.hook || wyrm !== seen.wyrm || light !== seen.light) setSeen({ hounds, hook, wyrm, light });
  });
  /** A hand of theirs in the world, by the bone; where they stand while they have no body yet. */
  const at = useCallback((bone: THREE.Object3D | null | undefined, out: THREE.Vector3) => (bone ? bone.getWorldPosition(out) : out.set(f.x, f.y - 0.5, f.z)), [f]);
  const throws = useCallback((_: THREE.Camera, out: THREE.Vector3) => at(hero?.palm, out), [at, hero]);
  const hook = useCallback(() => hookOf(f), [f]);
  const palm = useCallback((camera: THREE.Camera, out: THREE.Vector3) => { throws(camera, out).y += 0.32; }, [throws]);
  const wyrm = useCallback(() => wyrmOf(f), [f]);
  return (
    <>
      {seen.hounds && <Hounds f={f} seat={carried} />}
      {seen.hook && <Hook hook={hook} hand={throws} />}
      {seen.light && <Light at={palm} />}
      {seen.wyrm && <Wyrm f={f} told={wyrm} />}
    </>
  );
});
