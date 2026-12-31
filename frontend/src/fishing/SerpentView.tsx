// SerpentView.tsx: the Tidewyrm on the line, mounted only while it is: swims where the line leads, rears before it slams, and
// at the end bows out of the water and goes. Its place is the float's (fishPose), its mood the cast's (line.ts). A friend's is the same one, from what their page tells (FriendSerpent.tsx).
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
import { DOES, doesOf } from './line.ts';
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

/** One on a line: where the line leads, which way that lies from its angler, what it is about (line.ts DOES), and whose eyes it looks into. */
export interface OnLine { x: number; z: number; dx: number; dz: number; does: number; eye: THREE.Vector3 }
/** Writes how it is now; false while nobody has one. */
export type ReadsLine = (out: OnLine, camera: THREE.Camera) => boolean;
const ownLine: ReadsLine = (out, camera) => {
  const { cast, from, fx, fz } = fishPose;
  if (!cast || !from) return false;
  out.x = fx; out.z = fz; out.dx = from.dx; out.dz = from.dz; out.does = doesOf(cast); out.eye.copy(camera.position);
  return true;
};

/** How it stands, and where; `t` seconds of what it is about. */
interface Mood { rear: number; sunk: number; was: boolean; x: number; z: number; set: boolean; does: number; t: number }

/** Water thrown up where its body breaks it, as it leaps or slams. */
const burst = (s: Mood, on: OnLine, slam: boolean) => {
  const x = s.x + on.dx * 3, z = s.z + on.dz * 3;
  GameMethods.scatter?.splash(x, SEA_LEVEL, z, slam ? 9 : 6);
  if (slam) GameMethods.scatter?.surge(x, SEA_LEVEL, z, 26);
};

const IDENTITY = new THREE.Matrix4(), SKY = 0.42;

export default function Serpent({ reads = ownLine, breaks }: { reads?: ReadsLine; /** Hears of it as it leaps, or slams. */ breaks?: (slam: boolean, x: number, z: number) => void }) {
  const [model, setModel] = useState<Wyrm | null>(null);
  useEffect(() => {
    let on = true;
    loadWyrm().then((m) => { if (on) setModel(m); }, (e: unknown) => { console.warn('The Tidewyrm did not come:', e); });
    return () => { on = false; };
  }, []);
  return model && <Swimming of={model} reads={reads} breaks={breaks} />;
}

function Swimming({ of, reads, breaks }: { of: Wyrm; reads: ReadsLine; breaks: ((slam: boolean, x: number, z: number) => void) | undefined }) {
  const head = useRef<THREE.Group>(null), worn = useRef<(THREE.Mesh | null)[]>([]);
  const st = useRef<Mood>({ rear: 0, sunk: 9, was: false, x: 0, z: 0, set: false, does: 0, t: 0 });
  const on = useMemo<OnLine>(() => ({ x: 0, z: 0, dx: 0, dz: 1, does: 0, eye: new THREE.Vector3() }), []);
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
    const dt = worldDelta(delta), time = worldNow() / 1000, s = st.current;
    if (!head.current || !reads(on, state.camera)) return;
    const { does } = on, up = does >= DOES.stands, beaten = does === DOES.beaten;
    s.t = does === s.does ? s.t + dt : 0;
    s.does = does;
    // It comes up fast and is down faster; beaten, it stands a moment and sinks.
    const want = beaten ? 1 - smooth((s.t - 2.1) / 0.8) : does === DOES.stands ? 1 : 0;
    s.rear += (want - s.rear) * (1 - Math.exp(-dt * (want > s.rear ? 4.5 : 13)));
    const sunk = beaten ? 18 * smooth((s.t - 2.4) / 1) : does === DOES.goes ? 1.4 : does === DOES.runs ? 0.3 : 0.8;
    s.sunk += (sunk - s.sunk) * (1 - Math.exp(-dt * 3));
    if (!s.set) { s.set = true; s.x = on.x; s.z = on.z; }
    const e = 1 - Math.exp(-dt * 6);
    s.x += (on.x - s.x) * e; s.z += (on.z - s.z) * e;
    poseSpine(spine, { x: s.x + on.dx, z: s.z + on.dz, face: SEA_LEVEL + 0.2, dx: on.dx, dz: on.dz, time, rear: s.rear, sunk: s.sunk, speed: does === DOES.runs || does === DOES.goes ? 3.2 : 0.6 });
    wrapSkin(hide, spine, on.dx, on.dz, time);
    for (const m of worn.current) if (m) (m.material as Real).envMapIntensity = skyLevel.value * SKY;
    // The head: along the neck as it swims, on its angler as it stands.
    _ahead.copy(spine[0]).sub(spine[2]).normalize();
    _p.copy(on.eye).sub(spine[0]).normalize();
    _p.y -= 0.2; // it looks down its nose at them, its brow over its eyes
    _ahead.lerp(_p, s.rear * 0.85).normalize();
    head.current.position.copy(spine[0]);
    _o.position.copy(spine[0]);
    _o.lookAt(_p.copy(spine[0]).add(_ahead));
    head.current.quaternion.slerp(_o.quaternion, 1 - Math.exp(-dt * 12));
    jaw.rotation.x = 0.12 + s.rear * (0.46 + 0.07 * Math.sin(time * 30));

    if (up !== s.was) { burst(s, on, !up); breaks?.(!up, s.x, s.z); }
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
