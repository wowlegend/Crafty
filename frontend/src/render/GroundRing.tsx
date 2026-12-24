// GroundRing.tsx — a ring of light laid over the land: the edge of a friendly battle (net/ui/DuelRing.jsx) and of a hold at
// a shrine (night/shrineHoldViews.jsx). A flat disc at one height is under the ground uphill and in the air downhill.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore';
import { floorUnderPoint } from '../game/mobFloor.js';
import { surfaceBlockAt } from '../world/climate.js';

const STEP_M = 0.5;
const STAKE_EVERY = 6;
const WALL_M = 1.5;
const EDGE_M = 0.45;
const LIFT_M = 0.12;
/** Further than this from the land it was built on, what stands under the ring is a tree or a wall it passes through. */
const LAND_M = 2.5;
const EDGE = new THREE.Color('#FFB454');
const TOP = new THREE.Color('#F2703A');

const landAt = (x: number, z: number) => surfaceBlockAt(x, z).groundY + 0.5;
/** The ground at (x, z) for a ring round someone whose feet are at `y`: what is dug or raised there, and a floor they built. `off`: they are
 *  nowhere near the land, in a cave or a hall under it or up in the Rift, so the ring is about the floor they stand on. */
function groundAt(x: number, z: number, y: number, off: boolean): number {
  const { getMobFloor, getMobGroundLevel } = useGameStore.getState();
  const level = off ? y : landAt(x, z);
  const g = floorUnderPoint(getMobFloor, getMobGroundLevel, x, z, y + 1);
  return g !== null && Number.isFinite(g) && (Math.abs(g - level) <= LAND_M || Math.abs(g - y) <= 1) ? g : level;
}

/** A bright line on the ground and a low fence of light, its stakes taller than what is between them, both walking the
 *  land's own height, about (x, z). An even sheet read as orange hills behind it. */
function ringGeometry([cx, y0, cz]: [number, number | null, number], radius: number): THREE.BufferGeometry {
  const turns = Math.ceil((Math.PI * 2 * radius) / STEP_M / STAKE_EVERY) * STAKE_EVERY;
  const pos: number[] = [], col: number[] = [], index: number[] = [];
  const cy = y0 ?? landAt(cx, cz), off = Math.abs(cy - landAt(cx, cz)) > LAND_M;
  for (let i = 0; i <= turns; i++) {
    const a = (i / turns) * Math.PI * 2;
    const x = Math.cos(a), z = Math.sin(a);
    const y = groundAt(cx + x * radius, cz + z * radius, cy, off);
    const stake = i % STAKE_EVERY === 0;
    // inner edge, outer edge, then the fence's foot and top
    for (const [r, up, c, alpha] of [[radius - EDGE_M, LIFT_M, EDGE, 0], [radius, LIFT_M, EDGE, 1], [radius, LIFT_M, TOP, stake ? 1 : 0.25], [radius, stake ? WALL_M : 0.5, TOP, 0]] as const) {
      pos.push(x * r, y + up, z * r);
      col.push(c.r, c.g, c.b, alpha);
    }
    if (i === turns) break;
    const b = i * 4, n = b + 4;
    index.push(b, b + 1, n, n, b + 1, n + 1, b + 2, b + 3, n + 2, n + 2, b + 3, n + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(index);
  g.computeBoundingSphere();
  return g;
}

/** The ring round (x, z) for someone whose feet are at `y`, null for on the land. `tint` colours it over its own embers. */
export function GroundRing({ x, y, z, radius, tint = '#ffffff', name }: { x: number; y: number | null; z: number; radius: number; tint?: string; name: string }) {
  const mesh = useRef<THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>>(null);
  const born = useRef<number | null>(null);
  const geometry = useMemo(() => ringGeometry([x, y, z], radius), [x, y, z, radius]);
  useEffect(() => { born.current = null; return () => geometry.dispose(); }, [geometry]);
  useFrame(({ clock }) => {
    if (!mesh.current) return;
    const age = clock.elapsedTime - (born.current ??= clock.elapsedTime);
    mesh.current.material.opacity = Math.min(1, age / 0.6) * (0.8 + 0.2 * Math.sin(age * 3));
  });
  return (
    <mesh ref={mesh} geometry={geometry} position={[x, 0, z]} renderOrder={7} name={name}>
      <meshBasicMaterial color={tint} vertexColors transparent depthWrite={false} toneMapped={false} fog={false} side={THREE.DoubleSide} blending={THREE.AdditiveBlending} />
    </mesh>
  );
}
