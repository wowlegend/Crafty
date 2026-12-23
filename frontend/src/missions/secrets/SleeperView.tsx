// SleeperView.tsx: the sleeping head's breath going up, and the dreams that hang in it (sleeper.ts).
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useGameStore } from '../../store/useGameStore';
import { worldDelta, worldNow } from '../../game/worldClock.ts';
import { AIR, DREAMS, MOUTH, breathAt, dreamAt } from './sleeper.ts';
import { OPEN } from './kind.ts';
import type { Statue } from './statues.ts';
import type { Secrets } from './secrets.ts';

const GOLD = '#FFC24A', PUFFS = 44, SEEN_M = 170;
const roll = (i: number, k: number) => { const s = Math.sin(i * 91.7 + k * 47.3) * 43758.5453; return s - Math.floor(s); };
const smooth = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };

/** A soft patch, white in its middle and nothing at its edge. */
function patch(power: number) {
  const g = new THREE.RingGeometry(0, 1, 24, 7), p = g.getAttribute('position'), c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) c.fill((1 - Math.min(1, Math.hypot(p.getX(i), p.getY(i)))) ** power, i * 3, i * 3 + 3);
  return g.setAttribute('color', new THREE.BufferAttribute(c, 3));
}
const light = (color: string, opacity: number) => new THREE.MeshBasicMaterial({ color, vertexColors: true, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
let kept: ReturnType<typeof make> | null = null;
function make() {
  const star = new THREE.OctahedronGeometry(1, 0).scale(0.55, 1, 0.55);
  return { star, halo: patch(2), puff: patch(1.4), gold: new THREE.MeshBasicMaterial({ color: '#FFB838', toneMapped: false }), glow: light(GOLD, 0.8), air: light('#EAF6FF', 0.5) };
}
const m = new THREE.Matrix4(), q = new THREE.Quaternion(), at = new THREE.Vector3(), size = new THREE.Vector3(), tone = new THREE.Color();

export function SleeperSecret({ at: head, secrets }: { at: Statue; secrets: Secrets }) {
  const open = useGameStore((s) => { void s.missions; return secrets.found(head.key) >= OPEN; });
  const k = useMemo(() => (kept ??= make()), []);
  const puffs = useRef<THREE.InstancedMesh>(null), dreams = useRef<THREE.Group>(null), sizes = useRef<number[]>(Array(DREAMS.n).fill(open ? 0 : 1));
  const spots = useMemo(() => Array.from({ length: DREAMS.n }, (_, i) => dreamAt(head, i)), [head]);
  useFrame(({ camera }, delta) => {
    const now = worldNow(), dt = worldDelta(delta), mesh = puffs.current, group = dreams.current;
    if (!mesh || !group) return;
    const seen = Math.hypot(camera.position.x - head.x, camera.position.z - head.z) < SEEN_M;
    mesh.visible = seen;
    if (seen) {
      // Out of its mouth in a slow cloud, bending up into the wind and thinning as it goes.
      const c = Math.cos(head.yaw), s = Math.sin(head.yaw);
      for (let i = 0; i < PUFFS; i++) {
        const life = 5200 + 1800 * roll(i, 1), born = Math.floor(now / life + roll(i, 2)), t = (now / life + roll(i, 2)) - born, when = now - t * life;
        const a = roll(i + born * 7, 3) * Math.PI * 2, r = (3 + 8 * roll(i + born * 3, 4)) * smooth(t * 1.6), out = smooth(t * 2.4);
        const x = MOUTH.x + (AIR.x - MOUTH.x) * out + Math.cos(a + t * 2.2) * r, z = MOUTH.z + (AIR.z - MOUTH.z) * out + Math.sin(a + t * 2.2) * r;
        at.set(head.x + x * c + z * s, head.y + MOUTH.up - 0.6 * smooth(t * 5) + 34 * t ** 1.7, head.z - x * s + z * c);
        q.copy(camera.quaternion);
        const big = 0.35 + 2.1 * t;
        mesh.setMatrixAt(i, m.compose(at, q, size.set(big * 0.55, big * (1 + 1.4 * t), 1)));
        mesh.setColorAt(i, tone.setScalar((0.25 + 0.75 * breathAt(when)) * Math.min(1, t * 6) * (1 - t) ** 0.8));
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    group.children.forEach((o, i) => {
      const want = open || secrets.head.caught(head.key, i) ? 0 : 1, have = sizes.current[i] += (want - sizes.current[i]) * Math.min(1, dt * (want ? 2 : 9));
      o.visible = have > 0.02;
      if (!o.visible) return;
      const p = spots[i];
      o.position.set(p.x, p.y + 0.35 * Math.sin(now / 800 + i * 1.7), p.z);
      o.scale.setScalar(have * (1 + (1 - have) * 1.5));
      o.children[0].rotation.y = now / 700 + i;
      o.children[1].quaternion.copy(camera.quaternion);
    });
  });
  return (
    <>
      <instancedMesh ref={puffs} args={[k.puff, k.air, PUFFS]} frustumCulled={false} renderOrder={4} dispose={null} />
      <group ref={dreams}>
        {spots.map((_, i) => (
          <group key={i}>
            <mesh geometry={k.star} material={k.gold} scale={0.85} dispose={null} />
            <mesh geometry={k.halo} material={k.glow} scale={3.2} dispose={null} renderOrder={5} />
          </group>
        ))}
      </group>
    </>
  );
}
