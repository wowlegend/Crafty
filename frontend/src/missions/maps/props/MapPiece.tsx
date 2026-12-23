// MapPiece.tsx: a torn piece of the map in the air, and the bottle that the last of them comes in.
import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { PooledLight } from '../../../render/lightPool.jsx';
import { worldNow } from '../../../game/worldClock.js';
import { Glitter } from './Glitter.tsx';
import { PIECE_W, SHEET, piecePicture } from './mapPicture.ts';
import { useParts } from './parts.ts';

const W = SHEET[0] * PIECE_W, H = SHEET[1];
/** Paper that was rolled up for forty years: its two ends still want to. */
function paper() {
  const g = new THREE.PlaneGeometry(W, H, 6, 22), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), t = Math.max(0, Math.abs(y) - H * 0.27), a = t / 0.075, s = Math.sign(y);
    p.setXYZ(i, x, t > 0 ? s * (H * 0.27 + 0.075 * Math.sin(Math.min(a, 4))) : y, 0.075 * (1 - Math.cos(Math.min(a, 4))) + 0.02 * Math.sin(x * 5 + y * 3));
  }
  g.computeVertexNormals();
  return g;
}
let shape: THREE.BufferGeometry | null = null;

/** One torn piece of the map, rolled out and turning in the air, 0.8 m across, its middle 0.55 m over its foot. `still` holds it level and
 *  facing -z: three side by side, 0.36 m from middle to middle, are the whole map. */
export function MapPiece({ piece, still = false }: { piece: 0 | 1 | 2; still?: boolean }) {
  const at = useRef<THREE.Group>(null);
  const look = useMemo(() => { const map = piecePicture(piece); return new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: '#ffe2a0', emissiveIntensity: 0.32, roughness: 0.85, side: THREE.DoubleSide, alphaTest: 0.5 }); }, [piece]);
  React.useEffect(() => () => look.dispose(), [look]);
  shape ??= paper();
  useFrame(() => {
    const t = worldNow() / 1000 + piece * 2.1;
    if (at.current && !still) { at.current.rotation.set(0.1 * Math.sin(t * 0.9), t * 0.9, 0.07 * Math.sin(t * 1.3)); at.current.position.y = 0.55 + 0.06 * Math.sin(t * 1.6); }
  });
  return (
    <>
      <group ref={at} position={[0, 0.55, 0]} rotation={[0, Math.PI, 0]}><mesh geometry={shape} material={look} castShadow dispose={null} /></group>
      {!still && <Glitter count={9} at={[0, 0.5, 0]} spread={[0.5, 0.1, 0.5]} size={0.12} />}
      {!still && <PooledLight position={[0, 0.75, 0]} color="#ffd88a" intensity={3.5} distance={5} decay={1.8} />}
    </>
  );
}

/** A bottle's outline from its foot to its lip: [radius, along]. */
const GLASS = ([[0, 0.45], [0.1, 0.455], [0.15, 0.47], [0.178, 0.44], [0.182, 0.38], [0.182, 0], [0.176, -0.08], [0.15, -0.15], [0.1, -0.215], [0.073, -0.26], [0.066, -0.34], [0.066, -0.43], [0.082, -0.44], [0.084, -0.475], [0.07, -0.485]] as const).map(([r, z]) => new THREE.Vector2(r, z));
let glass: { shape: THREE.LatheGeometry; skin: THREE.MeshStandardMaterial; inner: THREE.MeshStandardMaterial } | null = null;

/** A stoppered bottle with the last piece of the map in it, a metre long, lying along z: the waterline is a hand under its middle. */
export function Bottle() {
  const parts = useParts('isles');
  if (parts && !glass) {
    const common = { color: '#7fe0b4', roughness: 0.06, metalness: 0, transparent: true, depthWrite: false, envMap: parts.solid.envMap, envMapIntensity: 1.1 };
    glass = { shape: new THREE.LatheGeometry(GLASS, 26), skin: new THREE.MeshStandardMaterial({ ...common, opacity: 0.4 }), inner: new THREE.MeshStandardMaterial({ ...common, color: '#1f8f6a', opacity: 0.42, side: THREE.BackSide }) };
    glass.shape.rotateX(Math.PI / 2);
  }
  if (!parts || !glass) return null;
  return (
    <group rotation={[0.12, 0, 0]}>
      <mesh geometry={parts.shape('stopper')} material={parts.solid} castShadow dispose={null} />
      <mesh geometry={glass.shape} material={glass.inner} position={[0, 0.2, 0]} renderOrder={1} dispose={null} />
      <mesh geometry={glass.shape} material={glass.skin} position={[0, 0.2, 0]} renderOrder={2} dispose={null} />
      <Glitter count={5} at={[0, 0.34, 0]} spread={[0.14, 0.03, 0.4]} size={0.2} />
    </group>
  );
}
