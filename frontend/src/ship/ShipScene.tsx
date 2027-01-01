// ShipScene.tsx — the ship in the world: her body where ship.ts has sailed it this frame, whoever has her wheel, the solid
// of her hull for whoever is not aboard, and the water round her (Wake.tsx).
import { useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { CuboidCollider, CylinderCollider, RigidBody, type RapierRigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore';
import { lazySlot } from '../utils/late.ts';
import { ShipBody } from './ShipBody.jsx';
import { NEST } from './deck.ts';
import { suitUp } from './foe/captains.ts';
import { MAST } from './shipShape.js';
import { PooledLight } from '../render/lightPool.tsx';
import { look, shipHull, turn } from './ship.ts';
import { Escort } from './Escort.tsx';
import { Wake } from './Wake.tsx';

/** Further off than this she is not drawn. */
const SEEN_M = 900;
/** Her model is a megabyte, and she lies half a kilometre from the village, behind its hills: she is fetched for whoever comes this near, metres. */
const FETCHED_M = 420;

export function ShipScene() {
  const root = useRef<THREE.Group>(null), body = useRef<RapierRigidBody>(null);
  const camera = useThree((s) => s.camera);
  const [wanted, setWanted] = useState(false);
  const _e = useMemo(() => new THREE.Euler(0, 0, 0, 'YXZ'), []), _q = useMemo(() => new THREE.Quaternion(), []);
  useFrame(() => {
    const h = shipHull(), g = root.current;
    look.sails = suitUp(useGameStore.getState().missions);
    if (g) {
      g.position.set(h.x, h.y, h.z);
      g.quaternion.copy(turn);
      const away = Math.hypot(camera.position.x - h.x, camera.position.z - h.z);
      g.visible = away < SEEN_M;
      if (!wanted && away < FETCHED_M) setWanted(true);
    }
    // The solid keeps her heading and her height and not her roll: it is for swimmers and for whoever jumps at her.
    const b = body.current;
    if (b) {
      b.setNextKinematicTranslation({ x: h.x, y: h.y, z: h.z }); // oxlint-disable-line -- her hull, not the player's body
      b.setNextKinematicRotation(_q.setFromEuler(_e.set(0, h.yaw, 0)));
    }
  });
  return (
    <>
      <group ref={root} name="ship">
        {wanted && <ShipBody look={look} />}
        {wanted && <SkyLight />}
        <Helmsman />
      </group>
      <RigidBody ref={body} type="kinematicPosition" colliders={false}>
        <CuboidCollider args={[2.35, 1.2, 4.6]} position={[0, -0.05, 0]} />
        <CuboidCollider args={[2.15, 1.85, 2.3]} position={[0, 0.7, 5.75]} />
        <CuboidCollider args={[1.7, 1.6, 1.6]} position={[0, 0.3, -6]} />
        <CylinderCollider args={[(MAST.top - 2) / 2, 0.3]} position={[0, 2 + (MAST.top - 2) / 2, MAST.z]} />
        <CylinderCollider args={[0.1, NEST.r]} position={[MAST.x, NEST.y - 0.1, MAST.z]} />
      </RigidBody>
      <Wake />
      <Escort />
    </>
  );
}

/** What bears her on the air is light: it is on whatever lies under her. */
function SkyLight() {
  const light = useRef<THREE.Object3D & { intensity: number }>(null);
  useFrame(() => { if (light.current) light.current.intensity = look.sky * 60; });
  return <PooledLight ref={light} position={[0, -2.6, 0]} color="#ffc868" intensity={0} distance={44} decay={1.5} />;
}

const Sailor = lazySlot(() => import('./Sailor.tsx'));

/** The player, seen from outside while they steer. Drawn first when they first take a wheel, and kept. */
function Helmsman() {
  const steering = useGameStore((s: { shipState?: string | null }) => s.shipState === 'wheel') as boolean;
  const been = useRef(false);
  if (steering) been.current = true;
  return been.current ? <Sailor /> : null;
}
