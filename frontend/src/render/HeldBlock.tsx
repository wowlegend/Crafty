// The block in the hand, made of what it is made of: a sod with grass on it, a lump of ore with the ore in it, a
// sawn length of oak. A small thing seen from half a metre away all day long.
import { useMemo } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BLOCK_TYPES } from '../world/Blocks';
import type { Triple } from '../types/place.ts';
import { surface, type SurfaceKind, type SurfaceLook } from './surface.ts';

/** As the old hands have it, in the left one. */
const SIZE = 0.13, LEFT: Triple = [0, 0.14, -0.06];
interface Make { kind: SurfaceKind; look?: Partial<SurfaceLook>; top?: { color: string; tufts?: boolean }; ore?: Partial<SurfaceLook> }
const MADE: Record<string, Make> = {
  grass: { kind: 'rock', look: { color: '#7A5334' }, top: { color: '#5E8C2C', tufts: true } },
  dirt: { kind: 'rock', look: { color: '#80583A' } },
  stone: { kind: 'rock' }, cobblestone: { kind: 'temple' }, tidestone: { kind: 'worn' }, crackstone: { kind: 'worn' },
  sand: { kind: 'worn', look: { rough: 0.95 } },
  wood: { kind: 'wood' }, birch_wood: { kind: 'wood' }, chest: { kind: 'wood' },
  diamond: { kind: 'rock', look: { color: '#7C8088' }, ore: { color: '#7FE6F5', glow: '#39B9D6', glowing: 0.5, rough: 0.12 } },
  gold: { kind: 'rock', look: { color: '#7C7872' }, ore: { color: '#D9A93C', rough: 0.3, metal: 0.85 } },
  iron: { kind: 'rock', look: { color: '#7C7872' }, ore: { color: '#C08C68', rough: 0.45, metal: 0.6 } },
  coal: { kind: 'rock', look: { color: '#6E6E70' }, ore: { color: '#1C1C20', rough: 0.35 } },
  leaves: { kind: 'bark' },
};

const roll = (i: number) => { const s = Math.sin(i * 91.7 + 3.1) * 43758.5; return s - Math.floor(s); };
const once = <T,>(make: () => T) => { let made: T | undefined; return () => (made ??= make()); };
const cube = once(() => new RoundedBoxGeometry(1, 1, 1, 3, 0.07));
const cap = once(() => new RoundedBoxGeometry(1.05, 0.26, 1.05, 3, 0.1).translate(0, 0.42, 0));
/** Blades standing on the sod, and hanging over its edge. */
const tufts = once(() => mergeGeometries(Array.from({ length: 90 }, (_, i) => {
  const x = roll(i) - 0.5, z = roll(i + 200) - 0.5, edge = Math.max(Math.abs(x), Math.abs(z)) * 2, h = 0.2 + 0.26 * roll(i + 400);
  const g = new THREE.ConeGeometry(0.02 + 0.016 * roll(i + 500), h, 3, 1).translate(0, h / 2, 0);
  return g.rotateX(z * edge * 1.9 + (roll(i + 600) - 0.5) * 0.6).rotateZ(-x * edge * 1.9 + (roll(i + 700) - 0.5) * 0.6).translate(x, 0.52, z);
})));
/** Pieces of ore set in five faces. */
const lumps = once(() => mergeGeometries(Array.from({ length: 16 }, (_, i) => {
  const face = i % 5, a = (roll(i) - 0.5) * 0.76, b = (roll(i + 50) - 0.5) * 0.76, r = 0.07 + 0.07 * roll(i + 90);
  const g = new THREE.IcosahedronGeometry(r, 0).rotateY(i), o = 0.47;
  return face === 0 ? g.translate(a, o, b) : face < 3 ? g.translate(face === 1 ? o : -o, a, b) : g.translate(a, b, face === 3 ? o : -o);
})));

/** What the player builds with, `blockId` as the bag names it, `size` metres across. */
export function HeldBlock({ blockId, size = SIZE, at = LEFT, shadow }: { blockId: string; size?: number; at?: Triple; shadow?: boolean }) {
  const type = (BLOCK_TYPES as Record<string, { color: string; emissive?: boolean } | undefined>)[blockId];
  const { body, top, ore, make } = useMemo(() => {
    const made: Make = MADE[blockId] ?? { kind: 'worn' }, color = type?.color ?? '#7F7F7F', tile = 0.2;
    return {
      make: made,
      body: surface(made.kind, { color, tile, square: true, ...(type?.emissive && !made.ore ? { glow: color, glowing: 0.6 } : {}), ...made.look }),
      top: made.top && surface('bark', { color: made.top.color, tile: 0.12, rough: 0.95 }),
      ore: made.ore && surface('metal', { color, metal: 0, tile: 0.1, ...made.ore }),
    };
  }, [blockId, type]);
  return (
    <group name="held-block" position={at} scale={size}>
      <mesh geometry={cube()} material={body} castShadow={shadow} />
      {top && <mesh geometry={cap()} material={top} />}
      {top && make.top?.tufts && <mesh geometry={tufts()} material={top} />}
      {ore && <mesh geometry={lumps()} material={ore} />}
    </group>
  );
}
