// props.tsx — what more than one mission stands in its rooms.
import React, { useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { worldNow } from '../game/worldClock.js';
import { PooledLight } from '../render/lightPool.jsx';
import { BRONZE, Block, GILT, Glow, Lid, OAK, Post, Rock, type Look } from './pieces.tsx';
import type { Local } from './types.ts';

export const SEA_GLOW = '#6FF2DC';
const STALK: Look = { kind: 'bark', color: '#3F8C78', tile: 0.6 };
const BULBS = [[0, 0.62, 0, 0.34], [0.22, 0.42, 0.1, 0.2], [-0.19, 0.36, -0.13, 0.17], [0.02, 0.3, 0.22, 0.13]] as const;

/** A light that grew in the old halls: a knot of glowing bulbs on stalks. Only some carry a lamp of the pool. */
export function GlowLamp({ at, lamp = 0, color = SEA_GLOW }: { at: [number, number, number]; lamp?: number; color?: string }) {
  return (
    <group position={at}>
      <Rock seed={2} look={STALK} scale={[0.26, 0.12, 0.26]} castShadow={false} />
      {BULBS.map(([x, y, z, s], i) => (
        <React.Fragment key={i}>
          <Post r={0.035} r1={0.06} h={y} look={STALK} position={[x * 0.6, y / 2, z * 0.6]} rotation={[z * 0.9, 0, -x * 0.9]} sides={8} castShadow={false} />
          <Glow position={[x, y, z]} size={s} color={color} intensity={1.8} />
        </React.Fragment>
      ))}
      {lamp > 0 && <PooledLight position={[0, 1, 0]} intensity={lamp} distance={18} color={color} />}
    </group>
  );
}

// A blade of light, bright at the prize and gone at its end, seen from both sides.
const GOLDEN: Look = { ...GILT, glow: '#FFC24A', glowing: 1.1 };
const SHAFT = new THREE.BufferGeometry();
SHAFT.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, -0.17, 1.5, 0, 0.17, 1.5, 0], 3));
SHAFT.setAttribute('color', new THREE.Float32BufferAttribute([1, 1, 1, 0, 0, 0, 0, 0, 0], 3));
const shafts = new Map<string, THREE.Material>();
const shaft = (color: string) => {
  let m = shafts.get(color);
  if (!m) shafts.set(color, m = new THREE.MeshBasicMaterial({ color, vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false, fog: false }));
  return m;
};
const PRIZE_MS = 5200;
const RAYS = [0, 1, 2, 3, 4, 5, 6];
/** What was in the chest, held up in its own light for everyone to see: it climbs out turning, hangs, and is taken. */
function Prize({ glow, children }: { glow: string; children: ReactNode }) {
  const all = useRef<THREE.Group>(null), item = useRef<THREE.Group>(null), rays = useRef<THREE.Group>(null), light = useRef<{ intensity: number }>(null), from = useRef(worldNow());
  useFrame(() => {
    const k = (worldNow() - from.current) / PRIZE_MS;
    if (!all.current || !item.current || !rays.current || !light.current) return;
    all.current.visible = k < 1;
    const up = 1 - (1 - Math.min(1, k / 0.3)) ** 3, out = Math.min(1, Math.max(0, (k - 0.86) / 0.14));
    light.current.intensity = 9 * (1 - out); // a lamp of the pool is lent by its brightness, hidden or not
    if (k >= 1) return;
    item.current.position.y = 0.5 + 1.5 * up + 0.05 * Math.sin(k * 20);
    item.current.rotation.y = k * 9;
    item.current.scale.setScalar(Math.max(0.001, up * (1 - out)));
    rays.current.rotation.z = k * 2.4;
    rays.current.position.y = item.current.position.y;
    rays.current.scale.setScalar(Math.max(0.001, up * (1 - out)));
  });
  return (
    <group ref={all}>
      <group ref={item}>{children}</group>
      <group ref={rays}>
        {RAYS.map((i) => <mesh key={i} rotation={[0, 0, (i / RAYS.length) * Math.PI * 2]} material={shaft(glow)} geometry={SHAFT} />)}
      </group>
      <PooledLight ref={light} position={[0, 2, 0]} intensity={9} distance={12} color={glow} />
    </group>
  );
}

/** A mission's chest: oak in bronze straps, shut and glowing until it is opened. `prize` is what stands up out of it then. */
export function Chest({ at, yaw = 0, open, glow, prize = null }: { at: Readonly<Local>; yaw?: number; open: boolean; glow: string; prize?: ReactNode }) {
  const was = useRef(open); // one found open already has nothing left to show
  return (
    <group position={[at.x, at.h + 0.4, at.z]} rotation={[0, yaw, 0]}>
      <Block size={[1.3, 0.8, 0.95]} look={OAK} />
      <Block position={[0, -0.34, 0]} size={[1.38, 0.14, 1.03]} look={BRONZE} />
      <Block position={[0, 0.35, 0]} size={[1.36, 0.1, 1.01]} look={BRONZE} />
      {[-0.5, 0.5].map((x) => <Block key={x} position={[x, 0, 0]} size={[0.13, 0.78, 1.01]} look={BRONZE} />)}
      <group position={[0, 0.4, -0.47]} rotation={[open ? -1.9 : 0, 0, 0]}>
        <Lid position={[0, 0.02, 0.47]} length={1.28} r={0.46} look={OAK} />
        {[-0.5, 0, 0.5].map((x) => <Lid key={x} position={[x, 0.02, 0.47]} length={0.13} r={0.49} look={BRONZE} />)}
        <Block position={[0, 0.02, 0.98]} size={[0.3, 0.34, 0.09]} look={GILT} />
        {/* the lid's own underside: open, it is what faces the player */}
        <Block position={[0, 0.04, 0.47]} size={[1.24, 0.05, 0.88]} look={OAK} />
      </group>
      {open && <Block position={[0, 0.4, 0]} size={[1.08, 0.03, 0.74]} look={GOLDEN} />}
      {open && !was.current && prize && <Prize glow={glow}>{prize}</Prize>}
      {!open && <Glow position={[0, 1.15, 0]} size={0.2} color={glow} intensity={2.4} />}
      {!open && <PooledLight position={[0, 1.3, 0]} intensity={2.2} distance={9} color={glow} />}
    </group>
  );
}
