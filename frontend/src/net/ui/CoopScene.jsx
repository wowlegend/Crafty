// CoopScene.jsx — the friends' part of the world: their bodies, the places they point out, and the session's own step
// each frame. Mounted inside the canvas by GameScene with CoopLayer, its own chunk.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { currentPlay, useCoop } from '../session.js';
import Friends from './Friends.jsx';
import { DuelRing } from './DuelRing.jsx';

/** After the world clock, before every system that moves or strikes a mob: they meet the friends' mobs where they are now. */
const PRIORITY = -9000;
const PING_MS = 6000;
const _p = new THREE.Vector3();

/** A beam and a falling ring where a friend points, for six seconds. */
function Ping({ at, colour, born }) {
  const root = useRef();
  const ring = useRef();
  const geo = useMemo(() => ({ beam: new THREE.CylinderGeometry(0.09, 0.09, 1, 8, 1, true).translate(0, 0.5, 0), ring: new THREE.RingGeometry(0.75, 1, 40).rotateX(-Math.PI / 2) }), []);
  useFrame(({ camera }) => {
    const age = Math.min(performance.now() - born, PING_MS);
    const g = root.current;
    const far = _p.set(at[0], at[1], at[2]).distanceTo(camera.position);
    const s = Math.max(1, far * 0.05);
    const fade = Math.min(1, (PING_MS - age) / 800);
    g.scale.set(s, Math.max(6, far * 0.25), s);
    g.children[0].material.opacity = 0.75 * fade;
    const beat = (age % 900) / 900;
    ring.current.scale.set(s * (1 + beat), 1, s * (1 + beat));
    ring.current.material.opacity = (1 - beat) * fade;
  });
  const mat = <meshBasicMaterial color={colour} transparent depthWrite={false} depthTest={false} toneMapped={false} fog={false} side={THREE.DoubleSide} />;
  return (
    <group position={at}>
      <group ref={root}><mesh geometry={geo.beam} renderOrder={8}>{mat}</mesh></group>
      <mesh ref={ring} geometry={geo.ring} position={[0, 0.15, 0]} renderOrder={8}>{mat}</mesh>
    </group>
  );
}

export function CoopScene() {
  const version = useCoop((s) => s.version);
  const news = useCoop((s) => s.news);
  const [pings, setPings] = useState([]);
  useEffect(() => {
    if (news?.kind !== 'ping') return;
    setPings((up) => [...up.slice(-3), { ...news, born: performance.now() }]);
    setTimeout(() => setPings((up) => up.filter((p) => p.id !== news.id)), PING_MS);
  }, [news]);
  useFrame(() => { currentPlay()?.tick(); }, PRIORITY);
  return (
    <>
      <Friends friends={() => (currentPlay()?.friends ?? []).filter((f) => f.seen)} version={version} />
      <DuelRing />
      {pings.map((p) => <Ping key={p.id} at={p.at} colour={p.colour} born={p.born} />)}
    </>
  );
}
