// SerpentView.tsx: the Tidewyrm on the line, mounted only while it is: swims where the line leads, rears before it slams, and
// at the end bows out of the water and goes. Its place is the float's (fishPose.ts), its mood the cast's (line.ts).
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { GameMethods } from '../GameMethods.ts';
import { worldDelta, worldNow } from '../game/worldClock.ts';
import { getToonGradient } from '../render/characterStyle.js';
import type { Point } from '../types/place.ts';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { BIG, BONES, headGeometry, poseSpine, skinGeometry, wrapSkin } from './serpent.ts';
import type { FishPose } from './fishPose.ts';

const smooth = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };
const _p = new THREE.Vector3(), _o = new THREE.Object3D(), _ahead = new THREE.Vector3();

/** How it stands, and where. */
interface Mood { rear: number; sunk: number; was: boolean; x: number; z: number; set: boolean }

/** Water thrown up where its body breaks it, as it leaps or slams. */
const burst = (s: Mood, from: { dx: number; dz: number }, slam: boolean) => {
  const x = s.x + from.dx * 3, z = s.z + from.dz * 3;
  GameMethods.scatter?.splash(x, SEA_LEVEL, z, slam ? 9 : 6);
  if (slam) GameMethods.scatter?.surge(x, SEA_LEVEL, z, 26);
};

/** `pose`: whose line it is on (scene.tsx Angler). `eye`: where they are, if that is not where the picture is taken from. */
export default function Serpent({ pose, eye }: { pose: Pick<FishPose, 'cast' | 'from' | 'fx' | 'fz'>; eye?: Readonly<Point> }) {
  const head = useRef<THREE.Group>(null), jaw = useRef<THREE.Group>(null);
  const st = useRef<Mood>({ rear: 0, sunk: 9, was: false, x: 0, z: 0, set: false });
  const spine = useMemo(() => Array.from({ length: BONES }, () => new THREE.Vector3()), []);
  const kit = useMemo(() => ({
    skin: skinGeometry(), ...headGeometry(),
    hide: new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: getToonGradient(), side: THREE.DoubleSide }),
    glow: new THREE.MeshBasicMaterial({ color: '#FFFFFF', vertexColors: true, toneMapped: false }),
  }), []);
  useEffect(() => () => { for (const v of Object.values(kit)) v.dispose(); }, [kit]);

  useFrame((state, delta) => {
    const c = pose.cast, from = pose.from, dt = worldDelta(delta), time = worldNow() / 1000, s = st.current;
    if (!c || !from || !head.current || !jaw.current) return;
    const up = c.rear > 0 || c.phase === 'land';
    // It comes up fast and is down faster; beaten, it stands a moment and sinks.
    const want = c.phase === 'land' ? 1 - smooth((c.t - 2.1) / 0.8) : c.rear > 0.22 ? 1 : 0;
    s.rear += (want - s.rear) * (1 - Math.exp(-dt * (want > s.rear ? 4.5 : 13)));
    const sunk = c.phase === 'land' ? 18 * smooth((c.t - 2.4) / 1) : c.pullOut ? 1.4 : c.running ? 0.3 : 0.8;
    s.sunk += (sunk - s.sunk) * (1 - Math.exp(-dt * 3));
    if (!s.set) { s.set = true; s.x = pose.fx; s.z = pose.fz; }
    const e = 1 - Math.exp(-dt * 6);
    s.x += (pose.fx - s.x) * e; s.z += (pose.fz - s.z) * e;
    poseSpine(spine, { x: s.x + from.dx, z: s.z + from.dz, face: SEA_LEVEL + 0.2, dx: from.dx, dz: from.dz, time, rear: s.rear, sunk: s.sunk, speed: c.running || c.pullOut ? 3.2 : 0.6 });
    wrapSkin(kit.skin, spine);
    // The head: along the neck as it swims, on its angler as it stands.
    _ahead.copy(spine[0]).sub(spine[2]).normalize();
    _p.copy(eye ?? state.camera.position).sub(spine[0]).normalize();
    _p.y += 0.18; // its chin up a little, its brow over its eyes
    _ahead.lerp(_p, s.rear * 0.85).normalize();
    head.current.position.copy(spine[0]);
    _o.position.copy(spine[0]);
    _o.lookAt(_p.copy(spine[0]).add(_ahead));
    head.current.quaternion.slerp(_o.quaternion, 1 - Math.exp(-dt * 12));
    jaw.current.rotation.x = 0.12 + s.rear * (0.62 + 0.08 * Math.sin(time * 30));

    if (up !== s.was && (up || c.phase === 'fight')) burst(s, from, !up);
    s.was = up;
  });

  return (
    <group name="tidewyrm">
      <mesh geometry={kit.skin} material={kit.hide} frustumCulled={false} castShadow />
      <group ref={head} scale={BIG * 1.15}>
        <mesh geometry={kit.skull} material={kit.hide} frustumCulled={false} castShadow />
        <mesh geometry={kit.eyes} material={kit.glow} frustumCulled={false} />
        <group ref={jaw} position={[0, -0.16, 0.05]}><mesh geometry={kit.jaw} material={kit.hide} frustumCulled={false} /></group>
      </group>
    </group>
  );
}
