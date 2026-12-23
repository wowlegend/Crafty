// DuelRing.tsx — the ring of light a friendly battle is fought in, laid over the ground it rises from.
import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../../store/useGameStore.jsx';
import { surfaceBlockAt } from '../../world/climate.ts';
import { RING_M } from '../duel.ts';

const TURNS = 144;
const WALL_M = 1.5;
const EDGE_M = 0.45;
const EDGE = new THREE.Color('#FFB454');
const TOP = new THREE.Color('#F2703A');

/** A bright line on the ground and a low fence of light, its stakes taller than what is between them, both walking the
 *  land's own height. An even sheet read as orange hills behind it. */
function build([cx, cy, cz]: number[]) {
  const ground = useGameStore.getState().getMobGroundLevel;
  const pos: number[] = [], col: number[] = [], index: number[] = [];
  for (let i = 0; i <= TURNS; i++) {
    const a = (i / TURNS) * Math.PI * 2;
    const x = Math.cos(a), z = Math.sin(a);
    let y = ground?.(cx + x * RING_M, cz + z * RING_M) ?? NaN;
    if (!Number.isFinite(y) || Math.abs(y - cy) > 9) y = surfaceBlockAt(cx + x * RING_M, cz + z * RING_M).surfaceY + 1; // a tree over the line
    const stake = i % 6 === 0;
    // inner edge, outer edge, then the fence's foot and top
    for (const [r, up, c, alpha] of [[RING_M - EDGE_M, 0.1, EDGE, 0], [RING_M, 0.12, EDGE, 1], [RING_M, 0.12, TOP, stake ? 1 : 0.25], [RING_M, stake ? WALL_M : 0.5, TOP, 0]] as const) {
      pos.push(x * r, y + up, z * r);
      col.push(c.r, c.g, c.b, alpha);
    }
    if (i === TURNS) break;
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

export function DuelRing() {
  const at = useGameStore((s) => (s.duel?.at ? s.duel.at.join() : null));
  const mesh = useRef<THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>>();
  const born = useRef<{ at: string | null; t: number }>({ at: null, t: 0 });
  const geometry = useMemo(() => (at ? build(at.split(',').map(Number)) : null), [at]);
  useFrame(({ clock }) => {
    if (!mesh.current) return;
    if (born.current.at !== at) born.current = { at, t: clock.elapsedTime };
    const age = clock.elapsedTime - born.current.t;
    mesh.current.material.opacity = Math.min(1, age / 0.6) * (0.8 + 0.2 * Math.sin(age * 3));
  });
  if (!at || !geometry) return null;
  const [x, , z] = at.split(',').map(Number);
  return (
    <mesh ref={mesh} geometry={geometry} position={[x, 0, z]} renderOrder={7} name="duel-ring">
      <meshBasicMaterial vertexColors transparent depthWrite={false} toneMapped={false} fog={false} side={THREE.DoubleSide} blending={THREE.AdditiveBlending} />
    </mesh>
  );
}
