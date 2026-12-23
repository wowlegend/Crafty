// Serpent.tsx: the Tidewyrm on the line, mounted only while it is: swims where the line leads, rears before it slams, and
// at the end bows out of the water and goes. Its place is the float's (fishPose), its mood the cast's (line.ts).
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { worldDelta, worldNow } from '../game/worldClock.ts';
import { getToonGradient } from '../render/characterStyle.js';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { BIG, BONES, headGeometry, poseSpine, skinGeometry, wrapSkin } from './serpentShape.js';
import { fishPose } from './fishPose.ts';

const smooth = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };
const SPRAY = 90;
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _q = new THREE.Quaternion(), _o = new THREE.Object3D(), _ahead = new THREE.Vector3();

/** How it stands, and the spray of its last leap or slam: seconds since, how big, and where. */
interface Mood { rear: number; sunk: number; burst: number; big: number; bx: number; bz: number; was: boolean; x: number; z: number; set: boolean }

const burst = (s: Mood, big: number) => { s.burst = 0; s.big = big; s.bx = s.x + (fishPose.from?.dx ?? 0) * 3; s.bz = s.z + (fishPose.from?.dz ?? 0) * 3; };

export default function Serpent() {
  const head = useRef<THREE.Group>(null), jaw = useRef<THREE.Group>(null), spray = useRef<THREE.InstancedMesh>(null), wave = useRef<THREE.Mesh>(null);
  const st = useRef<Mood>({ rear: 0, sunk: 9, burst: 9, big: 0, bx: 0, bz: 0, was: false, x: 0, z: 0, set: false });
  const spine = useMemo(() => Array.from({ length: BONES }, () => new THREE.Vector3()), []);
  const kit = useMemo(() => ({
    skin: skinGeometry(), ...headGeometry(),
    ring: new THREE.TorusGeometry(1, 0.13, 8, 48).rotateX(Math.PI / 2),
    hide: new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: getToonGradient(), side: THREE.DoubleSide }),
    glow: new THREE.MeshBasicMaterial({ color: '#FFFFFF', vertexColors: true, toneMapped: false }),
    drop: new THREE.MeshBasicMaterial({ color: '#E8F8FF' }),
    foam: new THREE.MeshBasicMaterial({ color: '#E9FAFF', transparent: true, depthWrite: false }),
  }), []);
  const fly = useMemo(() => Array.from({ length: SPRAY }, (_, i) => ({ a: i * 2.399, out: 1.5 + ((i * 7) % 10) * 0.55, up: 6 + ((i * 13) % 11) * 0.8, s: 0.1 + ((i * 5) % 7) * 0.03 })), []);
  useEffect(() => () => { for (const v of Object.values(kit)) v.dispose(); }, [kit]);

  useFrame((state, delta) => {
    const c = fishPose.cast, from = fishPose.from, dt = worldDelta(delta), time = worldNow() / 1000, s = st.current;
    if (!c || !from || !head.current || !jaw.current || !spray.current || !wave.current) return;
    const up = c.rear > 0 || c.phase === 'land';
    // It comes up fast and is down faster; beaten, it stands a moment and sinks.
    const want = c.phase === 'land' ? 1 - smooth((c.t - 2.1) / 0.8) : c.rear > 0.22 ? 1 : 0;
    s.rear += (want - s.rear) * (1 - Math.exp(-dt * (want > s.rear ? 4.5 : 13)));
    const sunk = c.phase === 'land' ? 18 * smooth((c.t - 2.4) / 1) : c.pullOut ? 1.4 : c.running ? 0.3 : 0.8;
    s.sunk += (sunk - s.sunk) * (1 - Math.exp(-dt * 3));
    if (!s.set) { s.set = true; s.x = fishPose.fx; s.z = fishPose.fz; }
    const e = 1 - Math.exp(-dt * 6);
    s.x += (fishPose.fx - s.x) * e; s.z += (fishPose.fz - s.z) * e;
    poseSpine(spine, { x: s.x + from.dx, z: s.z + from.dz, face: SEA_LEVEL + 0.2, dx: from.dx, dz: from.dz, time, rear: s.rear, sunk: s.sunk, speed: c.running || c.pullOut ? 3.2 : 0.6 });
    wrapSkin(kit.skin, spine);
    // The head: along the neck as it swims, on its angler as it stands.
    _ahead.copy(spine[0]).sub(spine[2]).normalize();
    _p.copy(state.camera.position).sub(spine[0]).normalize();
    _p.y += 0.18; // its chin up a little, its brow over its eyes
    _ahead.lerp(_p, s.rear * 0.85).normalize();
    head.current.position.copy(spine[0]);
    _o.position.copy(spine[0]);
    _o.lookAt(_p.copy(spine[0]).add(_ahead));
    head.current.quaternion.slerp(_o.quaternion, 1 - Math.exp(-dt * 12));
    jaw.current.rotation.x = 0.12 + s.rear * (0.62 + 0.08 * Math.sin(time * 30));

    if (up && !s.was) burst(s, 0.8);
    if (!up && s.was && c.phase === 'fight') burst(s, 1);
    s.was = up;
    s.burst += dt;
    const k = s.burst / 1.5;
    spray.current.visible = k < 1;
    if (k < 1) {
      for (let i = 0; i < SPRAY; i++) {
        const d = fly[i], t = s.burst;
        _p.set(s.bx + Math.cos(d.a) * d.out * t * 3.4, SEA_LEVEL + d.up * 1.35 * s.big * t - 8.5 * t * t, s.bz + Math.sin(d.a) * d.out * t * 3.4);
        const w = d.s * 2.6 * (1 - k);
        spray.current.setMatrixAt(i, _m.compose(_p, _q.identity(), _s.set(w, w * 1.7, w)));
      }
      spray.current.instanceMatrix.needsUpdate = true;
    }
    // The wave the slam sends out.
    const w = s.big === 1 ? s.burst / 1.3 : 1;
    wave.current.visible = w < 1;
    if (w < 1) {
      wave.current.position.set(s.bx, SEA_LEVEL + 0.35, s.bz);
      wave.current.scale.set(2 + 26 * w, 7 * (1 - w), 2 + 26 * w);
      kit.foam.opacity = 0.85 * (1 - w);
    }
  });

  return (
    <group name="tidewyrm">
      <mesh geometry={kit.skin} material={kit.hide} frustumCulled={false} castShadow />
      <group ref={head} scale={BIG * 1.15}>
        <mesh geometry={kit.skull} material={kit.hide} frustumCulled={false} castShadow />
        <mesh geometry={kit.eyes} material={kit.glow} frustumCulled={false} />
        <group ref={jaw} position={[0, -0.16, 0.05]}><mesh geometry={kit.jaw} material={kit.hide} frustumCulled={false} /></group>
      </group>
      <instancedMesh ref={spray} args={[undefined, kit.drop, SPRAY]} visible={false} frustumCulled={false}><boxGeometry args={[1, 1, 1]} /></instancedMesh>
      <mesh ref={wave} geometry={kit.ring} material={kit.foam} visible={false} frustumCulled={false} />
    </group>
  );
}
