// FriendKite.tsx: the Ember Kite over a friend's head (net/ui/Friends.jsx), inside the group that stands at their feet and
// faces +Z the way they look.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { worldNow } from '../game/worldClock.js';
import { getToonGradient } from '../render/characterStyle.js';
import { CORD_AT } from './wingShape.ts';
import { wingGeometry, rippleWing } from './wingGeometry.js';

const BACK = 1.35; // the wing is built ahead of the eye, to be seen by the one who flies it; over a body it sits over the body
const HAND = [0.36, 0.42, -0.25] as const; // the right hand, from the eye
const CORD = (() => {
  const from = new THREE.Vector3(...HAND), to = new THREE.Vector3(CORD_AT.x, CORD_AT.y + 0.55, CORD_AT.z + BACK);
  const along = to.clone().sub(from);
  return { at: from.clone().addScaledVector(along, 0.5), long: along.length(), turn: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.normalize()) };
})();

/** `m` is the friend's motion, rewritten each frame: `glide` 0 to 1, m/s along the ground and up. `over` is the eye's height over the feet, metres. */
export function FriendKite({ m, over }: { m: Readonly<{ glide: number; speed: number; vy: number }>; over: number }) {
  const root = useRef<THREE.Group>(null);
  const geometry = useMemo(wingGeometry, []);
  const mats = useMemo(() => ({
    cloth: new THREE.MeshToonMaterial({ vertexColors: true, side: THREE.DoubleSide, gradientMap: getToonGradient() }),
    cord: new THREE.MeshToonMaterial({ color: '#4A3020', gradientMap: getToonGradient() }),
  }), []);
  useEffect(() => () => { geometry.dispose(); mats.cloth.dispose(); mats.cord.dispose(); }, [geometry, mats]);
  useFrame(() => {
    const g = root.current;
    if (!g) return;
    g.visible = m.glide > 0.02;
    if (!g.visible) return;
    const time = worldNow() / 1000;
    g.scale.set(m.glide, m.glide, 0.3 + 0.7 * m.glide);
    g.rotation.set(-m.vy * 0.02, Math.PI, Math.sin(time * 1.9) * 0.04);
    rippleWing(geometry, time, 0.5 + m.speed / 26);
  });
  return (
    <group ref={root} position={[0, over, 0]} visible={false}>
      <mesh geometry={geometry} material={mats.cloth} position={[0, 0.55, BACK]} castShadow frustumCulled={false} />
      {[1, -1].map((s) => (
        <group key={s} scale={[s, 1, 1]}>
          <mesh material={mats.cord} position={CORD.at} quaternion={CORD.turn} scale={[1, CORD.long, 1]}><boxGeometry args={[0.022, 1, 0.022]} /></mesh>
        </group>
      ))}
    </group>
  );
}
