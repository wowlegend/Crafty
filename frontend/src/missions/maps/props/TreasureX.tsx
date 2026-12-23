// TreasureX.tsx: the X over the treasure, and the hole that is dug through it. The ground itself is never cut: what is thrown up round the
// hole stands high enough that its dark middle is all that is seen of the ground inside.
import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { worldDelta } from '../../../game/worldClock.js';
import { useParts } from './parts.ts';

const RINGS = 22, SIDES = 44, HOLE = 0.95, BANK = 1.35, FOOT = 2.35;
const lump = (a: number, r: number) => 0.5 * Math.sin(a * 3 + 1) + 0.3 * Math.sin(a * 7 + r * 4) + 0.2 * Math.sin(a * 13 - r * 7);
/** The dug earth at `dug` 1: a bank round a pit, dark in the middle. Its height scales with the digging. */
function bank(sand: string) {
  const pos: number[] = [], col: number[] = [], idx: number[] = [], pale = new THREE.Color(sand), wet = pale.clone().multiplyScalar(0.42), black = pale.clone().multiplyScalar(0.07), c = new THREE.Color();
  for (let j = 0; j <= RINGS; j++) for (let i = 0; i <= SIDES; i++) {
    const a = i / SIDES * Math.PI * 2, k = j / RINGS, r = k * FOOT * (1 + 0.07 * lump(a, 0) * k), at = (r - HOLE) / (BANK - HOLE);
    // up out of the pit steeply, over the bank, and down in a long slope that thins to nothing
    const y = r < HOLE ? 0.03 : r < BANK ? 0.03 + 0.5 * Math.pow(at, 0.7) : 0.53 * Math.pow(1 - (r - BANK) / (FOOT * 1.08 - BANK), 1.7);
    const big = 1 + 0.35 * lump(a, 1) + 0.35 * Math.exp(-(((a - 1.9) / 0.9) ** 2));
    pos.push(Math.sin(a) * r, Math.max(0.02 * (1 - k), y * big + (r > HOLE ? 0.018 * Math.sin(a * 23 + r * 19) * Math.sin(r * 27) : 0)) - (j === RINGS ? 0.06 : 0), Math.cos(a) * r);
    if (r < BANK) c.copy(black).lerp(wet, THREE.MathUtils.smoothstep(r, HOLE * 0.72, BANK)); else c.copy(wet).lerp(pale, THREE.MathUtils.smoothstep(r, BANK, BANK + 0.4));
    col.push(c.r, c.g, c.b);
  }
  for (let j = 0; j < RINGS; j++) for (let i = 0; i < SIDES; i++) { const q = j * (SIDES + 1) + i; idx.push(q, q + SIDES + 1, q + 1, q + 1, q + SIDES + 1, q + SIDES + 2); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/** Two crossed arms of dark planks 4 m from end to end, and the hole dug through them: `dug` 0 to 1. `earth` is the ground's own colour. */
export function TreasureX({ dug, earth = '#c9a468' }: { dug: number; earth?: string }) {
  const parts = useParts('isles');
  const heap = useRef<THREE.Mesh>(null), a = useRef<THREE.Mesh>(null), b = useRef<THREE.Mesh>(null), k = useRef(dug);
  const made = useMemo(() => ({ shape: bank(earth), look: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96 }) }), [earth]);
  React.useEffect(() => () => { made.shape.dispose(); made.look.dispose(); }, [made]);
  useFrame((_, delta) => {
    k.current += (dug - k.current) * (1 - Math.exp(-(worldDelta(delta) as number) * 5));
    const d = k.current, thrown = (from: number, to: number) => THREE.MathUtils.smoothstep(d, from, to);
    if (heap.current) { heap.current.visible = d > 0.01; const w = 0.42 + 0.58 * Math.sqrt(d); heap.current.scale.set(w, 0.12 + 0.88 * d, w); }
    // The first spit of earth throws one arm of the X aside, the second the other.
    const one = thrown(0.03, 0.3), two = thrown(0.36, 0.64);
    b.current?.position.set(-2.1 * one, 0.62 * Math.sin(Math.PI * one) + 0.02 * one, 0.7 * one); b.current?.rotation.set(0, -0.62 * one, 0.05 * one);
    a.current?.position.set(2.2 * two, 0.7 * Math.sin(Math.PI * two), 0.5 * two); a.current?.rotation.set(0, -0.7 * two, 0);
  });
  return (
    <>
      {parts && <mesh ref={a} geometry={parts.shape('cross-a')} material={parts.solid} castShadow receiveShadow dispose={null} />}
      {parts && <mesh ref={b} geometry={parts.shape('cross-b')} material={parts.solid} castShadow receiveShadow dispose={null} />}
      <mesh ref={heap} geometry={made.shape} material={made.look} visible={dug > 0} castShadow receiveShadow dispose={null} />
    </>
  );
}
