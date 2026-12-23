// ShipScene.tsx — the ship in the world: her body where ship.ts has sailed it this frame, whoever has her wheel, the solid
// of her hull for whoever is not aboard, and the water round her (Wake.tsx).
import { Suspense, lazy, useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { CuboidCollider, CylinderCollider, RigidBody, type RapierRigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore';
import { worldNow } from '../game/worldClock.js';
import { PanelBoundary } from '../ui/panels/lazyPanels.js';
import { ShipBody } from './ShipBody.jsx';
import { DECK, HELM, MAST } from './shipShape.js';
import { headway } from './sail.ts';
import { look, seenFromOutside, shipHull, turn } from './ship.ts';
import { Wake } from './Wake.tsx';

/** Further off than this she is not drawn. */
const SEEN_M = 900;

export function ShipScene() {
  const root = useRef<THREE.Group>(null), body = useRef<RapierRigidBody>(null);
  const camera = useThree((s) => s.camera);
  const _e = useMemo(() => new THREE.Euler(0, 0, 0, 'YXZ'), []), _q = useMemo(() => new THREE.Quaternion(), []);
  useFrame(() => {
    const h = shipHull(), g = root.current;
    if (g) {
      g.position.set(h.x, h.y, h.z);
      g.quaternion.copy(turn);
      g.visible = Math.hypot(camera.position.x - h.x, camera.position.z - h.z) < SEEN_M;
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
        <ShipBody look={look} />
        <Helmsman />
      </group>
      <RigidBody ref={body} type="kinematicPosition" colliders={false}>
        <CuboidCollider args={[2.35, 1.2, 4.6]} position={[0, -0.05, 0]} />
        <CuboidCollider args={[2.15, 1.85, 2.3]} position={[0, 0.7, 5.75]} />
        <CuboidCollider args={[1.7, 1.6, 1.6]} position={[0, 0.3, -6]} />
        <CylinderCollider args={[(MAST.top - 2) / 2, 0.3]} position={[0, 2 + (MAST.top - 2) / 2, MAST.z]} />
      </RigidBody>
      <Wake />
    </>
  );
}

const Sailor = lazy(async () => {
  const { FriendBody, makeBones, BONES } = await import('../net/ui/Friends.jsx');
  return { default: () => <Body FriendBody={FriendBody} makeBones={makeBones} B={BONES} /> };
});

/** The player, seen from outside while they steer. Drawn first when they first take a wheel, and kept. */
function Helmsman() {
  const steering = useGameStore((s: { shipState?: string | null }) => s.shipState === 'wheel') as boolean;
  const been = useRef(false);
  if (steering) been.current = true;
  return been.current ? <PanelBoundary><Suspense fallback={null}><Sailor /></Suspense></PanelBoundary> : null;
}

const noWeapon = () => null;
function Body({ FriendBody, makeBones, B }: { FriendBody: React.ComponentType<{ colour: string; look: number; bones: unknown; weapon: () => null }>; makeBones: () => { root: THREE.Object3D; list: THREE.Object3D[] }; B: Record<string, number> }) {
  const root = useRef<THREE.Group>(null);
  const bones = useMemo(() => makeBones(), [makeBones]);
  useEffect(() => {
    // No ink about the player's own body: the lines are going everywhere.
    root.current?.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined; if (m?.uniforms?.thickness) o.visible = false; });
  }, []);
  useFrame(() => {
    const g = root.current;
    if (!g) return;
    g.visible = seenFromOutside();
    if (!g.visible) return;
    const h = shipHull(), t = worldNow() / 1000, lean = h.spin * 0.5, v = Math.min(1, Math.abs(headway(h)) / 20), sway = Math.sin(t * 1.3) * 0.03;
    const wheel = h.rudder;
    const put = (b: string, x: number, y: number, z: number) => bones.list[B[b]].rotation.set(x, y, z);
    put('hips', 0.04, 0, -lean * 0.4 - h.roll * 0.6);
    put('spine', 0.12 + v * 0.1 - h.pitch * 0.6, -wheel * 0.2, -lean * 0.4 + sway);
    put('head', -0.1, wheel * 0.35, lean * 0.3);
    // Hands on the rim: they climb and drop as the wheel goes over.
    put('armL', -1.35 - wheel * 0.38, 0.12, 0.1); put('foreL', -0.35 - Math.abs(wheel) * 0.25, 0, 0);
    put('armR', -1.35 + wheel * 0.38, -0.12, -0.1); put('foreR', -0.35 - Math.abs(wheel) * 0.25, 0, 0);
    put('handR', 0, 0, 0);
    put('legL', -0.14, 0, 0.16); put('shinL', 0.2, 0, 0); put('legR', 0.1, 0, -0.16); put('shinR', 0.12, 0, 0);
    put('cape', 0.25 + v * 0.75 + 0.08 * Math.sin(t * 9) * v, 0, 0); put('hem', 0.2 + v * 0.4 + 0.12 * Math.sin(t * 9 - 1) * v, 0, 0);
    put('cap', -0.2 - v * 0.2, 0, 0.1 * Math.sin(t * 6) * v);
  });
  return (
    <group ref={root} position={[HELM.x, DECK.quarter, HELM.z - 0.15]} rotation={[0, Math.PI, 0]} visible={false}>
      <FriendBody colour="#C8452F" look={0} bones={bones} weapon={noWeapon} />
    </group>
  );
}
