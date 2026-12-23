// Cove.tsx — what stands in the pirate sea that the ground does not make: the cove's dock with its lamps, and the palms on
// every beach. Drawn with the ship's own chunk, and only while the player is near enough to see it.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { CuboidCollider, CylinderCollider, RigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore';
import { realDelta, worldNow } from '../game/worldClock.js';
import { PooledLight } from '../render/lightPool.jsx';
import { surface } from '../render/surface.ts';
import { GameMethods } from '../GameMethods';
import { seaHere } from './seaHere.js';
import { palmSpots, seaToWorld } from './pirateSea.js';
import { buildDock, dockEnd, dockSolids, dockStand, LAMPS, PILES } from './dock.ts';
import { buildPalm } from './palm.ts';

/** Palms further off than this are the far islands' own (FarIsles.jsx). */
const PALMS_M = 260;
const SWAYS_M = 90;

interface Palm { x: number; y: number; z: number; scale: number; yaw: number }

function Palms({ spots }: { spots: readonly Palm[] }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const camera = useThree((s) => s.camera);
  const { geometry, material } = useMemo(() => ({ geometry: buildPalm(), material: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, side: THREE.DoubleSide, emissive: '#1E3A10', emissiveIntensity: 0.12 }) }), []);
  useEffect(() => () => { geometry.dispose(); material.dispose(); }, [geometry, material]);
  const t = useMemo(() => ({ m: new THREE.Matrix4(), q: new THREE.Quaternion(), e: new THREE.Euler(0, 0, 0, 'ZXY'), p: new THREE.Vector3(), s: new THREE.Vector3() }), []);
  useFrame(() => {
    const it = mesh.current;
    if (!it) return;
    const now = worldNow() / 1000;
    let n = 0;
    for (const p of spots) {
      const off = Math.hypot(p.x - camera.position.x, p.z - camera.position.z);
      if (off > PALMS_M) continue;
      const k = off < SWAYS_M ? 1 : 0;
      t.e.set(k * 0.022 * Math.sin(now * 0.9 + p.x * 0.13), p.yaw, k * 0.028 * Math.sin(now * 0.7 + p.z * 0.11 + 1));
      it.setMatrixAt(n++, t.m.compose(t.p.set(p.x, p.y - 0.15, p.z), t.q.setFromEuler(t.e), t.s.setScalar(p.scale)));
    }
    it.count = n;
    it.visible = n > 0;
    it.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={mesh} args={[geometry, material, spots.length]} frustumCulled={false} castShadow receiveShadow />;
}

function Dock() {
  const lamp = useRef<THREE.PointLight>(null);
  const made = useMemo(() => {
    const g = buildDock();
    return {
      ...g, woodLook: surface('wood', { color: '#FFFFFF', shaded: true, tile: 1.3 }), ropeLook: surface('bark', { color: '#FFFFFF', shaded: true, tile: 0.22 }), ironLook: surface('metal', { color: '#FFFFFF', shaded: true }),
      glass: new THREE.MeshStandardMaterial({ color: '#FFD890', emissive: '#FFB648', emissiveIntensity: 0.7, roughness: 0.3 }), bulb: new THREE.CylinderGeometry(0.085, 0.085, 0.32, 10),
    };
  }, []);
  useEffect(() => () => { for (const x of [made.wood, made.rope, made.iron, made.glass, made.bulb]) x.dispose(); }, [made]);
  useFrame((_, delta) => {
    const night = useGameStore.getState().isDay === false ? 1 : 0, k = 1 - Math.exp(-0.8 * (realDelta(delta) as number));
    made.glass.emissiveIntensity += (0.7 + night * 2.6 - made.glass.emissiveIntensity) * k;
    if (lamp.current) lamp.current.intensity += (night * 14 - lamp.current.intensity) * k;
  });
  return (
    <>
      <mesh geometry={made.wood} material={made.woodLook} castShadow receiveShadow dispose={null} />
      <mesh geometry={made.rope} material={made.ropeLook} castShadow receiveShadow dispose={null} />
      <mesh geometry={made.iron} material={made.ironLook} castShadow dispose={null} />
      {LAMPS.map((p) => <mesh key={p.z} geometry={made.bulb} material={made.glass} position={[p.x, p.y, p.z]} dispose={null} />)}
      {LAMPS[0] && <PooledLight ref={lamp} position={[LAMPS[0].x - Math.sign(LAMPS[0].x) * 0.4, LAMPS[0].y, LAMPS[0].z]} color="#ffb258" intensity={0} distance={16} decay={1.7} />}
      <RigidBody type="fixed" colliders={false}>
        {dockSolids.map((s, i) => <CuboidCollider key={i} args={[...s.half]} position={[...s.at]} />)}
        {PILES.map((p, i) => <CylinderCollider key={i} args={[1.2, 0.2]} position={[p.x, dockSolids[0].at[1] + 0.2, p.z]} />)}
      </RigidBody>
    </>
  );
}

const NEAR_M = 300;
export function Cove() {
  const world = useGameStore((s) => s.worldLoadedAt);
  const [near, setNear] = useState(false);
  const camera = useThree((s) => s.camera);
  // The sea is the world's own, so a new world is a new sea.
  const { sea, palms } = useMemo(() => { const here = seaHere(); return { sea: here, palms: palmSpots(here) as Palm[] }; }, [world]);
  useEffect(() => {
    const stand = (s: { x: number; z: number; half: readonly [number, number] }) => ({ ...seaToWorld(sea, s.x, s.z), half: s.half, yaw: sea.yaw as number });
    GameMethods.ship?.setStands([stand(dockStand), stand(dockEnd)]);
  }, [sea]);
  useFrame(() => {
    const here = Math.hypot(camera.position.x - sea.cove.x, camera.position.z - sea.cove.z) < NEAR_M;
    if (here !== near) setNear(here);
  });
  return (
    <>
      <Palms spots={palms} />
      {near && <group position={[sea.x, 0, sea.z]} rotation={[0, sea.yaw, 0]}><Dock /></group>}
    </>
  );
}
