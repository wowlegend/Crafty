// Cove.tsx — what stands in the pirate sea that the ground does not make: the cove's dock with its lamps, and the palms on
// every beach. Drawn with the ship's own chunk, and only while the player is near enough to see it.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { CuboidCollider, CylinderCollider, RigidBody, useRapier } from '@react-three/rapier';
import { TIMBER, postCollider } from '../world/structureColliders.ts';
import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { useGameStore } from '../store/useGameStore';
import { realDelta, worldNow } from '../game/worldClock.js';
import { PooledLight } from '../render/lightPool.jsx';
import { surface } from '../render/surface.ts';
import { spare, turn } from '../utils/turns.ts';
import { opens } from '../render/seeThroughNode.ts';
import { GameMethods } from '../GameMethods';
import { seaHere } from './seaHere.js';
import { palmSpots, seaToWorld } from './pirateSea.js';
import { BELL, buildBell, buildDock, dockEnd, dockSolids, dockStand, LAMPS, PILES, planks } from './dock.ts';
import { rung } from '../ship/ship.ts';
import { SUNK_M, buildPalm, trunkOf, type Stood } from './palm.ts';

/** Past this the haze has them. */
const PALMS_M = 700;
/** Nearer than this a palm has every leaflet, and sways. */
const CLOSE_M = 60;
/** Far off they stand still, and are looked through again once the eye has gone this far. */
const STEP_M = 3;

/** Their trunks, for as long as the player is about the sea. */
function useTrunks(spots: readonly Stood[], about: boolean) {
  const { world, rapier } = useRapier();
  useEffect(() => {
    if (!about) return undefined;
    const trunks = spots.flatMap((p) => trunkOf(p).map(({ a, b, r }) => postCollider(world, rapier, a, b, r)));
    return () => { for (const c of trunks) if (c.isValid()) world.removeCollider(c, false); };
  }, [spots, about, world, rapier]);
}

function Palms({ spots }: { spots: readonly Stood[] }) {
  const meshes = [useRef<THREE.InstancedMesh>(null), useRef<THREE.InstancedMesh>(null)];
  const camera = useThree((s) => s.camera);
  const { shapes, material } = useMemo(() => ({ shapes: [buildPalm(), buildPalm(true)], material: opens(new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.72, side: THREE.DoubleSide })) }), []);
  useEffect(() => () => { shapes.forEach((g) => g.dispose()); material.dispose(); }, [shapes, material]);
  const t = useMemo(() => ({ m: new THREE.Matrix4(), q: new THREE.Quaternion(), e: new THREE.Euler(0, 0, 0, 'ZXY'), p: new THREE.Vector3(), s: new THREE.Vector3() }), []);
  const stood = useMemo(() => ({ x: NaN, z: 0 }), [spots]); // where they were last laid out from, with none of them near enough to sway
  useFrame(() => {
    if (Math.hypot(camera.position.x - stood.x, camera.position.z - stood.z) < STEP_M) return;
    const now = worldNow() / 1000, n = [0, 0];
    for (const p of spots) {
      const off = Math.hypot(p.x - camera.position.x, p.z - camera.position.z), k = off < CLOSE_M ? 0 : 1, it = meshes[k].current;
      if (off > PALMS_M || !it) continue;
      const sway = k === 0 ? 1 : 0;
      t.e.set(sway * 0.022 * Math.sin(now * 0.9 + p.x * 0.13), p.yaw, sway * 0.028 * Math.sin(now * 0.7 + p.z * 0.11 + 1));
      it.setMatrixAt(n[k]++, t.m.compose(t.p.set(p.x, p.y - SUNK_M, p.z), t.q.setFromEuler(t.e), t.s.setScalar(p.scale)));
    }
    meshes.forEach(({ current: it }, k) => {
      if (!it) return;
      it.count = n[k];
      it.visible = n[k] > 0;
      if (it.visible) it.instanceMatrix.needsUpdate = true;
    });
    stood.x = n[0] || !meshes[1].current ? NaN : camera.position.x; stood.z = camera.position.z;
  });
  return <group name="palms">{shapes.map((g, k) => <instancedMesh key={k} ref={meshes[k]} args={[g, material, spots.length]} frustumCulled={false} castShadow={k === 0} receiveShadow />)}</group>;
}

async function makeDock(soon: boolean) {
  const g = await buildDock(soon ? turn : spare), { brass, rope: cord } = buildBell();
  return {
    ...g, brass, cord, woodLook: surface('wood', { color: '#FFFFFF', shaded: true, tile: 1.3 }), ropeLook: surface('bark', { color: '#FFFFFF', shaded: true, tile: 0.22 }), ironLook: surface('metal', { color: '#FFFFFF', shaded: true }),
    glass: new THREE.MeshStandardMaterial({ color: '#FFD890', emissive: '#FFB648', emissiveIntensity: 0.7, roughness: 0.3 }), bulb: new THREE.CylinderGeometry(0.085, 0.085, 0.32, 10),
  };
}

/** What bears a foot is there at once, and the wood of it as it is made: `soon` for who wakes on it. */
function Dock({ soon }: { soon: boolean }) {
  const [made, setMade] = useState<Made | null>(null);
  useEffect(() => {
    let on = true;
    void makeDock(soon).then((m) => { if (on) setMade(m); else letGo(m); });
    return () => { on = false; };
  }, [soon]);
  useEffect(() => (made ? () => letGo(made) : undefined), [made]);
  useEffect(() => { planks.up = true; return () => { planks.up = false; }; }, []);
  return (
    <>
      {made && <Wood made={made} />}
      <RigidBody type="fixed" colliders={false} userData={TIMBER}>
        {dockSolids.map((s, i) => <CuboidCollider key={i} args={[...s.half]} position={[...s.at]} />)}
        {PILES.map((p, i) => <CylinderCollider key={i} args={[1.2, 0.2]} position={[p.x, dockSolids[0].at[1] + 0.2, p.z]} />)}
      </RigidBody>
    </>
  );
}

type Made = Awaited<ReturnType<typeof makeDock>>;
const letGo = (made: Made) => { for (const x of [made.wood, made.rope, made.iron, made.brass, made.cord, made.glass, made.bulb]) x.dispose(); };

function Wood({ made }: { made: Made }) {
  const lamp = useRef<THREE.PointLight>(null), bell = useRef<THREE.Group>(null);
  useFrame((_, delta) => {
    const night = useGameStore.getState().isDay === false ? 1 : 0, k = 1 - Math.exp(-0.8 * (realDelta(delta) as number));
    made.glass.emissiveIntensity += (0.7 + night * 2.6 - made.glass.emissiveIntensity) * k;
    // Rung, it swings and settles; and the wind never lets it hang quite still.
    const t = (performance.now() - rung.at) / 1000, b = bell.current;
    if (b) b.rotation.z = 0.02 * Math.sin(worldNow() / 900) + (rung.bell && t < 6 ? 0.62 * Math.sin(t * 7.2) * Math.exp(-t * 0.8) : 0);
    if (lamp.current) lamp.current.intensity += (night * 14 - lamp.current.intensity) * k;
  });
  return (
    <>
      <mesh geometry={made.wood} material={made.woodLook} castShadow receiveShadow />
      <mesh geometry={made.rope} material={made.ropeLook} castShadow receiveShadow />
      <mesh geometry={made.iron} material={made.ironLook} castShadow />
      <group ref={bell} position={[BELL.x, BELL.y, BELL.z]}>
        <mesh geometry={made.brass} material={made.ironLook} castShadow />
        <mesh geometry={made.cord} material={made.ropeLook} />
      </group>
      {LAMPS.map((p) => <mesh key={p.z} geometry={made.bulb} material={made.glass} position={[p.x, p.y, p.z]} />)}
      {LAMPS[0] && <PooledLight ref={lamp} position={[LAMPS[0].x - Math.sign(LAMPS[0].x) * 0.4, LAMPS[0].y, LAMPS[0].z]} color="#ffb258" intensity={0} distance={16} decay={1.7} />}
    </>
  );
}

/** Made anew at each return, so whoever sails along the line does not cross it over and over. */
const NEAR_M = 300, LEAVE_M = 360;
export function Cove() {
  const world = useGameStore((s) => s.worldLoadedAt);
  const [near, setNear] = useState<false | 'far' | 'close'>(false), [about, setAbout] = useState(false);
  const camera = useThree((s) => s.camera);
  // The sea is the world's own, so a new world is a new sea.
  const { sea, palms } = useMemo(() => { const here = seaHere(); return { sea: here, palms: palmSpots(here) as Stood[] }; }, [world]);
  useEffect(() => {
    const stand = (s: { x: number; z: number; half: readonly [number, number] }) => ({ ...seaToWorld(sea, s.x, s.z), half: s.half, yaw: sea.yaw as number });
    GameMethods.ship?.setStands([stand(dockStand), stand(dockEnd)], 'cove');
  }, [sea]);
  useFrame(() => {
    const off = Math.hypot(camera.position.x - sea.cove.x, camera.position.z - sea.cove.z);
    if (near ? off > LEAVE_M : off < NEAR_M) setNear(!near && (off < 90 ? 'close' : 'far'));
    const by = Math.hypot(camera.position.x - sea.x, camera.position.z - sea.z) < sea.r + PALMS_M / 4;
    if (by !== about) setAbout(by);
  });
  useTrunks(palms, about);
  return (
    <>
      <Palms spots={palms} />
      {near && <group name="dock" position={[sea.x, 0, sea.z]} rotation={[0, sea.yaw, 0]}><Dock soon={near === 'close'} /></group>}
    </>
  );
}
