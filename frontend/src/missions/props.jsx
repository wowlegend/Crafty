// props.jsx — what more than one mission stands in its rooms.
import React from 'react';
import { Cube, Emissive } from '../render/mascots/voxelKit.jsx';
import { PooledLight } from '../render/lightPool.jsx';

export const SEA_GLOW = '#6FF2DC';
const BRONZE = '#B9823C';

/** A light that grew in the old halls: a knot of glowing bulbs on a stalk. Only some carry a lamp of the pool. */
export function GlowLamp({ at, lamp = 0, color = SEA_GLOW }) {
  return (
    <group position={at}>
      <Cube position={[0, 0.22, 0]} size={[0.14, 0.44, 0.14]} color="#2E6E62" outline={0} castShadow={false} />
      <Emissive position={[0, 0.55, 0]} size={0.32} color={color} intensity={1.9} />
      <Emissive position={[0.2, 0.36, 0.08]} size={0.17} color={color} intensity={1.6} />
      <Emissive position={[-0.16, 0.3, -0.12]} size={0.14} color={color} intensity={1.6} />
      {lamp > 0 && <PooledLight position={[0, 1, 0]} intensity={lamp} distance={18} color={color} />}
    </group>
  );
}

/** A mission's chest: shut and glowing until it is opened. */
export function Chest({ at, yaw = 0, open, glow }) {
  return (
    <group position={[at.x, at.h + 0.4, at.z]} rotation={[0, yaw, 0]}>
      <Cube size={[1.3, 0.8, 0.95]} color="#7A5230" />
      <Cube position={[0, 0.02, 0.48]} size={[1.36, 0.14, 0.06]} color={BRONZE} outline={0} castShadow={false} />
      <group position={[0, 0.4, -0.47]} rotation={[open ? -1.9 : 0, 0, 0]}>
        <Cube position={[0, 0.17, 0.47]} size={[1.36, 0.34, 1.0]} color="#8E6238" />
        <Cube position={[0, 0.12, 0.99]} size={[0.26, 0.3, 0.08]} color={BRONZE} outline={0} castShadow={false} />
      </group>
      {!open && <Emissive position={[0, 1.15, 0]} size={0.2} color={glow} intensity={2.4} />}
      {!open && <PooledLight position={[0, 1.3, 0]} intensity={2.2} distance={9} color={glow} />}
    </group>
  );
}
