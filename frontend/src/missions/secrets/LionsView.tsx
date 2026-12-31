// LionsView.tsx: the two lions awake (lions.ts): their eyes on whoever is between them, and the light that fills their ring for
// the one who comes through it backwards.
import { useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useGameStore } from '../../store/useGameStore';
import { worldDelta, worldNow } from '../../game/worldClock.ts';
import { PooledLight } from '../../render/lightPool.jsx';
import { film, light, patch } from '../glows.ts';
import { useOwn } from '../ownStuff.ts';
import { OPEN } from './kind.ts';
import { RING } from './lions.ts';
import type { Statue } from './statues.ts';
import type { Secrets } from './secrets.ts';
import { smooth } from '../../utils/maths.ts';

/** Where the eyes are (scripts/art/shapes/guardian-lion.npz as `lions` sets them down): right, up, front. */
const EYES: readonly (readonly [number, number, number])[] = [[-4.59, 3.87, 8.42], [-4.18, 3.87, 8.45], [4.41, 3.87, 8.44], [4.83, 3.87, 8.4]];
let kept: { halo: THREE.BufferGeometry; film: THREE.BufferGeometry; eye: THREE.BufferGeometry } | null = null;

export function LionsSecret({ at: gate, secrets }: { at: Statue; secrets: Secrets }) {
  const open = useGameStore((s) => { void s.missions; return secrets.found(gate.key) >= OPEN; });
  const k = (kept ??= { halo: patch(2), film: film(RING.r), eye: new THREE.SphereGeometry(1, 14, 10) });
  const own = useOwn(() => ({ look: light(), veil: light(), eye: new THREE.MeshBasicMaterial({ color: '#FFC24A', transparent: true, opacity: 0, toneMapped: false }) }));
  const eyes = useRef<THREE.Group>(null), veil = useRef<THREE.Mesh>(null), v = useRef({ eyes: 0, veil: 0 }).current;
  useFrame(({ camera }, delta) => {
    if (!eyes.current || !veil.current) return;
    const now = worldNow(), dt = worldDelta(delta), near = Math.hypot(camera.position.x - gate.x, camera.position.z - gate.z), since = secrets.since(gate.key);
    const through = secrets.lions.through(gate.key), angry = near < 25 && secrets.lions.threw() < 900;
    const look = near > 60 ? 0 : angry ? 1.6 : open ? 0.45 : near < 11 ? 1 : near < 20 ? 0.35 : 0;
    v.eyes += (look - v.eyes) * Math.min(1, dt * (angry ? 20 : 3));
    const bright = open ? Math.max(0, 1 - since / 2600) : through * 0.45;
    v.veil += (bright - v.veil) * Math.min(1, dt * 7);
    eyes.current.visible = v.eyes > 0.02;
    own.eye.opacity = Math.min(1, v.eyes);
    own.look.opacity = 0.55 * v.eyes * (0.9 + 0.1 * Math.sin(now / 130));
    veil.current.visible = v.veil > 0.01;
    own.veil.opacity = v.veil * (0.85 + 0.15 * Math.sin(now / 260));
    if (open) veil.current.scale.setScalar(0.96 + 0.04 * smooth(since / 500));
  });
  return (
    <group position={[gate.x, gate.y, gate.z]} rotation={[0, gate.yaw, 0]}>
      <group ref={eyes} visible={false}>
        {EYES.map((p, i) => (
          <group key={i} position={p as [number, number, number]}>
            <mesh geometry={k.eye} material={own.eye} scale={[0.05, 0.038, 0.03]} />
            <mesh geometry={k.halo} material={own.look} scale={0.3} position={[0, 0, 0.05]} renderOrder={5} />
          </group>
        ))}
      </group>
      <mesh ref={veil} geometry={k.film} material={own.veil} position={[0, RING.up, 0]} visible={false} renderOrder={5} />
      {open && <PooledLight position={[0, RING.up, 1.5]} intensity={5} distance={11} color="#FFC24A" />}
    </group>
  );
}
