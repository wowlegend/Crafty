// SkullView.tsx: the dragon's skull (skull.ts): the glint up its nose, the frost that gathers there, and the sneeze.
import { useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useGameStore } from '../../store/useGameStore';
import { worldNow } from '../../game/worldClock.ts';
import { Burst } from '../Burst.tsx';
import type { Look } from '../pieces.tsx';
import { light, patch, roll } from '../glows.ts';
import { useOwn } from '../ownStuff.ts';
import { OPEN } from './kind.ts';
import { NOSE, SNEEZE } from './skull.ts';
import type { Statue } from './statues.ts';
import type { Secrets } from './secrets.ts';
import { smooth } from '../../utils/maths.ts';

const PUFFS = 46, SEEN_M = 90;
const COINS: Look = { kind: 'metal', color: '#FFC04A' };
let kept: { halo: THREE.BufferGeometry; puff: THREE.BufferGeometry; star: THREE.BufferGeometry; gold: THREE.Material } | null = null;
const m = new THREE.Matrix4(), q = new THREE.Quaternion(), turn = new THREE.Quaternion(), at = new THREE.Vector3(), size = new THREE.Vector3(), tone = new THREE.Color();

export function SkullSecret({ at: skull, secrets }: { at: Statue; secrets: Secrets }) {
  const n = useGameStore((s) => { void s.missions; return secrets.found(skull.key); }), open = n >= OPEN;
  const k = (kept ??= { halo: patch(2), puff: patch(1.4), star: new THREE.OctahedronGeometry(1, 0).scale(0.55, 1, 0.55), gold: new THREE.MeshBasicMaterial({ color: '#FFB838', toneMapped: false }) });
  const own = useOwn(() => ({ glint: light(undefined, 0.9), air: light('#DCEEFF', 0.6) }));
  const root = useRef<THREE.Group>(null), glint = useRef<THREE.Group>(null), puffs = useRef<THREE.InstancedMesh>(null);
  /** When he sneezed, for whoever was there to see it. */
  const blew = () => { const ago = secrets.skull.sneezed(); return open && ago < 6000 ? worldNow() - ago : -1; };
  useFrame(({ camera }) => {
    const g = glint.current, air = puffs.current;
    if (!root.current || !g || !air) return;
    const now = worldNow(), d = Math.hypot(camera.position.x - skull.x, camera.position.z - skull.z), since = secrets.since(skull.key), at0 = blew();
    root.current.visible = d < SEEN_M;
    if (d >= SEEN_M) return;
    // The glint trembles when he draws breath, and is gone with the sneeze.
    const draws = n > 0 && since < 1100 ? Math.sin(now / 24) * 0.05 * (1 - since / 1100) * n : 0;
    g.visible = !open || (at0 < 0 && since < SNEEZE.after);
    g.position.set(draws, 0.02 * Math.sin(now / 400), -0.35);
    g.children[0].rotation.y = now / 600;
    const wink = 0.55 + 0.45 * Math.max(0, Math.sin(now / 380)) ** 6;
    g.children[1].scale.setScalar(0.62 * wink + Math.abs(draws) * 4);
    q.copy(camera.quaternion).premultiply(turn.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, -(skull.yaw + NOSE.turn)));
    g.children[1].quaternion.copy(q);

    // Drawn in with each breath; blown out over the grass at the last.
    const out = at0 > 0 ? (now - at0) / 1000 : -1, sniffs = out < 0 && n > 0 && since < 900;
    air.visible = sniffs || (out >= 0 && out < 2.6);
    if (!air.visible) return;
    for (let i = 0; i < PUFFS; i++) {
      const a = roll(i, 1) * 6.3, r = Math.sqrt(roll(i, 2));
      if (sniffs) {
        const t = Math.min(1, Math.max(0, (since / 900) * 1.5 - roll(i, 3) * 0.5)), z = 2.6 * (1 - t) ** 1.4;
        at.set(Math.cos(a) * r * (0.12 + z * 0.45), Math.sin(a) * r * (0.12 + z * 0.45), z);
        size.setScalar(0.3 * (0.4 + z * 0.3));
        tone.setScalar(0.7 * Math.sin(Math.PI * t));
      } else {
        const t = Math.max(0, out - roll(i, 3) * 0.3), far = (4 + 13 * roll(i, 4)) * (1 - Math.exp(-t * 3.2)), wide = 0.1 + far * 0.3;
        at.set(Math.cos(a) * r * wide, Math.sin(a) * r * wide * 0.7 + far * 0.02 + t * 0.35, far);
        size.setScalar(0.3 + far * 0.17);
        tone.setScalar(0.7 * smooth(t * 14) * Math.exp(-t * 1.9));
      }
      air.setMatrixAt(i, m.compose(at, q, size));
      air.setColorAt(i, tone);
    }
    air.instanceMatrix.needsUpdate = true;
    if (air.instanceColor) air.instanceColor.needsUpdate = true;
  });
  const face = skull.yaw + NOSE.turn, c = Math.cos(skull.yaw), s = Math.sin(skull.yaw);
  return (
    <group ref={root} position={[skull.x + NOSE.x * c + NOSE.z * s, skull.y + NOSE.up, skull.z - NOSE.x * s + NOSE.z * c]} rotation={[0, face, 0]}>
      <group ref={glint}>
        <mesh geometry={k.star} material={k.gold} scale={0.15} />
        <mesh geometry={k.halo} material={own.glint} renderOrder={5} />
      </group>
      <instancedMesh ref={puffs} args={[k.puff, own.air, PUFFS]} visible={false} frustumCulled={false} renderOrder={5} />
      <group position={[0, 0, 1.2]}><Burst when={blew} n={40} ring={0.4} up={5.5} out={4.2} size={0.13} secs={2} look={COINS} /></group>
    </group>
  );
}
