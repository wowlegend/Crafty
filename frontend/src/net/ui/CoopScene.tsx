// CoopScene.tsx — the friends' part of the world: their bodies, the places they point out, and the session's own step
// each frame. Mounted inside the canvas by GameScene with CoopLayer, its own chunk.
import React, { useEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Triple } from '../../types/place.ts';
import { currentPlay, useCoop } from '../session.ts';
import Friends from './Friends.tsx';
import { DuelRing } from './DuelRing.tsx';

/** After the world clock, before every system that moves or strikes a mob: they meet the friends' mobs where they are now. */
const PRIORITY = -9000;
const PING_MS = 10_000;
const _p = new THREE.Vector3();
const BEAM = new THREE.CylinderGeometry(0.09, 0.09, 1, 8, 1, true).translate(0, 0.5, 0);
const RING = new THREE.RingGeometry(0.75, 1, 40).rotateX(-Math.PI / 2);

interface Pointed { at: Triple; colour: string; born: number }
type Light = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;

/** A beam and a falling ring where a friend points, for as long as it takes the other to turn round and look. */
function Ping({ at, colour, born }: Pointed) {
  const root = useRef<THREE.Group>(null);
  const ring = useRef<Light>(null);
  useFrame(({ camera }) => {
    const age = Math.min(performance.now() - born, PING_MS);
    const g = root.current, falling = ring.current;
    if (!g || !falling) return;
    const far = _p.set(at[0], at[1], at[2]).distanceTo(camera.position);
    const s = Math.max(1, far * 0.05);
    const fade = Math.min(1, (PING_MS - age) / 800);
    g.scale.set(s, Math.max(6, far * 0.25), s);
    (g.children[0] as Light).material.opacity = 0.75 * fade;
    const beat = (age % 900) / 900;
    falling.scale.set(s * (1 + beat), 1, s * (1 + beat));
    falling.material.opacity = (1 - beat) * fade;
  });
  const mat = <meshBasicMaterial color={colour} transparent depthWrite={false} depthTest={false} toneMapped={false} fog={false} side={THREE.DoubleSide} />;
  return (
    <group position={at}>
      <group ref={root}><mesh geometry={BEAM} renderOrder={8}>{mat}</mesh></group>
      <mesh ref={ring} geometry={RING} position={[0, 0.15, 0]} renderOrder={8}>{mat}</mesh>
    </group>
  );
}

export function CoopScene() {
  const version = useCoop((s) => s.version);
  const news = useCoop((s) => s.news);
  const [pings, setPings] = useState<(Pointed & { id: number })[]>([]);
  useEffect(() => {
    if (news?.kind !== 'ping' || !news.at) return;
    const { id, at, colour } = news;
    setPings((up) => [...up.slice(-3), { id, at, colour, born: performance.now() }]);
    setTimeout(() => setPings((up) => up.filter((p) => p.id !== id)), PING_MS);
  }, [news]);
  useFrame(() => { currentPlay()?.tick(); }, PRIORITY);
  return (
    <>
      <Friends friends={() => (currentPlay()?.friends ?? []).filter((f) => f.seen && !useCoop.getState().hidden.has(f.id))} version={version} />
      <DuelRing />
      {pings.map((p) => <Ping key={p.id} at={p.at} colour={p.colour} born={p.born} />)}
    </>
  );
}
