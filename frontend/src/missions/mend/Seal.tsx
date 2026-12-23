// Seal.tsx: the great stone by each mission's place, drawn broken, in its mending, and mended (mend.ts says which): three
// round steps, the pieces, the gold in the cracks, its light, and coral leaves and motes adrift round it.
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { CuboidCollider, CylinderCollider, RigidBody } from '@react-three/rapier';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { realDelta, worldNow } from '../../game/worldClock.ts';
import { useGameStore } from '../../store/useGameStore';
import { PooledLight } from '../../render/lightPool.jsx';
import { surface } from '../../render/surface.ts';
import { colourLossRef } from '../../render/mood.js';
import { rockShape } from '../pieces.tsx';
import { breakDisc, fallen, roll, stepHeight, type Broken, type Pose } from './shards.ts';
import { MEND, STONE, TREE, type Mend, type Place } from './mend.ts';

const TOP = STONE.ends.length * STONE.rise, SUNK = 0.14, MID = TOP + STONE.r - SUNK;
const DRAWN_M = 240, CLOSE_M = 60;
export const COLOURS = { stone: '#C2B49D', step: '#AFA28C', moss: '#5F7A2C', gold: '#FFC46A', glow: '#FFC27A', glowNew: '#FFBE30', coral: '#FF7E6E', sign: '#6E6456' };

export const ease = (k: number) => { const t = Math.min(1, Math.max(0, k)); return t * t * (3 - 2 * t); };

export const once = <T,>(make: () => T) => { let made: T | undefined; return () => made ??= make(); };
// Each built once: every place has the same stone, turned its own way.
const broke = (rings: number): { stone: Broken; broken: Pose[] } => {
  const stone = breakDisc(STONE.r, STONE.deep, 14, 4, rings);
  return { stone, broken: fallen(stone.shards, STONE.r, STONE.deep / 2, 4, (r) => stepHeight(r, STONE.ends, STONE.rise) - MID) };
};
const close = once(() => broke(19));
/** From far off: the pieces as they lie, and as they stand, a mesh each. */
const far = once(() => {
  const { stone, broken } = broke(6);
  const of = (pose: (i: number) => THREE.Matrix4) => mergeGeometries(stone.shards.map((s, i) => s.geometry.clone().applyMatrix4(pose(i))));
  const lying = of((i) => new THREE.Matrix4().compose(broken[i].at, broken[i].turn, new THREE.Vector3(1, 1, 1))), standing = of((i) => new THREE.Matrix4().setPosition(stone.shards[i].at));
  stone.shards.forEach((s) => s.geometry.dispose());
  return { lying, standing, seams: stone.seams };
});
/** Round steps, each a ring of worn slabs, deep enough to stand on a slope. */
export function stepsOf(ends: readonly number[], rise: number) {
  const slabs = ends.flatMap((out, ring) => {
    const inner = Math.max(0, (ends[ring + 1] ?? 0) - 0.12), n = Math.round(out * 2.7), top = (ring + 1) * rise;
    return Array.from({ length: n }, (_, i) => {
      const gap = 0.022 / out, a = ((i + 0.3 * roll(ring, i)) / n) * Math.PI * 2 + gap, b = ((i + 1 + 0.3 * roll(ring, (i + 1) % n)) / n) * Math.PI * 2 - gap;
      const edge = out - 0.07 * roll(ring + 3, i), shape = new THREE.Shape();
      shape.absarc(0, 0, edge, a, b, false);
      if (inner > 0) shape.absarc(0, 0, inner, b, a, true); else shape.lineTo(0, 0);
      const deep = ring === 0 ? 2.2 : rise + 0.05;
      const g = new THREE.ExtrudeGeometry(shape, { depth: deep, bevelEnabled: true, bevelThickness: 0.045, bevelSize: 0.045, bevelOffset: -0.045, bevelSegments: 2, curveSegments: 5 });
      return g.rotateX(-Math.PI / 2).translate(0, top - deep - 0.045 + 0.02 * (roll(ring + 9, i) - 0.5), 0);
    });
  });
  const steps = mergeGeometries(slabs);
  slabs.forEach((g) => g.dispose());
  return steps;
}
const slabbed = once(() => stepsOf(STONE.ends, STONE.rise));
/** What takes milliseconds to build, for the idle moments before a stone is in sight (missions/pieces.tsx). */
export const sealShapes = [far, slabbed, close];

const v = new THREE.Vector3(), q = new THREE.Quaternion(), m = new THREE.Matrix4(), size = new THREE.Vector3(), turn = new THREE.Euler();
const ONE = new THREE.Quaternion();

export const stoneLook = () => surface('worn', { color: COLOURS.stone, shaded: true }), stepLook = () => surface('worn', { color: COLOURS.step });
/** The steps close by: the gold runs down into their cracks as the stone over them mends (render/mendedGold.ts). */
export const mendedSteps = () => surface('worn', { color: COLOURS.step, gold: true });
export const goldLook = () => surface('metal', { color: COLOURS.gold, glow: COLOURS.glow, glowing: 1, rough: 0.28, metal: 0.85 });

/** Low moss in the corners of the steps, in small patches. */
export function Moss({ ends, rise }: { ends: readonly number[]; rise: number }) {
  const patches = useRef<THREE.InstancedMesh>(null), N = 34;
  useEffect(() => {
    const at = new THREE.Matrix4(), where = new THREE.Vector3(), big = new THREE.Vector3(), spin = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < N; i++) {
      // Against the riser of the step above, where the damp stays.
      const ring = i % ends.length, foot = ends[ring + 1] ?? 0.9, a = roll(i, 21) * Math.PI * 2, r = foot + 0.05 + 0.22 * roll(i, 22) ** 2, w = 0.1 + 0.17 * roll(i, 23);
      patches.current?.setMatrixAt(i, at.compose(where.set(Math.cos(a) * r, (ring + 1) * rise + 0.004, Math.sin(a) * r), spin.setFromAxisAngle(up, -a + Math.PI / 2), big.set(w * 1.7, 0.035 + 0.03 * roll(i, 24), w * 0.7)));
    }
    if (patches.current) { patches.current.instanceMatrix.needsUpdate = true; patches.current.computeBoundingSphere(); }
  }, [ends, rise]);
  return <instancedMesh ref={patches} args={[rockShape(1), surface('rock', { color: COLOURS.moss, tile: 0.5, rough: 0.95 }), N]} receiveShadow dispose={null} />;
}

/** Half-sunk stones round the edge of the bare earth, `r` metres out: every other gap is a way in. */
export function Kerb({ r }: { r: number }) {
  const stones = useRef<THREE.InstancedMesh>(null), N = Math.round(r * 5.2);
  useEffect(() => {
    const at = new THREE.Matrix4(), where = new THREE.Vector3(), big = new THREE.Vector3(), spin = new THREE.Quaternion(), turned = new THREE.Euler();
    for (let i = 0; i < N; i++) {
      const a = ((i + 0.7 * roll(i, 31)) / N) * Math.PI * 2, out = r + 0.75 * (roll(i, 32) - 0.5), w = 0.2 + 0.34 * roll(i, 33) ** 1.5;
      stones.current?.setMatrixAt(i, at.compose(where.set(Math.cos(a) * out, -0.22 + 0.06 * roll(i, 34), Math.sin(a) * out), spin.setFromEuler(turned.set(roll(i, 35) - 0.5, i * 2.1, roll(i, 36) - 0.5)), big.set(w * 1.35, w * 0.8, w)));
    }
    if (stones.current) { stones.current.instanceMatrix.needsUpdate = true; stones.current.computeBoundingSphere(); }
  }, [r, N]);
  return <instancedMesh ref={stones} args={[rockShape(2), stepLook(), N]} castShadow receiveShadow dispose={null} />;
}

/** One nobody stands by: three meshes, no shadow, no light of its own. */
function FarSeal({ place, age }: { place: Place; age: () => number }) {
  const [whole, setWhole] = useState(() => age() > 0), { lying, standing, seams } = far();
  useFrame(() => { const now = age() > 0; if (now !== whole) setWhole(now); });
  return (
    <group position={[place.x, place.y, place.z]} rotation={[0, place.yaw, 0]}>
      <mesh geometry={slabbed()} material={stepLook()} receiveShadow dispose={null} />
      <mesh geometry={whole ? standing : lying} material={stoneLook()} position={[0, MID, 0]} receiveShadow dispose={null} />
      {whole && <mesh geometry={seams} material={goldLook()} position={[0, MID, 0]} dispose={null} />}
    </group>
  );
}

export function Seal({ place, age }: { place: Place; age: () => number }) {
  const { stone, broken } = close(), steps = slabbed();
  const looks = useMemo(() => ({
    stone: stoneLook(), step: mendedSteps(),
    gold: goldLook().clone() as THREE.MeshStandardMaterial,
    leaf: new THREE.MeshStandardMaterial({ color: COLOURS.coral, emissive: COLOURS.coral, emissiveIntensity: 0.25, side: THREE.DoubleSide, roughness: 0.6 }),
    mote: new THREE.MeshBasicMaterial({ color: '#FFD890', transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }),
  }), []);
  // Its own index over the shared gold, so each stone is as far through its mending as it is.
  const seams = useMemo(() => { const g = new THREE.BufferGeometry(); g.setAttribute('position', stone.seams.getAttribute('position')); g.setAttribute('normal', stone.seams.getAttribute('normal')); g.setIndex(stone.seams.getIndex()); return g; }, [stone]);
  const leafShape = useMemo(() => new THREE.CircleGeometry(0.07, 5).scale(1, 0.6, 1), []), moteShape = useMemo(() => new THREE.IcosahedronGeometry(0.022, 1), []);
  useEffect(() => () => { looks.gold.dispose(); looks.leaf.dispose(); looks.mote.dispose(); seams.dispose(); leafShape.dispose(); moteShape.dispose(); }, [looks, seams, leafShape, moteShape]);
  const parts = useRef<(THREE.Mesh | null)[]>([]), gold = useRef<THREE.Mesh>(null), under = useRef<THREE.Mesh>(null), leaves = useRef<THREE.InstancedMesh>(null), motes = useRef<THREE.InstancedMesh>(null);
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
    // From the stone's foot, once it is whole, out and down.
    if (under.current) under.current.userData.mended = t < 0 ? 0 : ease((t - MEND.full + 300) / 1500);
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
      <mesh ref={under} geometry={steps} material={looks.step} castShadow receiveShadow dispose={null} />
      <Moss ends={STONE.ends} rise={STONE.rise} />
      <Kerb r={5.15} />
      <group position={[0, MID, 0]}>
        {stone.shards.map((s, i) => <mesh key={i} ref={(e) => { parts.current[i] = e; }} geometry={s.geometry} material={looks.stone} castShadow receiveShadow dispose={null} />)}
        <mesh ref={gold} geometry={seams} material={looks.gold} visible={false} dispose={null} />
      </group>
      <PooledLight ref={(l: { intensity: number } | null) => { lights.current[0] = l; }} position={[0, MID, 1.6]} color="#FFA040" intensity={0} distance={8} />
      <PooledLight ref={(l: { intensity: number } | null) => { lights.current[1] = l; }} position={[0, TOP + 0.4, 1.3]} color="#FFA040" intensity={0} distance={6} />
      <instancedMesh ref={leaves} args={[leafShape, looks.leaf, LEAVES]} visible={false} frustumCulled={false} dispose={null} />
      <instancedMesh ref={motes} args={[moteShape, looks.mote, MOTES]} visible={false} frustumCulled={false} dispose={null} />
      <RigidBody type="fixed" colliders={false}>
        {STONE.ends.map((r, i) => <CylinderCollider key={r} args={[(i ? STONE.rise : 2.2) / 2, r]} position={[0, (i + 1) * STONE.rise - (i ? STONE.rise : 2.2) / 2, 0]} />)}
        <Standing age={age} />
        <CylinderCollider args={[1.6, 0.34]} position={[TREE.x, 1.4, TREE.z]} />
      </RigidBody>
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

/** Where the world's colour goes round a broken stone, metres from it: all of what it loses by the first, none past the second. */
const GREY_M = 7, FULL_M = 17;
/** How much of its colour the world has lost where the player stands. A mending brings it back with the gold, richer than it was for a breath. */
function lostAt(mend: Mend, near: readonly { place: Place; by: boolean }[]) {
  const p = useGameStore.getState().playerPosition as { x: number; z: number } | null;
  let lost = 0;
  if (p) for (const { place, by } of near) {
    if (!by) continue;
    const t = mend.age(place.id);
    if (t < 0) lost = Math.max(lost, 1 - ease((Math.hypot(p.x - place.x, p.z - place.z) - GREY_M) / (FULL_M - GREY_M)));
    else if (t < MEND.over) return 1 - ease((t - MEND.gold) / (MEND.leaf + 500 - MEND.gold)) - 0.3 * Math.sin(ease((t - MEND.full) / (MEND.over - MEND.full)) * Math.PI);
  }
  return lost;
}

/** The stones near enough to be seen. */
export function Seals({ mend }: { mend: Mend }) {
  const [near, setNear] = useState<{ place: Place; by: boolean }[]>([]);
  const asked = useRef(0);
  useEffect(() => () => { colourLossRef.current = 0; }, []);
  useFrame((_, dt) => {
    colourLossRef.current += (lostAt(mend, near) - colourLossRef.current) * Math.min(1, realDelta(dt) * 3);
    if (asked.current++ % 15) return;
    const p = useGameStore.getState().playerPosition as { x: number; z: number } | null;
    if (!p) return;
    const now = mend.places().map((place) => ({ place, d: Math.hypot(p.x - place.x, p.z - place.z) })).filter((e) => e.d < DRAWN_M).map(({ place, d }) => ({ place, by: d < CLOSE_M }));
    if (now.length !== near.length || now.some((e, i) => e.place !== near[i].place || e.by !== near[i].by)) setNear(now);
  });
  return <>{near.map(({ place, by }) => { const Is = by ? Seal : FarSeal; return <Is key={`${place.id} ${place.x} ${place.z}`} place={place} age={() => mend.age(place.id)} />; })}</>;
}
