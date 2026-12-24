// SerpentView.tsx: the Tidewyrm on the line, mounted only while it is: swims where the line leads, rears before it slams, and
// at the end bows out of the water and goes. Its place is the float's (fishPose), its mood the cast's (line.ts).
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { GameMethods } from '../GameMethods.ts';
import { worldDelta, worldNow } from '../game/worldClock.ts';
import { cloneSkinned } from '../render/cloneSkinned.ts';
import { drawAs, foldFar } from '../render/characterInstance.ts';
import { MobRealMaterial } from '../render/MobRealMaterial.tsx';
import { loadModel } from '../render/modelLoader.ts';
import { skyLevel } from '../render/skyLight.ts';
import { askAgain } from '../utils/askAgain.ts';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { BIG, BONES, poseSpine, skinGeometry, wrapSkin } from './serpent.ts';
import { fishPose } from './fishPose.ts';
import headUrl from './models/tidewyrm.glb?url';
import hideUrl from './models/tidewyrm-hide.glb?url';

type Real = THREE.MeshStandardMaterial;
interface Wyrm { head: THREE.Group; hide: Real }
let wyrm: Promise<Wyrm> | null = null;
/** Its head and its hide, asked for as soon as a line that it will take is in the water. */
export function loadWyrm(): Promise<Wyrm> {
  return wyrm ??= Promise.all([headUrl, hideUrl].map((url) => askAgain(() => loadModel(url)))).then(([head, hide]) => {
    let worn: Real | null = null;
    hide!.scene.traverse((o) => { if (o.isMesh) worn = (o as THREE.Mesh).material as Real; });
    return { head: foldFar(head!).scene, hide: worn! };
  }).catch((e: unknown) => { wyrm = null; throw e; });
}

const smooth = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };
const _p = new THREE.Vector3(), _o = new THREE.Object3D(), _ahead = new THREE.Vector3();

/** How it stands, and where. */
interface Mood { rear: number; sunk: number; was: boolean; x: number; z: number; set: boolean }

/** Water thrown up where its body breaks it, as it leaps or slams. */
const burst = (s: Mood, slam: boolean) => {
  const x = s.x + (fishPose.from?.dx ?? 0) * 3, z = s.z + (fishPose.from?.dz ?? 0) * 3;
  GameMethods.scatter?.splash(x, SEA_LEVEL, z, slam ? 9 : 6);
  if (slam) GameMethods.scatter?.surge(x, SEA_LEVEL, z, 26);
};

const IDENTITY = new THREE.Matrix4(), SKY = 0.42;

export default function Serpent() {
  const [model, setModel] = useState<Wyrm | null>(null);
  useEffect(() => {
    let on = true;
    loadWyrm().then((m) => { if (on) setModel(m); }, (e: unknown) => { console.warn('The Tidewyrm did not come:', e); });
    return () => { on = false; };
  }, []);
  return model && <Swimming of={model} />;
}

function Swimming({ of }: { of: Wyrm }) {
  const head = useRef<THREE.Group>(null), worn = useRef<(THREE.Mesh | null)[]>([]);
  const st = useRef<Mood>({ rear: 0, sunk: 9, was: false, x: 0, z: 0, set: false });
  const spine = useMemo(() => Array.from({ length: BONES }, () => new THREE.Vector3()), []);
  const hide = useMemo(() => skinGeometry(), []);
  const { root, skull, jaw } = useMemo(() => {
    const root = cloneSkinned(of.head), jaw = root.getObjectByName('jaw')!, skins: THREE.SkinnedMesh[] = [];
    root.traverse((o) => { if (o.isSkinnedMesh) skins.push(o as THREE.SkinnedMesh); });
    for (const m of skins) m.removeFromParent();
    return { root, jaw, skull: skins[0]! };
  }, [of]);
  useEffect(() => () => { hide.dispose(); skull.skeleton.dispose(); }, [hide, skull]);

  useFrame((state, delta) => {
    const c = fishPose.cast, from = fishPose.from, dt = worldDelta(delta), time = worldNow() / 1000, s = st.current;
    if (!c || !from || !head.current) return;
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
    wrapSkin(hide, spine, from.dx, from.dz, time);
    for (const m of worn.current) if (m) (m.material as Real).envMapIntensity = skyLevel.value * SKY;
    // The head: along the neck as it swims, on its angler as it stands.
    _ahead.copy(spine[0]).sub(spine[2]).normalize();
    _p.copy(state.camera.position).sub(spine[0]).normalize();
    _p.y -= 0.2; // it looks down its nose at them, its brow over its eyes
    _ahead.lerp(_p, s.rear * 0.85).normalize();
    head.current.position.copy(spine[0]);
    _o.position.copy(spine[0]);
    _o.lookAt(_p.copy(spine[0]).add(_ahead));
    head.current.quaternion.slerp(_o.quaternion, 1 - Math.exp(-dt * 12));
    jaw.rotation.x = 0.12 + s.rear * (0.46 + 0.07 * Math.sin(time * 30));

    if (up !== s.was && (up || c.phase === 'fight')) burst(s, !up);
    s.was = up;
  });

  return (
    <group name="tidewyrm">
      <mesh ref={(m) => { worn.current[0] = m; }} geometry={hide} frustumCulled={false} castShadow receiveShadow><MobRealMaterial like={of.hide} side={THREE.DoubleSide} /></mesh>
      <group ref={head} scale={BIG * 1.15}>
        <primitive object={root} />
        <skinnedMesh ref={(m) => { worn.current[1] = m; }} geometry={skull.geometry} skeleton={skull.skeleton} frustumCulled={false} castShadow receiveShadow
          onUpdate={(m) => m.bind(skull.skeleton, IDENTITY)} onBeforeRender={() => drawAs(skull.geometry, 'near')} onBeforeShadow={() => drawAs(skull.geometry, 'far')}>
          <MobRealMaterial like={skull.material as Real} />
        </skinnedMesh>
      </group>
    </group>
  );
}
