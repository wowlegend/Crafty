// CavesView.tsx: what stands in a cave beside its rock and its ore: the timbers somebody propped its way with long ago, the lantern they left
// at its mouth, and the light its veins throw on whoever is by them.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { useRapier } from '@react-three/rapier';
import { PooledLight } from '../../render/lightPool.tsx';
import { ORE_GLOW, ORE_ID, SPOT, type Vein } from '../../world/caves/ore.ts';
import { floorAt, outOf } from '../../world/caves/shape.ts';
import { loadedOre } from '../../world/caves/loadedOre.ts';
import { CHUNK_SIZE, chunkOf } from '../../world/chunkLayout.ts';
import type { Cave } from '../../world/caves/where.ts';
import { Glow, IRON, Post, Ring, Worn, type Look } from '../pieces.tsx';
import type { Caves } from './caves.ts';
import { ASIDE, solidPosts, timbersOf, UP } from './timbers.ts';
import { MouthRock } from '../MouthRock.tsx';
import { wayInto } from '../wayIn.ts';
import { surfaceBlockUnderfoot } from '../../world/climate.ts';

/** It opens before the lens behind the hero, which goes through its posts (world/structureColliders.ts opensForLens). */
const TIMBER: Look = { kind: 'wood', color: '#7d5a3c', opens: true }, FLAME = '#FF9A3C';
/** How far off the timbers are drawn; and the lamps, which only light what is by them. */
const LAMPS_M = 46;

/** The frames of timber down a cave's way, in its mouth's own frame, as one mesh. */
function timbers(cave: Cave): THREE.BufferGeometry {
  const { posts, beams } = timbersOf(cave), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1);
  const parts = [...posts, ...beams].map(({ size, at, turn, lean }) => new RoundedBoxGeometry(...size, 1, 0.05).applyMatrix4(m.compose(at.sub(cave.mouth as THREE.Vector3), q.setFromEuler(e.set(0, turn, lean, 'YXZ')), one)));
  const all = mergeGeometries(parts)!;
  for (const p of parts) p.dispose();
  return all;
}

/** The lantern somebody hung at the mouth. */
function Lantern({ cave }: { cave: Cave }) {
  const n = cave.nodes[cave.roof], sx = -cave.into.z, sz = cave.into.x, off = n.w * ASIDE - 0.42;
  const at: [number, number, number] = [n.x + sx * off - cave.into.x * 0.3, floorAt(cave, n.x, n.y + 1.6, n.z) + n.h * UP - 0.75, n.z + sz * off - cave.into.z * 0.3];
  return (
    <group position={at}>
      <Post r={0.02} h={0.62} sides={6} look={IRON} position={[0, 0.5, 0]} />
      <Post r={0.17} r1={0.12} h={0.07} sides={8} look={IRON} position={[0, 0.22, 0]} />
      <Post r={0.15} h={0.05} sides={8} look={IRON} position={[0, -0.2, 0]} />
      <Ring r={0.15} thick={0.016} look={IRON} rotation={[Math.PI / 2, 0, 0]} />
      <Glow size={0.2} color={FLAME} intensity={5} />
      <PooledLight intensity={9} distance={13} decay={1.7} color={FLAME} />
    </group>
  );
}

/** Whether any of a vein is left in its wall. */
function stands(v: Vein): boolean {
  for (let cz = chunkOf(v.z - v.r); cz <= chunkOf(v.z + v.r); cz++) for (let cx = chunkOf(v.x - v.r); cx <= chunkOf(v.x + v.r); cx++) {
    const spots = loadedOre.chunks.get(`${cx}_${cz}`);
    if (spots) for (let o = 0; o < spots.length; o += SPOT) if (Math.hypot(cx * CHUNK_SIZE + spots[o] - v.x, spots[o + 1] - v.y, cz * CHUNK_SIZE + spots[o + 2] - v.z) < v.r + 1.5) return true;
  }
  return false;
}

/** The light a vein throws out into the room: the rock has its own of it already (world/caves/light.ts), a body needs a lamp. */
function VeinLight({ cave, vein }: { cave: Cave; vein: Vein }) {
  const [left, setLeft] = useState(() => stands(vein)), at = useMemo(() => {
    // The heart's hangs out over whoever sleeps before it, or they would stand against it black.
    const n = outOf(cave, vein.x, vein.y, vein.z), out = vein.heart ? 6.4 : 2.4;
    return [vein.x + n.x * out, vein.y + (vein.heart ? 1.4 : 0.5) + Math.max(0, n.y), vein.z + n.z * out] as const;
  }, [cave, vein]);
  useEffect(() => { const id = setInterval(() => setLeft(stands(vein)), 1500); return () => clearInterval(id); }, [vein]);
  const [r, g, b] = ORE_GLOW[ORE_ID[vein.ore]], most = Math.max(r, g, b);
  const colour = useMemo(() => new THREE.Color(r / most, g / most, b / most), [r, g, b, most]);
  return left ? <PooledLight position={[...at]} intensity={vein.heart ? 8.5 : 4} distance={vein.heart ? 13 : 9} decay={1.6} color={colour} /> : null;
}

function CaveView({ cave }: { cave: Cave }) {
  const wood = useMemo(() => timbers(cave), [cave]), [by, setBy] = useState(false), { x, y, z } = cave.mouth;
  const way = useMemo(() => wayInto(cave, (wx, wz) => surfaceBlockUnderfoot(wx, wz).groundY), [cave]);
  useEffect(() => () => wood.dispose(), [wood]);
  const middle = cave.nodes[cave.gallery];
  useFrame(({ camera }) => {
    const near = Math.hypot(camera.position.x - middle.x, camera.position.z - middle.z) < LAMPS_M;
    if (near !== by) setBy(near);
  });
  return (
    <group name={`cave-${cave.id}`}>
      <Worn geometry={wood} look={TIMBER} position={[x, y, z]} />
      <MouthRock way={way} position={[x, y, z]} />
      <Lantern cave={cave} />
      {by && cave.veins.map((v, i) => <VeinLight key={i} cave={cave} vein={v} />)}
    </group>
  );
}

export function CavesScene({ caves }: { caves: Caves }) {
  const [near, setNear] = useState(caves.near), seen = useRef(near);
  useFrame(() => { if (caves.near() !== seen.current) { seen.current = caves.near(); setNear(seen.current); } });
  return <>{near.map((c) => <CaveView key={`${c.id} ${c.mouth.x} ${c.mouth.z}`} cave={c} />)}</>;
}

/** What of the timbers a body meets. Apart from the picture, which is drawn where nothing is solid too (tests/pictures). */
export function CavePosts({ caves }: { caves: Caves }) {
  const { world, rapier } = useRapier();
  useEffect(() => {
    const posts = solidPosts(world, rapier, caves.near), id = setInterval(posts.step, 250);
    return () => { clearInterval(id); posts.end(); };
  }, [world, rapier, caves]);
  return null;
}
