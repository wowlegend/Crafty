// DeepsView.tsx: the ship that lies nearest on the bed of the sea (deeps.ts): her hull, torn open, what still stands of her mainmast and the lamp on it, which is seen from the
// shore; gold light in her hold, with the captain's chest; a thread of bubbles that goes up from her, and all of them at once when the chest is opened. The coral on her is the
// land's own (world/coverProps.ts).
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { RigidBody, TrimeshCollider } from '@react-three/rapier';
import { PooledLight } from '../../render/lightPool.jsx';
import { mastOf } from '../../render/wreckMast.ts';
import { me } from '../../net/players.ts';
import { worldNow } from '../../game/worldClock.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { SEA_LEVEL } from '../../world/oceanProfile.ts';
import { DOWN_M, fromStood, fromWreck, HOLE_AT, LARGE, MOUTH_AT, RIGHTED, type Wreck } from '../../world/wrecks.ts';
import { TIMBER } from '../../world/structureColliders.ts';
import { light, patch, roll, shaded } from '../glows.ts';
import { once } from '../mend/Seal.tsx';
import { TreasureChest } from '../maps/props/Chests.tsx';
import { useParts } from '../maps/props/parts.ts';
import { KEEL_Z, SUNK } from '../../world/wreckShape.ts';
import { wreckWalls } from '../maps/props/wreckWalls.ts';
import { chestOf } from '../../world/wreckHere.ts';
import type { Deeps } from './deeps.ts';

/** How near she stops a body, and how near her small things are drawn, metres. */
const SOLID_M = 90, NEAR_M = 120;
const TRICKLE = 34, BURST = 150, BURST_S = 5;
const bubble = once(() => shaded(new THREE.CircleGeometry(1, 14), (x, y) => 0.16 + 0.84 * Math.hypot(x, y) ** 5)), halo = once(() => patch(2.4));
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _s = new THREE.Vector3();

export function SunkenShips({ deeps }: { deeps: Deeps }) {
  const [near, setNear] = useState<Wreck | null>(null), [close, setClose] = useState(false);
  useFrame(({ camera }) => {
    const w = deeps.near(), by = !!w && Math.hypot(w.x - camera.position.x, w.z - camera.position.z) < SOLID_M;
    if (w !== near) setNear(w);
    if (by !== close) setClose(by);
  });
  return near && <SunkenShip key={near.key} w={near} solid={close} since={deeps.since} lifts={deeps.lifts} />;
}

/** One of them. `since` says how long ago her chest was opened, `lifts` whether the air has this player. */
export function SunkenShip({ w, solid, since = () => -1, lifts = () => false }: { w: Wreck; solid: boolean; since?: (w: Wreck) => number; lifts?: () => boolean }) {
  const parts = useParts('isles'), mast = useMemo(() => mastOf(w), [w]), [open, setOpen] = useState(() => since(w) >= 0);
  const air = useRef<THREE.InstancedMesh>(null), lamp = useRef<THREE.Mesh>(null), gold = useRef<THREE.Mesh>(null), spill = useRef<THREE.Mesh>(null);
  const m = useMemo(() => ({ air: light('#CFEFFF', 0.55), lamp: light('#FFB347', 0.5), gold: light('#FFC24A', 0.5) }), []);
  const walls = useMemo(() => {
    const { points, faces } = wreckWalls(), out = new Float32Array(points.length);
    for (let i = 0; i < points.length; i += 3) { const p = fromWreck(w, [points[i]!, points[i + 1]!, points[i + 2]!]); out[i] = p.x; out[i + 1] = p.y; out[i + 2] = p.z; }
    return { points: out, faces };
  }, [w]);
  const chest = useMemo(() => chestOf(w), [w]), mouth = useMemo(() => fromStood(w, MOUTH_AT), [w]), hole = useMemo(() => fromStood(w, HOLE_AT), [w]);
  useEffect(() => () => { mast.drop(); for (const it of Object.values(m)) it.dispose(); }, [mast, m]);
  useFrame(({ camera }) => {
    const t = worldNow() / 1000, ago = since(w), { x, y, z } = camera.position, far = Math.hypot(x - w.x, z - w.z), night = useGameStore.getState().isDay === false;
    mast.step();
    if (ago >= 0 !== open) setOpen(ago >= 0);
    if (lamp.current) {
      mast.lamp.getWorldPosition(lamp.current.position);
      lamp.current.quaternion.copy(camera.quaternion);
      lamp.current.scale.setScalar(2 + far * (night ? 0.026 : 0.013));
      m.lamp.opacity = (night ? 0.85 : 0.5) * (1 + 0.1 * Math.sin(t * 2.3)) * (y < SEA_LEVEL ? 0.4 : 1);
    }
    // The gold in her hold, and what of it falls out at the hole: the way in, for whoever comes down beside her.
    const shut = far < NEAR_M && y < SEA_LEVEL && ago < 0, out = Math.min(1, Math.max(0, (Math.hypot(x - hole.x, y - hole.y, z - hole.z) - 3) / 6));
    if (gold.current && spill.current) {
      gold.current.visible = shut; spill.current.visible = shut && out > 0;
      gold.current.quaternion.copy(camera.quaternion); spill.current.quaternion.copy(camera.quaternion);
      spill.current.scale.setScalar((3 + far * 0.05) * out);
      gold.current.scale.setScalar(1.5 + 1.7 * Math.min(1, Math.max(0, (Math.hypot(x - chest.x, y - chest.y, z - chest.z) - 2.4) / 4))); // from close by the sand would cut it along a line
      m.gold.opacity = 0.42 + 0.14 * out + 0.1 * Math.sin(t * 1.9);
    }
    const it = air.current;
    if (!it) return;
    it.visible = far < NEAR_M;
    if (!it.visible) return;
    let n = 0;
    const put = (size: number) => { it.setMatrixAt(n++, _m.compose(_p, camera.quaternion, _s.setScalar(size))); };
    for (let i = 0; i < TRICKLE; i++) {
      const high = SEA_LEVEL - 0.1 - mouth.y, k = (t * (0.07 + 0.03 * roll(i, 1)) + roll(i, 2)) % 1, q = roll(i, 3) * 6.28;
      _p.set(mouth.x + (0.25 + k * 0.9) * Math.cos(q + t * 0.8), mouth.y + k * high, mouth.z + (0.25 + k * 0.9) * Math.sin(q + t * 0.8));
      put((0.03 + 0.07 * roll(i, 4)) * (0.6 + k));
    }
    if (ago > 0.9 && ago < BURST_S) {
      const p = me(), rides = lifts();
      for (let i = 0; i < BURST; i++) {
        const own = ago - 0.9 - roll(i, 5) * 1.6, q = roll(i, 6) * 6.28 + own * (1 + 2 * roll(i, 7)), out = 0.35 + 1.5 * roll(i, 8);
        if (own < 0) continue;
        if (rides) _p.set(p.x + Math.cos(q) * out, p.y - 2.6 + 3.4 * roll(i, 9) + Math.sin(own * 5 + i) * 0.3, p.z + Math.sin(q) * out);
        else _p.set(mouth.x + Math.cos(q) * out * 1.4, mouth.y + own * (5 + 5 * roll(i, 9)), mouth.z + Math.sin(q) * out * 1.4);
        if (_p.y < SEA_LEVEL) put(0.05 + 0.2 * roll(i, 10) ** 2);
      }
    }
    it.count = n;
    it.instanceMatrix.needsUpdate = true;
  });
  return (
    <group name="sunken-ship">
      {/* Her model lies as on the beach; about her keel she is turned back up. */}
      <group position={[w.x, w.y - SUNK * LARGE - DOWN_M, w.z]} rotation={[0, w.yaw, 0]} scale={LARGE}>
        <group position={[0, 0, KEEL_Z]} rotation={[-RIGHTED, 0, 0]}>
          <group position={[0, SUNK, -KEEL_Z]}>
            {parts && ['wreck', 'wreck-torn'].map((name) => <mesh key={name} geometry={parts.shape(name)} material={parts.solid} castShadow receiveShadow />)}
            <primitive object={mast.group} />
            <PooledLight position={[0.6, 1.5, 0.2]} color="#ffc861" intensity={11} distance={10} decay={1.5} />
          </group>
        </group>
      </group>
      <group position={[chest.x, chest.y, chest.z]} rotation={[0.03, w.yaw + Math.PI + 0.25, 0.06]}><TreasureChest open={open} /></group>
      <mesh ref={lamp} geometry={halo()} material={m.lamp} frustumCulled={false} renderOrder={4} />
      <mesh ref={gold} geometry={halo()} material={m.gold} position={[chest.x, chest.y + 1.05, chest.z]} frustumCulled={false} renderOrder={4} />
      <mesh ref={spill} geometry={halo()} material={m.gold} position={[hole.x, hole.y + 0.5, hole.z]} frustumCulled={false} renderOrder={4} />
      <instancedMesh ref={air} args={[bubble(), m.air, TRICKLE + BURST]} frustumCulled={false} renderOrder={3} />
      {solid && <RigidBody type="fixed" colliders={false} userData={TIMBER}><TrimeshCollider args={[walls.points, walls.faces]} /></RigidBody>}
    </group>
  );
}
