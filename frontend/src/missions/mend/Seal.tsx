// Seal.tsx: the great stone by each mission's place, drawn broken, in its mending, and mended (mend.ts says which): three
// round steps, the pieces, the gold in the cracks, its light, and coral leaves and motes adrift round it.
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { CuboidCollider, CylinderCollider, RigidBody } from '@react-three/rapier';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { worldNow } from '../../game/worldClock.ts';
import { useGameStore } from '../../store/useGameStore';
import { PooledLight } from '../../render/lightPool.jsx';
import { surface } from '../../render/surface.ts';
import { rockShape } from '../pieces.tsx';
import { breakDisc, fallen, roll, stepHeight, type Broken, type Pose } from './shards.ts';
import { MEND, STONE, TREE, type Mend, type Place } from './mend.ts';

const TOP = STONE.ends.length * STONE.rise, SUNK = 0.14, MID = TOP + STONE.r - SUNK;
const DRAWN_M = 240, SOLID_M = 60;
const COLOURS = { stone: '#A99B84', step: '#A3967F', moss: '#66882A', gold: '#FFC46A', glow: '#FFC27A', glowNew: '#FFBE30', coral: '#F27A64' };

const ease = (k: number) => { const t = Math.min(1, Math.max(0, k)); return t * t * (3 - 2 * t); };

let made: { stone: Broken; broken: Pose[]; steps: THREE.BufferGeometry } | null = null;
/** Built once, the first time one comes in sight: every place has the same stone, turned its own way. */
export function shapes() {
  if (made) return made;
  const stone = breakDisc(STONE.r, STONE.deep, 14, 4);
  const floor = (r: number) => stepHeight(r, STONE.ends, STONE.rise) - MID;
  const broken = fallen(stone.shards, STONE.r, STONE.deep / 2, 4, floor);
  // Each step is a ring of worn slabs, deep enough to stand on a slope.
  const slabs = STONE.ends.flatMap((out, ring) => {
    const inner = Math.max(0, (STONE.ends[ring + 1] ?? 0) - 0.12), n = [11, 9, 7][ring], top = (ring + 1) * STONE.rise;
    return Array.from({ length: n }, (_, i) => {
      const gap = 0.022 / out, a = ((i + 0.3 * roll(ring, i)) / n) * Math.PI * 2 + gap, b = ((i + 1 + 0.3 * roll(ring, (i + 1) % n)) / n) * Math.PI * 2 - gap;
      const edge = out - 0.07 * roll(ring + 3, i), shape = new THREE.Shape();
      shape.absarc(0, 0, edge, a, b, false);
      if (inner > 0) shape.absarc(0, 0, inner, b, a, true); else shape.lineTo(0, 0);
      const deep = ring === 0 ? 2.2 : STONE.rise + 0.05;
      const g = new THREE.ExtrudeGeometry(shape, { depth: deep, bevelEnabled: true, bevelThickness: 0.045, bevelSize: 0.045, bevelOffset: -0.045, bevelSegments: 2, curveSegments: 5 });
      return g.rotateX(-Math.PI / 2).translate(0, top - deep - 0.045 + 0.02 * (roll(ring + 9, i) - 0.5), 0);
    });
  });
  const steps = mergeGeometries(slabs);
  slabs.forEach((g) => g.dispose());
  return made = { stone, broken, steps };
}

const v = new THREE.Vector3(), q = new THREE.Quaternion(), m = new THREE.Matrix4(), size = new THREE.Vector3(), turn = new THREE.Euler();
const ONE = new THREE.Quaternion();

export function Seal({ place, age, solid }: { place: Place; age: () => number; solid: boolean }) {
  const { stone, broken, steps } = useMemo(shapes, []);
  const looks = useMemo(() => ({
    stone: surface('worn', { color: COLOURS.stone, shaded: true }), step: surface('worn', { color: COLOURS.step }), moss: surface('rock', { color: COLOURS.moss, tile: 0.7, rough: 0.95 }),
    gold: surface('metal', { color: COLOURS.gold, glow: COLOURS.glow, glowing: 1, rough: 0.28, metal: 0.85 }).clone() as THREE.MeshStandardMaterial,
    leaf: new THREE.MeshStandardMaterial({ color: COLOURS.coral, emissive: COLOURS.coral, emissiveIntensity: 0.25, side: THREE.DoubleSide, roughness: 0.6 }),
    mote: new THREE.MeshBasicMaterial({ color: '#FFD890', transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }),
  }), []);
  // Its own index over the shared gold, so each stone is as far through its mending as it is.
  const seams = useMemo(() => { const g = new THREE.BufferGeometry(); g.setAttribute('position', stone.seams.getAttribute('position')); g.setAttribute('normal', stone.seams.getAttribute('normal')); g.setIndex(stone.seams.getIndex()); return g; }, [stone]);
  const leafShape = useMemo(() => new THREE.CircleGeometry(0.07, 5).scale(1, 0.6, 1), []), moteShape = useMemo(() => new THREE.IcosahedronGeometry(0.022, 1), []);
  useEffect(() => () => { looks.gold.dispose(); looks.leaf.dispose(); looks.mote.dispose(); seams.dispose(); leafShape.dispose(); moteShape.dispose(); }, [looks, seams, leafShape, moteShape]);
  const parts = useRef<(THREE.Mesh | null)[]>([]), gold = useRef<THREE.Mesh>(null), leaves = useRef<THREE.InstancedMesh>(null), motes = useRef<THREE.InstancedMesh>(null);
  const lights = useRef<({ intensity: number } | null)[]>([]), stood = useRef(''), clinked = useRef(0);
  const LEAVES = 22, MOTES = 18;

  const newer = useThree((s) => (s.gl as { isWebGPURenderer?: boolean }).isWebGPURenderer === true);
  // The two renderers' tone curves part on a bright yellow: each has the colour that comes out as the same gold.
  useMemo(() => { if (newer) looks.gold.emissive.set(COLOURS.glowNew); }, [newer, looks]);
  useFrame(() => {
    const t = age(), now = worldNow() / 1000, phase = t < 0 ? 'broken' : t > MEND.over ? 'whole' : '';
    // The pieces only move while they are being put together.
    if (phase === '' || phase !== stood.current) {
      stood.current = phase;
      stone.shards.forEach((s, i) => {
        const part = parts.current[i], from = broken[i];
        if (!part) return;
        const k = t < 0 ? 0 : ease((t - s.order * (MEND.lift - 500)) / MEND.join);
        part.position.lerpVectors(from.at, s.at, k);
        // Up first and over, so none is dragged through another.
        part.position.y += Math.sin(k * Math.PI) * 0.7;
        part.position.z += Math.sin(k * Math.PI) * Math.sign(from.at.z || 1) * 0.35;
        part.quaternion.slerpQuaternions(from.turn, ONE, ease(k * 1.15));
      });
      if (phase !== '') clinked.current = 0;
      else {
        const home = stone.shards.filter((s) => t - s.order * (MEND.lift - 500) > MEND.join * 0.92).length;
        if (home > clinked.current) { clinked.current = home; useGameStore.getState().playSpatialSound?.('clang', [place.x, place.y + 2, place.z], 0.55 + home * 0.02, 60); }
      }
    }
    const run = t < 0 ? 0 : ease((t - MEND.gold) / (MEND.full - MEND.gold)), flash = t > MEND.full && t < MEND.over ? 1 - (t - MEND.full) / (MEND.over - MEND.full) : 0;
    const night = useGameStore.getState().isDay === false;
    if (gold.current) {
      gold.current.visible = run > 0;
      seams.setDrawRange(0, Math.floor(((seams.getIndex()?.count ?? 0) / 3) * run) * 3);
      looks.gold.emissiveIntensity = (night ? 1.7 : 1) * (newer ? 1.5 : 1) * (0.8 + 0.1 * Math.sin(now * 1.25)) * (1 + 1.6 * flash + (run > 0 && run < 1 ? 0.8 : 0));
    }
    lights.current.forEach((l, i) => { if (l) l.intensity = run * (night ? 1 : 0.35) * (i ? 2.2 : 3.4) * (1 + flash) * (1 + 0.12 * Math.sin(now * 1.25)); });
    const alive = t < 0 ? 0 : Math.min(1, Math.max(0, (t - MEND.leaf) / 900)), burst = t >= MEND.leaf && t < MEND.over ? (t - MEND.leaf) / 1000 : Infinity;
    const fall = leaves.current, air = motes.current;
    if (fall) {
      fall.visible = alive > 0;
      if (fall.visible) for (let i = 0; i < LEAVES; i++) {
        const long = 7 + 5 * roll(i, 1), k = ((now + roll(i, 2) * long) % long) / long, a = roll(i, 3) * Math.PI * 2, r = 1 + 3.6 * roll(i, 4);
        v.set(TREE.x + Math.cos(a) * r - k * 1.8, 5.8 * (1 - k) + 0.05, TREE.z + Math.sin(a) * r + Math.sin(k * 9 + i) * 0.4 + k * 1.2);
        // Thrown wide as the tree comes into leaf.
        if (burst < 2.2) { v.x += Math.cos(a) * burst * 1.6; v.z += Math.sin(a) * burst * 1.6; v.y = Math.max(0.1, v.y + burst * 1.5 - burst * burst); }
        q.setFromEuler(turn.set(now * (1 + roll(i, 5)), i, now * 0.7 + i));
        fall.setMatrixAt(i, m.compose(v, q, size.setScalar(alive * Math.min(1, (1 - k) * 8, k * 8) * (burst < 2.2 ? 1.6 : 1))));
      }
      fall.instanceMatrix.needsUpdate = true;
    }
    if (air) {
      air.visible = run > 0.05;
      if (air.visible) for (let i = 0; i < MOTES; i++) {
        const long = 6 + 4 * roll(i, 11), k = ((now + roll(i, 12) * long) % long) / long, a = roll(i, 13) * Math.PI * 2 + now * 0.05, r = 0.8 + 3 * roll(i, 14);
        v.set(Math.cos(a) * r, 0.4 + k * 4.6, Math.sin(a) * r * 0.7);
        air.setMatrixAt(i, m.compose(v, ONE, size.setScalar(run * Math.sin(k * Math.PI) * (0.7 + 0.8 * roll(i, 15)))));
      }
      air.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group position={[place.x, place.y, place.z]} rotation={[0, place.yaw, 0]}>
      <mesh geometry={steps} material={looks.step} castShadow receiveShadow dispose={null} />
      {[[2.95, 0.4], [3.6, 1.9], [3.1, 2.9], [3.75, 3.6], [2.2, 5.1], [3.65, 5.4]].map(([r, a], i) => (
        <mesh key={i} geometry={rockShape(i % 4)} material={looks.moss} position={[Math.cos(a) * r, stepHeight(r, STONE.ends, STONE.rise) + 0.015, Math.sin(a) * r]} rotation={[0, i * 1.3, 0]} scale={[0.5, 0.06, 0.26]} receiveShadow dispose={null} />
      ))}
      <group position={[0, MID, 0]}>
        {stone.shards.map((s, i) => <mesh key={i} ref={(e) => { parts.current[i] = e; }} geometry={s.geometry} material={looks.stone} castShadow receiveShadow dispose={null} />)}
        <mesh ref={gold} geometry={seams} material={looks.gold} visible={false} dispose={null} />
      </group>
      <PooledLight ref={(l: { intensity: number } | null) => { lights.current[0] = l; }} position={[0, MID, 1.6]} color="#FFA040" intensity={0} distance={8} />
      <PooledLight ref={(l: { intensity: number } | null) => { lights.current[1] = l; }} position={[0, TOP + 0.4, 1.3]} color="#FFA040" intensity={0} distance={6} />
      <instancedMesh ref={leaves} args={[leafShape, looks.leaf, LEAVES]} visible={false} frustumCulled={false} dispose={null} />
      <instancedMesh ref={motes} args={[moteShape, looks.mote, MOTES]} visible={false} frustumCulled={false} dispose={null} />
      {solid && (
        <RigidBody type="fixed" colliders={false}>
          {STONE.ends.map((r, i) => <CylinderCollider key={r} args={[(i ? STONE.rise : 2.2) / 2, r]} position={[0, (i + 1) * STONE.rise - (i ? STONE.rise : 2.2) / 2, 0]} />)}
          <Standing age={age} />
          <CylinderCollider args={[1.6, 0.34]} position={[TREE.x, 1.4, TREE.z]} />
        </RigidBody>
      )}
    </group>
  );
}

/** What of the stone stops a body: its lowest pieces while it is broken, all of it once it is whole. */
function Standing({ age }: { age: () => number }) {
  const [whole, setWhole] = useState(() => age() > MEND.lift);
  useFrame(() => { const now = age() > MEND.lift; if (now !== whole) setWhole(now); });
  const w = STONE.r * (whole ? 0.72 : 0.6), h = whole ? STONE.r * 0.95 : STONE.r * 0.3;
  return <CuboidCollider key={String(whole)} args={[w, h, STONE.deep / 2]} position={[0, TOP + h - 0.05, 0]} />;
}

/** The stones near enough to be seen. */
export function Seals({ mend }: { mend: Mend }) {
  const [near, setNear] = useState<{ place: Place; solid: boolean }[]>([]);
  const asked = useRef(0);
  useFrame(() => {
    if (asked.current++ % 15) return;
    const p = useGameStore.getState().playerPosition as { x: number; z: number } | null;
    if (!p) return;
    const now = mend.places().map((place) => ({ place, d: Math.hypot(p.x - place.x, p.z - place.z) })).filter((e) => e.d < DRAWN_M).map(({ place, d }) => ({ place, solid: d < SOLID_M }));
    if (now.length !== near.length || now.some((e, i) => e.place !== near[i].place || e.solid !== near[i].solid)) setNear(now);
  });
  return <>{near.map(({ place, solid }) => <Seal key={place.id} place={place} solid={solid} age={() => mend.age(place.id)} />)}</>;
}
