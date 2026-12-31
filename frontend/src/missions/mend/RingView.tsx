// RingView.tsx: the great broken ring before the Hearth as it is drawn (ring.ts says which pieces have joined): round steps, six
// pieces lying where they fell or standing in gold, and the five stones that lead away.
import { crownLive } from '../../world/crown.ts';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { CuboidCollider, CylinderCollider, RigidBody } from '@react-three/rapier';
import { HOME_RING } from '../../world/hubLayout.ts';
import { useGameStore } from '../../store/useGameStore';
import { useStock } from '../stockUp.ts';
import { worldNow } from '../../game/worldClock.ts';
import { PooledLight } from '../../render/lightPool.jsx';
import { stillToCome } from '../../render/stagedDraws.ts';
import { surface } from '../../render/surface.ts';
import { RING } from './arcs.ts';
import { COLOURS, goldLook, Kerb, mendedSteps, Moss, stoneLook } from './Seal.tsx';
import { JOIN, type HomeRing } from './ring.ts';
import { arcs, court, JOINT, MIDDLE, PARTS, signs, steps, STEPS, WAY, wayAt, ways, type Part } from './ringShapes.ts';
import { smooth } from '../../utils/maths.ts';
import { preloadEnding, showEnding } from '../../ui/ending/ending.ts';

const DRAWN_M = 260;

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const Q = (x: number, y: number, z: number) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));
/** Where each piece fell: the two lowest still lean in the steps, the rest lie round them, clear of the way through. */
const FELL: Record<Part, { at: THREE.Vector3; turn: THREE.Quaternion }> = {
  bell: { at: V(-2.35, 1.0, 0.25), turn: Q(-0.16, 0.12, 0.2) },
  mirror: { at: V(2.5, 0.85, -0.3), turn: Q(0.14, -0.1, -0.3) },
  pup: { at: V(-6.9, 0.42, 1.4), turn: Q(-Math.PI / 2 + 0.07, 0.5, 0) },
  tower: { at: V(6.6, 0.75, -1.2), turn: Q(-1.12, -0.7, 0.2) },
  maps: { at: V(-5.2, 0.9, -4.6), turn: Q(-0.95, 0.8, -0.5) },
  giant: { at: V(4.9, 0.5, -5.6), turn: Q(-Math.PI / 2 - 0.05, 2.5, 0) },
};
const STILL = new THREE.Quaternion();

function Piece({ id, age, solid }: { id: Part; age: () => number; solid: boolean }) {
  const { stone, gold, sign, at } = arcs[id](), fell = FELL[id];
  const home = useMemo(() => V(at.x, at.y + MIDDLE, 0), [at]);
  const group = useRef<THREE.Group>(null), vein = useRef<THREE.Mesh>(null), light = useRef<{ intensity: number } | null>(null), stood = useRef('');
  const [whole, setWhole] = useState(() => age() > 0);
  const metal = useMemo(() => goldLook().clone(), []);
  const seams = useMemo(() => { const g = new THREE.BufferGeometry(); g.setAttribute('position', gold.getAttribute('position')); g.setAttribute('normal', gold.getAttribute('normal')); g.setIndex(gold.getIndex()); return g; }, [gold]);
  useEffect(() => () => { metal.dispose(); seams.dispose(); }, [metal, seams]);
  useFrame(() => {
    const t = age(), phase = t < 0 ? 'fell' : t > JOIN.over ? 'whole' : '', g = group.current;
    if (g && (phase === '' || phase !== stood.current)) {
      stood.current = phase;
      const k = t < 0 ? 0 : smooth(t / JOIN.rise);
      g.position.lerpVectors(fell.at, home, k);
      // Up and out over the others, then in.
      g.position.y += Math.sin(k * Math.PI) * 1.6;
      g.position.z += Math.sin(k * Math.PI) * (fell.at.z < 0 ? -0.9 : 0.9);
      g.quaternion.slerpQuaternions(fell.turn, STILL, smooth(k * 1.1));
    }
    if ((t > 0) !== whole) setWhole(t > 0);
    const run = t < 0 ? 0 : smooth((t - JOIN.gold) / (JOIN.full - JOIN.gold)), flash = t > JOIN.full && t < JOIN.over ? 1 - (t - JOIN.full) / (JOIN.over - JOIN.full) : 0;
    const night = useGameStore.getState().isDay === false;
    if (vein.current) { vein.current.visible = run > 0; seams.setDrawRange(0, Math.floor(((seams.getIndex()?.count ?? 0) / 3) * run) * 3); }
    metal.emissiveIntensity = run * (night ? 1.7 : 1) * 1.5 * (0.8 + 0.1 * Math.sin(worldNow() / 800 + JOINT[id])) * (1 + 1.6 * flash);
    if (light.current) light.current.intensity = run * (night ? 2.4 : 0.8) * (1 + flash);
  });
  return (
    <>
      <group ref={group}>
        <mesh geometry={stone} material={stoneLook()} castShadow={solid} receiveShadow />
        <mesh geometry={sign} material={whole ? metal : surface('worn', { color: COLOURS.sign })} />
        <mesh ref={vein} geometry={seams} material={metal} visible={false} />
        <PooledLight ref={(l: { intensity: number } | null) => { light.current = l; }} position={[0, 0, 1.3]} color="#FFA040" intensity={0} distance={5} />
      </group>
      {solid && (
        <RigidBody key={String(whole)} type="fixed" colliders={false} position={whole ? home.toArray() : fell.at.toArray()} quaternion={whole ? STILL : fell.turn}>
          <CuboidCollider args={[1.75, 0.6, RING.deep / 2]} rotation={[0, 0, -Math.PI / 2 + (JOINT[id] + 0.5) * (Math.PI / 3) + Math.PI / 2]} />
        </RigidBody>
      )}
    </>
  );
}

/** The sign on each stone that leads away: gold once its place can be gone to. */
function Ways({ ring }: { ring: HomeRing }) {
  const [open, setOpen] = useState(''), metal = goldLook();
  const asked = useRef(0);
  useFrame(() => { if (asked.current++ % 20) return; const now = PARTS.slice(0, 5).filter((id) => ring.done(id)).join(); if (now !== open) setOpen(now); });
  return (
    <>
      <mesh geometry={ways()} material={surface('worn', { color: COLOURS.step })} receiveShadow />
      {PARTS.slice(0, 5).map((id, i) => {
        const { x, z } = wayAt(i);
        return <mesh key={id} geometry={signs[id]()} material={open.split(',').includes(id) ? metal : surface('worn', { color: COLOURS.sign })} position={[x, WAY.h - 0.01, z]} rotation={[-Math.PI / 2, 0, 0]} />;
      })}
    </>
  );
}

/** The steps and the court round them: the gold runs through them a share for each piece that has joined, up to the ring's foot. */
function Steps({ ring, close }: { ring: HomeRing; close: boolean }) {
  const mesh = useRef<THREE.Mesh>(null), floor = useRef<THREE.Mesh>(null);
  useFrame(() => { if (mesh.current && floor.current) crownLive.mended = mesh.current.userData.mended = floor.current.userData.mended = PARTS.reduce((n, id) => n + smooth((ageOf(ring, id) - JOIN.full + 300) / 1500), 0) / PARTS.length; });
  return (
    <>
      <mesh ref={mesh} geometry={steps()} material={mendedSteps()} castShadow={close} receiveShadow />
      <mesh ref={floor} geometry={court()} material={mendedSteps()} receiveShadow />
    </>
  );
}

/** The film waits so many frames for the ring's last stone. */
const MOST = 15;

/** For the opening film (night/opening.ts): whether the ring has been put in the picture on this page, and, while the film shows it as
 *  it once was, how whole it stands (`age`, ring.ts). */
export const ringShown: { yet: boolean; age: (() => number | null) | null } = { yet: false, age: null };
const ageOf = (ring: HomeRing, id: Part) => ringShown.age?.() ?? ring.age(id);

export function HomeRingScene({ ring }: { ring: HomeRing }) {
  // The ring closes the story, and the ending follows its film. It is fetched as the last piece is won, a whole way home before.
  const owed = useGameStore((s) => (s.missions?.giant as { owed?: boolean } | undefined)?.owed === true);
  useEffect(() => { if (owed) preloadEnding(); }, [owed]);
  useEffect(() => { ring.onWhole(showEnding); return () => ring.onWhole(null); }, [ring]);
  const [near, setNear] = useState(0), [where, setWhere] = useState(''), here = useStock('homeShapes'), asked = useRef(0); // 0 out of sight, 1 seen, 2 close by
  const all = useRef<THREE.Group>(null), drawn = useRef(0);
  useFrame(() => {
    if (here && near === 2 && !ringShown.yet) ringShown.yet = drawn.current++ > MOST || (drawn.current > 2 && !stillToCome(all.current));
    if (asked.current++ % 15) return;
    const p = useGameStore.getState().playerPosition as { x: number; z: number } | null;
    if (!p) return;
    const d = Math.hypot(p.x - HOME_RING.x, p.z - HOME_RING.z), now = d < 60 ? 2 : d < DRAWN_M ? 1 : 0;
    if (now !== near) setNear(now);
    setWhere(`${HOME_RING.x},${HOME_RING.z}`); // another world's ring may stand elsewhere, and a body keeps the place it was made at
  });
  if (!near || !here) return null;
  return (
    <group ref={all} key={where} position={[HOME_RING.x, HOME_RING.y, HOME_RING.z]} rotation={[0, HOME_RING.yaw, 0]}>
      <Steps ring={ring} close={near === 2} />
      {near === 2 && <><Moss ends={STEPS.ends} rise={STEPS.rise} /><Kerb r={8.1} /></>}
      <Ways ring={ring} />
      {PARTS.map((id) => <Piece key={id} id={id} solid={near === 2} age={() => ageOf(ring, id)} />)}
      {near === 2 && (
        <RigidBody type="fixed" colliders={false}>
          {STEPS.ends.map((r, i) => <CylinderCollider key={r} args={[(i ? STEPS.rise : 2.2) / 2, r]} position={[0, (i + 1) * STEPS.rise - (i ? STEPS.rise : 2.2) / 2, 0]} />)}
        </RigidBody>
      )}
    </group>
  );
}
