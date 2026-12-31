// StarsView.tsx: stars that fall at night (stars.ts): the tail across the sky, the blow where one comes down, and what lies there after under a
// thread of light that goes up out of sight.
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { useFrame } from '@react-three/fiber';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { worldNow } from '../../game/worldClock.ts';
import { skyFrameRef } from '../../render/mood.ts';
import { once } from '../mend/Seal.tsx';
import { Burst } from '../Burst.tsx';
import type { Look } from '../pieces.tsx';
import { light, patch, streak } from '../glows.ts';
import { smooth } from '../../utils/maths.ts';
import { FALL_MS, type Stars } from './stars.ts';
import type { Star } from './starFalls.ts';

const PALE = '#FFCF78', EARTH: Look = { kind: 'rock', color: '#6E5B48', tile: 0.8 };
/** How far out and how high up it is first seen, metres; how tall the light over it is. */
const OUT = 620, UP = 460, TALL = 260;
const GONE_MS = 900;

/** Five points, a little fat, as a child draws one. */
const star = once(() => {
  const line = Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * Math.PI * 2 + Math.PI / 2, r = i % 2 ? 0.25 : 0.52; return new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r); });
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(line), { depth: 0.08, bevelEnabled: true, bevelThickness: 0.11, bevelSize: 0.06, bevelSegments: 3, steps: 1 }).translate(0, 0, -0.04);
  g.computeVertexNormals();
  return g;
});
const column = once(() => mergeGeometries([streak(1, TALL, 1), streak(1, TALL, 1).rotateY(Math.PI / 2)])!);
const tail = once(() => mergeGeometries([streak(1, 1, 0.6), streak(1, 1, 0.6).rotateY(Math.PI / 2)])!);
const pool = once(() => patch(1.8).rotateX(-Math.PI / 2)), halo = once(() => patch(2.4));
const stone = once(() => new MeshStandardNodeMaterial({ name: 'fallen star', color: '#FFD98C', emissive: new THREE.Color('#FFC75E'), emissiveIntensity: 1.5, roughness: 0.35, metalness: 0 }));
const _way = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);

export function OneStar({ s, stars }: { s: Star; stars: Pick<Stars, 'age' | 'gone'> }) {
  const root = useRef<THREE.Group>(null), body = useRef<THREE.Mesh>(null), glow = useRef<THREE.Mesh>(null), beam = useRef<THREE.Mesh>(null), ground = useRef<THREE.Mesh>(null), trail = useRef<THREE.Mesh>(null);
  const m = useMemo(() => ({ glow: light(PALE), beam: light(PALE), ground: light(PALE), trail: light('#BFE4FF') }), []);
  useEffect(() => () => { for (const x of Object.values(m)) x.dispose(); }, [m]);
  useFrame(({ camera }) => {
    if (!root.current || !body.current || !glow.current || !beam.current || !ground.current || !trail.current) return;
    const age = stars.age(s), gone = stars.gone(s);
    root.current.visible = age >= 0 && gone < GONE_MS;
    if (!root.current.visible) return;
    const t = worldNow() / 1000, far = Math.hypot(camera.position.x - s.x, camera.position.z - s.z), k = Math.min(1, age / FALL_MS), left = 1 - k ** 1.5, falls = k < 1, since = (age - FALL_MS) / 1000;
    // It never grows too small to be seen: from a kilometre off the fall is a stroke of light, and the thread over it is a thread.
    const wide = Math.max(1, far * 0.0055), took = gone < 0 ? 0 : gone / GONE_MS, there = smooth(since / 1.2) * (1 - took);
    trail.current.visible = falls || since < 0.7;
    _way.set(s.dx * OUT, UP, s.dz * OUT);
    if (trail.current.visible) {
      trail.current.position.copy(_way).multiplyScalar(left);
      trail.current.scale.set(wide * 5, Math.min(300, _way.length() * (1 - left) + 20), wide * 5);
      trail.current.quaternion.setFromUnitVectors(_up, _way.normalize());
      m.trail.opacity = falls ? 0.95 * smooth(k * 5) : 0.95 * (1 - since / 0.7);
      _way.set(s.dx * OUT, UP, s.dz * OUT);
    }
    body.current.visible = !falls;
    body.current.position.y = 1.5 + Math.sin(t * 1.7) * 0.1 + took * 2.6;
    body.current.rotation.set(0.12 * Math.sin(t * 1.1), t * 1.2 + took * 9, 0);
    body.current.scale.setScalar(Math.max(0.01, 1.35 * smooth(since / 0.5) * (1 - took ** 2)));
    glow.current.position.copy(falls ? _way.multiplyScalar(left) : body.current.position);
    glow.current.quaternion.copy(camera.quaternion);
    const flash = since >= 0 ? Math.exp(-since * 3.4) : 0;
    glow.current.scale.setScalar(falls ? wide * 15 : 2.3 + wide * 0.5 + flash * 26 + took * 5);
    m.glow.opacity = falls ? 1 : (0.6 + 0.12 * Math.sin(t * 2.3)) * (1 - took) + flash * 0.8;
    beam.current.visible = there > 0.01;
    beam.current.scale.set(wide * 2.6, 1, wide * 2.6);
    m.beam.opacity = there * (0.3 + 0.5 * Math.min(1, far / 260) + 0.05 * Math.sin(t * 1.3)) * Math.min(1, skyFrameRef.current.stars * 1.6 + 0.15);
    ground.current.scale.setScalar(5 + flash * 22);
    m.ground.opacity = falls ? 0 : (0.42 * (1 - took)) + flash * 0.9;
  });
  return (
    <group ref={root} position={[s.x, s.y, s.z]} visible={false} name="fallen-star">
      <mesh ref={body} geometry={star()} material={stone()} />
      <mesh ref={glow} geometry={halo()} material={m.glow} renderOrder={6} />
      <mesh ref={beam} geometry={column()} material={m.beam} renderOrder={5} frustumCulled={false} />
      <mesh ref={ground} geometry={pool()} material={m.ground} position={[0, 0.12, 0]} renderOrder={4} />
      <mesh ref={trail} geometry={tail()} material={m.trail} renderOrder={6} frustumCulled={false} />
      <Burst when={() => { const a = stars.age(s); return a > FALL_MS && a < FALL_MS + 3000 ? worldNow() - a + FALL_MS : -1; }} n={34} ring={0.9} up={11} out={5.5} size={0.3} secs={2.2} look={EARTH} />
    </group>
  );
}

export function FallingStars({ stars }: { stars: Stars }) {
  const [near, setNear] = useState(stars.near);
  useFrame(() => { if (stars.near() !== near) setNear(stars.near()); });
  return <>{near.map((s) => <OneStar key={s.key} s={s} stars={stars} />)}</>;
}
