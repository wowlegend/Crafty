// SunFlash.tsx — the sunstone's flash (missions/sunstone.ts) as this browser draws it: a fan of daylight that opens from the
// player's hand and is gone in under half a second, and the light it throws on the ground. A friend's is the same.
import React, { useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { worldNow } from '../game/worldClock.js';
import { mayLight } from '../game/flashes.ts';
import { PooledLight } from '../render/lightPool.jsx';
import { useGameStore } from '../store/useGameStore.tsx';
import { FLASH } from './sunstone.ts';
import { theirFlash, type Flash } from './thrown.ts';

const MS = 460;
const RAYS = 20;
const Z = new THREE.Vector3(0, 0, 1);

/** Thin blades of light fanned round +z, each a triangle from the hand to the reach, brightest at the hand. */
function fan(): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [];
  const wide = Math.tan(Math.acos(FLASH.cos));
  for (let i = 0; i < RAYS; i++) {
    const a = (i / RAYS) * Math.PI * 2 + (i % 3) * 0.2, r = wide * (0.35 + ((i * 0.618) % 1) * 0.65), w = 0.05 + ((i * 0.37) % 1) * 0.07;
    const far = 0.75 + ((i * 0.27) % 1) * 0.25;
    for (const s of [-1, 1]) pos.push(Math.cos(a + s * w) * r * far, Math.sin(a + s * w) * r * far, far);
    pos.push(0, 0, 0.03);
    col.push(0, 0, 0, 0, 0, 0, 1, 1, 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/** A round glow with no edge, as a small texture. */
function glow(): THREE.DataTexture {
  const n = 64, data = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    const r = Math.min(1, Math.hypot((i % n) - 31.5, Math.floor(i / n) - 31.5) / 31.5);
    data.set([255, 255, 255, Math.round(255 * (1 - r) ** 2.4)], i * 4);
  }
  const t = new THREE.DataTexture(data, n, n);
  t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** A friend's flash, drawn once there has been one. */
export function TheirFlash() {
  const [seen, setSeen] = useState(false);
  useFrame(() => { if (!seen && theirFlash.at) setSeen(true); });
  return seen ? <SunFlash fx={theirFlash} /> : null;
}

export function SunFlash({ fx }: { fx: Flash }) {
  const group = useRef<THREE.Group>(null), rays = useRef<THREE.Mesh>(null), ball = useRef<THREE.Sprite>(null);
  const light = useRef<{ intensity: number } | null>(null), lit = useRef({ of: -Infinity, k: 1 });
  const geometry = useMemo(fan, []), map = useMemo(glow, []);
  const dir = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    const g = group.current;
    if (!g || !rays.current || !ball.current) return;
    const k = (worldNow() - fx.t) / MS, on = !!fx.at && k >= 0 && k < 1;
    g.visible = on;
    // A friend's has asked for room already (powers/mirror.ts).
    if (on && lit.current.of !== fx.t) lit.current = { of: fx.t, k: (fx === theirFlash || mayLight('own') ? 1 : 0.3) * (useGameStore.getState().reducedMotion ? 0.4 : 1) };
    if (light.current) light.current.intensity = on ? 22 * lit.current.k * (1 - k) ** 2 : 0;
    if (!on || !fx.at) return;
    // From the mirror in the hand, a little under the eye and ahead of it.
    g.position.set(fx.at.x + fx.dir.x * 0.7, fx.at.y - 0.3 + fx.dir.y * 0.7, fx.at.z + fx.dir.z * 0.7);
    g.quaternion.setFromUnitVectors(Z, dir.set(fx.dir.x, fx.dir.y, fx.dir.z));
    rays.current.scale.setScalar(FLASH.reach * (0.35 + 0.65 * Math.sqrt(k)));
    (rays.current.material as THREE.MeshBasicMaterial).opacity = 0.75 * lit.current.k * (1 - k) ** 1.4;
    ball.current.scale.setScalar(1.6 + 2.6 * Math.sqrt(k));
    ball.current.material.opacity = 0.85 * lit.current.k * (1 - k) ** 2;
  });
  return (
    <group ref={group} visible={false}>
      <mesh ref={rays} geometry={geometry} frustumCulled={false} renderOrder={48}>
        <meshBasicMaterial color="#FFE3A0" vertexColors transparent opacity={0} depthWrite={false} side={THREE.DoubleSide} blending={THREE.AdditiveBlending} toneMapped={false} fog={false} />
      </mesh>
      <sprite ref={ball} position={[0, 0, 1.6]} renderOrder={48}>
        <spriteMaterial map={map} color="#FFEDB8" transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} fog={false} />
      </sprite>
      <PooledLight ref={light} position={[0, 0.4, 3.5]} intensity={0} distance={FLASH.reach + 6} color="#FFE3A0" />
    </group>
  );
}
