// props.tsx — what more than one mission stands in its rooms.
import React from 'react';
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

/** A mission's chest: oak in bronze straps, shut and glowing until it is opened. */
export function Chest({ at, yaw = 0, open, glow }: { at: Readonly<Local>; yaw?: number; open: boolean; glow: string }) {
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
      </group>
      {!open && <Glow position={[0, 1.15, 0]} size={0.2} color={glow} intensity={2.4} />}
      {!open && <PooledLight position={[0, 1.3, 0]} intensity={2.2} distance={9} color={glow} />}
    </group>
  );
}
