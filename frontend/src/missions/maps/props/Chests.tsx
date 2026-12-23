// Chests.tsx: the three chests of the Three Maps. What lies in the strongbox is its caller's; the other two come with their gold.
import React, { useCallback, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { PooledLight } from '../../../render/lightPool.jsx';
import { worldNow } from '../../../game/worldClock.js';
import { HEAPS, coinsOf } from './coins.ts';
import { settle, useGoing } from './ease.ts';
import { useParts } from './parts.ts';
import { Glitter } from './Glitter.tsx';

interface Kind { name: string; height: number; depth: number; gold?: keyof typeof HEAPS; swing: number }
const STRONG: Kind = { name: 'strongbox', height: 0.5, depth: 0.7, swing: 1.85 };
const GREAT: Kind = { name: 'treasure', height: 0.66, depth: 0.98, gold: 'treasure', swing: 1.95 };
const SMALL: Kind = { name: 'hoard', height: 0.4, depth: 0.58, gold: 'hoard', swing: 1.9 };

function Chest({ kind, open, children }: { kind: Kind; open: boolean; children?: React.ReactNode }) {
  const parts = useParts('isles'), lid = useRef<THREE.Mesh>(null), heap = useRef<THREE.Group>(null);
  useGoing(open ? 1 : 0, 0.8, (k) => {
    if (lid.current) lid.current.rotation.x = settle(k) * kind.swing;
    if (heap.current) heap.current.visible = k > 0.01;
  });
  if (!parts) return null;
  return (
    <>
      <mesh geometry={parts.shape(kind.name)} material={parts.solid} castShadow receiveShadow dispose={null} />
      <mesh ref={lid} geometry={parts.shape(`${kind.name}-lid`)} material={parts.solid} position={[0, kind.height, kind.depth / 2]} rotation={[open ? kind.swing : 0, 0, 0]} castShadow receiveShadow dispose={null} />
      {kind.gold && (
        <group ref={heap} visible={open}>
          <mesh geometry={parts.shape(`${kind.gold}-gold`)} material={parts.solid} receiveShadow dispose={null} />
          <Coins heap={kind.gold} geometry={parts.shape('coin')} material={parts.solid} />
        </group>
      )}
      {children}
    </>
  );
}
function Coins({ heap, geometry, material }: { heap: keyof typeof HEAPS; geometry?: THREE.BufferGeometry; material: THREE.Material }) {
  const coins = useMemo(() => coinsOf(HEAPS[heap]), [heap]);
  const strew = useCallback((it: THREE.InstancedMesh | null) => {
    const o = new THREE.Object3D();
    if (it) coins.forEach(([x, y, z, a, b, c, s], i) => { o.position.set(x, y, z); o.rotation.set(a, b, c); o.scale.setScalar(s); o.updateMatrix(); it.setMatrixAt(i, o.matrix); });
  }, [coins]);
  return <instancedMesh ref={strew} args={[geometry, material, coins.length]} receiveShadow frustumCulled={false} dispose={null} />;
}
/** The gold's own light on whoever leans over it. */
function Shine({ y, power }: { y: number; power: number }) {
  const light = useRef<THREE.PointLight>(null);
  useFrame(() => { const t = worldNow() / 1000; if (light.current) light.current.intensity = power * (1 + 0.12 * Math.sin(t * 3.1) + 0.08 * Math.sin(t * 7.7)); });
  return <PooledLight ref={light} position={[0, y, -0.25]} color="#ffc65a" intensity={power} distance={4} decay={1.8} />;
}

/** An iron-bound strongbox, 1.1 m wide, 0.7 deep. `open` lifts its lid. What is inside is the caller's: its floor is at 0.1, its rim at 0.5. */
export const Strongbox = ({ open }: { open: boolean }) => <Chest kind={STRONG} open={open} />;
/** The treasure chest, 1.6 m wide, 1 deep, brimming with gold. `open` lifts its lid. */
export const TreasureChest = ({ open }: { open: boolean }) => (
  <Chest kind={GREAT} open={open}>{open && <><Glitter count={26} at={[0, 0.92, -0.02]} spread={[0.72, 0.16, 0.42]} size={0.17} /><Shine y={1.35} power={3} /></>}</Chest>
);
/** A secret island's own small hoard, 0.9 m wide, 0.6 deep. */
export const HoardChest = ({ open }: { open: boolean }) => (
  <Chest kind={SMALL} open={open}>{open && <><Glitter count={12} at={[0, 0.5, 0]} spread={[0.38, 0.08, 0.22]} size={0.13} /><Shine y={0.9} power={1.6} /></>}</Chest>
);
