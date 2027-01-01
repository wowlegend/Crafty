// GroundRing.tsx: a ring of light laid over the land: the edge of a friendly battle (net/ui/DuelRing.tsx) and of a hold at a
// shrine (night/shrineHoldViews.tsx). A flat disc at one height is under the ground uphill and in the air downhill.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { Fn, clamp, exp, float, materialColor, materialOpacity, mix, select, smoothstep, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { clock } from './molten.ts';
import { fbm } from './grain.ts';
import { useGameStore } from '../store/useGameStore';
import { floorUnderPoint } from '../game/mobFloor.js';
import { surfaceBlockAt } from '../world/climate.js';

const STEP_M = 0.5;
const WALL_M = 1.6;
const EDGE_M = 0.7;
const LIFT_M = 0.12;
/** Further than this from the land it was built on, what stands under the ring is a tree or a wall it passes through. */
const LAND_M = 2.5;

const landAt = (x: number, z: number) => surfaceBlockAt(x, z).groundY + 0.5;
/** The ground at (x, z) for a ring round someone whose feet are at `y`: what is dug or raised there, and a floor they built. `off`: they are
 *  nowhere near the land, in a cave or a hall under it or up in the Rift, so the ring is about the floor they stand on. */
function groundAt(x: number, z: number, y: number, off: boolean): number {
  const { getMobFloor, getMobGroundLevel } = useGameStore.getState();
  const level = off ? y : landAt(x, z);
  const g = floorUnderPoint(getMobFloor, getMobGroundLevel, x, z, y + 1);
  return g !== null && Number.isFinite(g) && (Math.abs(g - level) <= LAND_M || Math.abs(g - y) <= 1) ? g : level;
}

/** A bright line on the ground and a low fence of light, both walking the land's own height, about (x, z). Each says how far up the fence it is (uv.y), and below 0
 *  how far in from it along the ground; the card tears it into tongues. An even sheet read as orange hills behind it. */
function ringGeometry([cx, y0, cz]: [number, number | null, number], radius: number): THREE.BufferGeometry {
  const turns = Math.ceil((Math.PI * 2 * radius) / STEP_M);
  const pos: number[] = [], spot: number[] = [], index: number[] = [];
  const cy = y0 ?? landAt(cx, cz), off = Math.abs(cy - landAt(cx, cz)) > LAND_M;
  for (let i = 0; i <= turns; i++) {
    const a = (i / turns) * Math.PI * 2;
    const x = Math.cos(a), z = Math.sin(a);
    const y = groundAt(cx + x * radius, cz + z * radius, cy, off);
    // inner edge, outer edge, then the fence's foot and top
    for (const [r, up, v] of [[radius - EDGE_M, LIFT_M, -1], [radius, LIFT_M, 0], [radius, LIFT_M, 0], [radius, WALL_M, 1]] as const) {
      pos.push(x * r, y + up, z * r);
      spot.push(a * radius, v);
    }
    if (i === turns) break;
    const b = i * 4, n = b + 4;
    index.push(b, b + 1, n, n, b + 1, n + 1, b + 2, b + 3, n + 2, n + 2, b + 3, n + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(spot, 2));
  g.setIndex(index);
  g.computeBoundingSphere();
  return g;
}

function fence() {
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  m.colorNode = Fn(() => {
    const at = varying(uv(), 'vFence'), v = at.y, n = fbm(vec2(at.x.mul(0.9), v.mul(0.7).sub(clock.mul(0.8)))).mul(0.6).add(fbm(vec2(at.x.mul(2.3).add(5), v.mul(1.5).sub(clock.mul(1.3)))).mul(0.4)).toVar();
    const wall = smoothstep(0.02, 0.5, n.mul(1.45).sub(v.mul(0.8)).sub(0.14)).mul(float(1).sub(v)).mul(1.35), line = exp(v.mul(7)).mul(n.mul(1.6).add(0.35));
    const lit = select(v.greaterThanEqual(0), wall, line);
    return vec4(mix(vec3(1.25, 0.62, 0.16), vec3(1.1, 0.24, 0.07), clamp(v, 0, 1)).mul(materialColor).mul(lit), materialOpacity);
  })();
  m.name = 'ground ring';
  return m;
}

/** The ring round (x, z) for someone whose feet are at `y`, null for on the land. `tint` colours it over its own embers. */
export function GroundRing({ x, y, z, radius, tint = '#ffffff', name }: { x: number; y: number | null; z: number; radius: number; tint?: string; name: string }) {
  const mesh = useRef<THREE.Mesh<THREE.BufferGeometry, MeshBasicNodeMaterial>>(null);
  const born = useRef<number | null>(null);
  const geometry = useMemo(() => ringGeometry([x, y, z], radius), [x, y, z, radius]);
  useEffect(() => { born.current = null; return () => geometry.dispose(); }, [geometry]);
  useFrame(({ clock: page }) => {
    if (!mesh.current) return;
    const age = page.elapsedTime - (born.current ??= page.elapsedTime);
    mesh.current.material.opacity = Math.min(1, age / 0.6) * (0.8 + 0.2 * Math.sin(age * 3));
  });
  const look = useMemo(fence, []);
  look.color.set(tint);
  useEffect(() => () => look.dispose(), [look]);
  return <mesh ref={mesh} geometry={geometry} material={look} position={[x, 0, z]} renderOrder={7} name={name} />;
}
