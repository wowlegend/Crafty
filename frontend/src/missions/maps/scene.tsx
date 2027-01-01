// scene.tsx — what the Three Maps mission stands on the pirate sea: the captain and his tavern, the wreck, Skull Rock's face and its
// fires, the ghost ship and her bottle, the fog, the X with its chest and the five small hoards. Drawn from the
// run (run.ts) each frame; the models are props/'s.
import { Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { RigidBody, TrimeshCollider } from '@react-three/rapier';
import * as THREE from 'three';
import { useGameStore } from '../../store/useGameStore';
import { GameMethods } from '../../GameMethods';
import { worldDelta, worldNow } from '../../game/worldClock.js';
import { PooledLight } from '../../render/lightPool.jsx';
import { SEA_LEVEL } from '../../world/oceanProfile.js';
import { seaFaceAt } from '../../world/seaFace.ts';
import { missionRuns } from '../live.js';
import { Worn } from '../pieces.tsx';
import { useStock } from '../stockUp.ts';
import { MouthRock } from '../MouthRock.tsx';
import { wayIntoSkull } from '../wayIn.ts';
import { surfaceBlockUnderfoot } from '../../world/climate.ts';
import { GlowLamp } from '../props.jsx';
import { DIGS, HOARDS, BLOWS, joined, sanitize } from './rules.ts';
import { FoeBody, FoeShots } from '../../ship/foe/FoeBody.tsx';
import { face, solid } from './skull.ts';
import { Blast } from './Blast.tsx';
import type { MapsRun } from './run.ts';
import type { Flat, Places, Stand } from './places.ts';
import { Bottle, EyeFire, FogBank, HoardChest, JawGate, MapPiece, OldCaptain, Strongbox, Tavern, TreasureChest, TreasureX, Wreck } from './props/index.tsx';

interface RunProps { run: MapsRun }
const ease = (t: number) => { const k = t < 0 ? 0 : t > 1 ? 1 : t; return k * k * (3 - 2 * k); };

/** What stands at a place, there only while the eye is within `m` metres of it. */
function At({ at, m, children }: { at: Stand; m: number; children: ReactNode }) {
  const camera = useThree((s) => s.camera);
  const [near, setNear] = useState(false);
  useFrame(() => {
    const d = Math.hypot(camera.position.x - at.x, camera.position.z - at.z);
    if (d < m !== near && (d < m || d > m * 1.1)) setNear(d < m);
  });
  return near ? <group position={[at.x, at.y, at.z]} rotation={[0, at.yaw, 0]}><Suspense fallback={null}>{children}</Suspense></group> : null;
}

/** The hour, 1 at night. */
const useNight = () => useGameStore((s) => (s.isDay === false ? 1 : 0));

// ---- Skull Rock ------------------------------------------------------------------------------------------------------------

function Face() {
  const { points, faces } = useMemo(() => {
    const g = solid();
    return { points: g.getAttribute('position').array as Float32Array, faces: new Uint32Array(g.index!.array) };
  }, []);
  return (
    <>
      <Worn geometry={face()} look={{ kind: 'rock', color: '#FFFFFF', shaded: true, tile: 3.4, weathered: true }} />
      <RigidBody type="fixed" colliders={false}><TrimeshCollider args={[points, faces]} /></RigidBody>
    </>
  );
}

/** In a socket: the art's own fire, which grows with the distance so it is read from the sea. */
function Eye({ at, lit, both }: { at: Stand; lit: boolean; both: boolean }) {
  return <group position={[at.x, at.y, at.z]} rotation={[0, at.yaw, 0]}><Suspense fallback={null}><EyeFire lit={lit} gold={both} /></Suspense></group>;
}

function Cave({ at, open, taken }: { at: Places; open: boolean; taken: boolean }) {
  const m = at.caveMiddle, { x, z, yaw } = at.skull;
  const way = useMemo(() => {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    return wayIntoSkull((u, v) => surfaceBlockUnderfoot(x + u * c + v * s, z - u * s + v * c).groundY - SEA_LEVEL);
  }, [x, z, yaw]);
  return (
    <>
      <MouthRock way={way} position={[x, SEA_LEVEL, z]} yaw={yaw} />
      <At at={{ ...m, yaw: at.skull.yaw }} m={70}>
        <GlowLamp at={[-5.6, 0, -3.6]} lamp={9} />
        <GlowLamp at={[5.8, 0, -3]} lamp={9} />
        <GlowLamp at={[-1.9, 0, 6.2]} />
        {/* The fires in the eyes shine down through the rock on what the skull has been keeping. */}
        <PooledLight position={[0, 4.2, 2.2]} intensity={open ? 17 : 0} distance={20} decay={1.5} color="#FFCE8C" />
      </At>
      <At at={at.gate} m={260}><JawGate open={open} wide={6} /></At>
      <At at={at.caveBox} m={70}><Strongbox open={taken} /></At>
    </>
  );
}

/** She is made when she first sails here, and gone from the page too once she has gone under. */
export function GhostShip({ run }: RunProps) {
  const [here, setHere] = useState(false);
  useFrame(() => { const shown = run.ghost.shown(); if (shown ? !here : here && run.record().ghost >= BLOWS) setHere(shown); });
  return here && <FoeBody foe={run.ghost} ghost />;
}

/** A thing worth finding, seen from far off: a thin stand of light over it. */
function Beam({ color, tall = 26 }: { color: string; tall?: number }) {
  const mesh = useRef<THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>>(null);
  const g = useMemo(() => {
    const c = new THREE.CylinderGeometry(0.5, 0.9, tall, 16, 1, true).translate(0, tall / 2, 0), n = c.getAttribute('position').count, a = new Float32Array(n * 4), y = c.getAttribute('position');
    for (let i = 0; i < n; i++) a.set([1, 1, 1, 0.55 * (1 - y.getY(i) / tall)], i * 4);
    c.setAttribute('color', new THREE.BufferAttribute(a, 4));
    return c;
  }, [tall]);
  useEffect(() => () => g.dispose(), [g]);
  useFrame(({ camera }) => {
    const m = mesh.current;
    if (!m) return;
    // It is for finding the place from far off: whoever stands there has found it.
    const e = m.matrixWorld.elements, near = ease((Math.hypot(camera.position.x - e[12], camera.position.z - e[14]) - 5) / 16);
    m.material.opacity = (0.6 + 0.25 * Math.sin(worldNow() / 420)) * near;
    m.visible = near > 0;
  });
  return <mesh ref={mesh} geometry={g} frustumCulled={false}><meshBasicMaterial color={color} vertexColors transparent depthWrite={false} blending={THREE.AdditiveBlending} side={THREE.DoubleSide} toneMapped={false} /></mesh>;
}

function Afloat({ run }: RunProps) {
  const root = useRef<THREE.Group>(null);
  useFrame(() => {
    const g = root.current;
    if (!g) return;
    g.visible = run.ghost.bottled();
    if (!g.visible) return;
    const b: Flat = run.bottleAt(), t = worldNow() / 1000;
    g.position.set(b.x, seaFaceAt(b.x, b.z) + 0.15, b.z);
    g.rotation.set(0.25 * Math.sin(t * 1.3), t * 0.3, 0.3 * Math.sin(t * 1.1 + 1), 'YXZ');
  });
  return <group ref={root} visible={false}><Suspense fallback={null}><group scale={1.7}><Bottle /></group></Suspense><Beam color="#8CFFE0" /></group>;
}

/** The piece just won, up out of its box and turning, till it is put away. */
function Won({ run, at }: RunProps & { at: Places }) {
  const root = useRef<THREE.Group>(null);
  const [piece, setPiece] = useState<0 | 1 | null>(null);
  useFrame(() => {
    const w = run.times().taken, age = w ? (worldNow() - w.at) / 1000 : 99;
    const now = w && age < 3.4 && w.piece !== 'reef' ? (w.piece === 'wreck' ? 0 : 1) : null;
    if (now !== piece) setPiece(now);
    if (!root.current || now === null) return;
    const box = now ? at.caveBox : at.wreckBox;
    root.current.position.set(box.x, box.y + 0.4 + 0.62 * ease(age / 0.9), box.z);
    root.current.rotation.y = age * 2.4 * (1 - 0.6 * ease(age / 1.5));
    root.current.scale.setScalar(Math.max(0.01, 1.5 * ease(age / 0.5) * (1 - ease((age - 2.9) / 0.5))));
  });
  return piece === null ? null : <group ref={root}><Suspense fallback={null}><MapPiece piece={piece} /></Suspense><PooledLight position={[0, 0.3, 0]} intensity={5} distance={7} color="#FFE2A0" /></group>;
}

// ---- Sleeper's Isle ----------------------------------------------------------------------------------------------------------

function Fog({ at, whole }: { at: Places; whole: boolean }) {
  const [thick, setThick] = useState(whole ? 0 : 1);
  const left = useRef(thick);
  useFrame((_, delta) => {
    if (left.current === (whole ? 0 : 1)) return;
    left.current = whole ? Math.max(0, left.current - worldDelta(delta) / 9) : 1;
    // A step at a time: the bank is only told when it can be seen to have thinned.
    if (Math.abs(left.current - thick) > 0.03 || left.current === 0 || left.current === 1) setThick(left.current);
  });
  const i = at.isle('sleeper');
  return thick > 0 ? <group position={[i.x, SEA_LEVEL, i.z]}><Suspense fallback={null}><FogBank r={84} thick={thick} /></Suspense></group> : null;
}

const COINS = 90;
/** The chest comes up out of the hole, and when it is opened the gold cannot wait to be out. */
function Treasure({ run, open }: RunProps & { open: boolean }) {
  const root = useRef<THREE.Group>(null), coins = useRef<THREE.InstancedMesh>(null), light = useRef<THREE.PointLight>(null), openedAt = useRef(open ? -Infinity : 0);
  const luck = useMemo(() => Array.from({ length: COINS }, (_, i) => { const r = (k: number) => { const v = Math.sin(i * 91.7 + k * 47.3) * 9871.31; return v - Math.floor(v); }; return { a: r(1) * 6.283, out: 0.8 + r(2) * 2.6, up: 5 + r(3) * 4.5, spin: 4 + r(4) * 9, wait: r(5) * 0.7 }; }), []);
  const m = useMemo(() => new THREE.Matrix4(), []), q = useMemo(() => new THREE.Quaternion(), []), e = useMemo(() => new THREE.Euler(), []), p = useMemo(() => new THREE.Vector3(), []), s = useMemo(() => new THREE.Vector3(), []);
  if (open && openedAt.current === 0) openedAt.current = worldNow();
  useFrame(() => {
    const t = worldNow(), up = ease((t - run.times().chest - 350) / 1300), g = root.current;
    if (g) { g.position.y = -1.7 + 1.62 * (run.times().chest === -Infinity ? 1 : up); g.rotation.z = Math.sin(t / 38) * 0.05 * (up < 1 ? 1 : 0); }
    if (light.current) light.current.intensity = open ? 5 + 1 * Math.sin(t / 210) : 3;
    const c = coins.current, age = open ? (t - openedAt.current) / 1000 : 0;
    if (!c) return;
    c.visible = open && age < 5;
    if (!c.visible) return;
    luck.forEach((l, i) => {
      const k = Math.max(0, age - l.wait), y = Math.max(0.06, 0.9 + l.up * k - 7.5 * k * k), still = 0.9 + l.up * k - 7.5 * k * k < 0.06;
      const kk = still ? (l.up + Math.sqrt(l.up * l.up + 25)) / 15 : k;
      p.set(Math.cos(l.a) * l.out * kk, y, Math.sin(l.a) * l.out * kk);
      c.setMatrixAt(i, m.compose(p, q.setFromEuler(e.set(still ? 0 : k * l.spin, l.a, still ? 0 : k * l.spin * 0.7)), s.setScalar(k > 0 ? Math.min(1, (5 - age) * 2) : 0.001)));
    });
    c.instanceMatrix.needsUpdate = true;
  });
  // Its lock is to the beach the player comes up from.
  return (
    <group rotation={[0, Math.PI, 0]}>
      <group ref={root}><TreasureChest open={open} /></group>
      <PooledLight ref={light} position={[0, 1.8, -0.4]} intensity={3} distance={12} color="#FFD36A" />
      <instancedMesh ref={coins} args={[undefined, undefined, COINS]} frustumCulled={false} visible={false} castShadow>
        <cylinderGeometry args={[0.13, 0.13, 0.03, 16]} />
        <meshStandardMaterial color="#FFCB3D" metalness={0.75} roughness={0.28} emissive="#A86A00" emissiveIntensity={0.55} />
      </instancedMesh>
    </group>
  );
}

export function MapsScene({ run }: RunProps) {
  const at = run.places()!, here = useStock('farShapes');
  const raw = useGameStore((s) => s.missions?.maps);
  const r = useMemo(() => sanitize(raw), [raw]);
  const night = useNight();
  const whole = joined(r), both = r.eyes === 3;
  // Once the giant's own story has come, what is left of the X is its to tell; till then the pirates' chest stands there, open.
  const giant = useGameStore(() => missionRuns().giant?.mapped?.() === false) && r.done;
  useFrame((_, delta) => run.frame(worldDelta(delta)));
  // The wreck stands in her own shoal: the ship is kept off her as off the dock.
  useEffect(() => {
    GameMethods.ship?.setStands([{ x: at.wreck.x, z: at.wreck.z, half: [10.4, 4.6], yaw: at.wreck.yaw }], 'wreck');
    return () => GameMethods.ship?.setStands([], 'wreck');
  }, [at]);
  return (
    <>
      <At at={at.tavern} m={260}><Tavern night={night} /></At>
      <At at={at.captain} m={120}><OldCaptain home={at.captain.yaw + Math.PI} until={() => run.times().talked + 3600} /></At>
      <At at={at.wreck} m={420}><Wreck open={r.wreck} /></At>
      <At at={at.wreckBox} m={60}><Strongbox open={r.m1} /></At>
      <Blast run={run} at={at.kegs} sea={at.wreck.yaw + Math.PI} />
      <group position={[at.skull.x, SEA_LEVEL, at.skull.z]} rotation={[0, at.skull.yaw, 0]}>{here && <Face />}</group>
      {at.eyes.map((e, i) => <Eye key={i} at={e} lit={(r.eyes & (1 << i)) !== 0} both={both} />)}
      <Cave at={at} open={both} taken={r.m2} />
      <GhostShip run={run} />
      <FoeShots foe={run.ghost} />
      {r.ghost >= BLOWS && !r.m3 && <Afloat run={run} />}
      <Won run={run} at={at} />
      <Fog at={at} whole={whole} />
      {whole && !giant && (
        <At at={at.x} m={220}>
          <TreasureX dug={r.digs / DIGS} />
          {!r.digs && <Beam color="#FF8A5C" tall={34} />}
          {r.dig && <Treasure run={run} open={r.done} />}
        </At>
      )}
      {at.hoards.slice(0, HOARDS).map((h, i) => {
        const open = (r.hoards & (1 << i)) !== 0;
        return <At key={i} at={h} m={150}><HoardChest open={open} />{!open && <PooledLight position={[0, 1.2, -0.3]} intensity={3} distance={7} color="#FFD36A" />}</At>;
      })}
    </>
  );
}
