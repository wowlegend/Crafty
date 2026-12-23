// pieces.tsx — the shapes a mission is furnished with, each worn by a real surface (render/surface.ts): dressed blocks with
// soft edges, rough boulders, cast bells. A shape is built once a size and kept, so a room of forty blocks is a few buffers.
import { useMemo, type ReactNode } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { surface, type SurfaceKind, type SurfaceLook } from '../render/surface.ts';

type Vec3 = readonly [number, number, number];
interface Placed { position?: Vec3; rotation?: Vec3; scale?: Vec3 | number; castShadow?: boolean; children?: ReactNode }

/** The missions' own materials, so a mission names a thing and not its numbers. */
export const BRONZE: Look = { kind: 'metal', color: '#E0A052' };
export const VERDIGRIS: Look = { kind: 'metal', color: '#5FB89C', metal: 0.5, rough: 0.5 };
export const GILT: Look = { kind: 'metal', color: '#FFCB5C', rough: 0.24 };
export const IRON: Look = { kind: 'metal', color: '#8A8F98', rough: 0.5 };
export const OAK: Look = { kind: 'wood', color: '#A86A35' };
export const GLASS: Look = { kind: 'marble', color: '#D8F4FA', metal: 0.95, rough: 0.05, glow: '#7FC8D8', glowing: 0.22 };
export type Look = SurfaceLook & { kind: SurfaceKind };

const shapes = new Map<string, THREE.BufferGeometry>();
const once = (key: string, make: () => THREE.BufferGeometry) => {
  let g = shapes.get(key);
  if (!g) shapes.set(key, g = make());
  return g;
};
const wear = ({ kind, ...look }: Look) => surface(kind, look);

/** Any geometry in a surface. */
export function Worn({ geometry, look, castShadow = true, ...at }: Placed & { geometry: THREE.BufferGeometry; look: Look }) {
  return <mesh geometry={geometry} material={wear(look)} castShadow={castShadow} receiveShadow dispose={null} {...at as object} />;
}

/** A dressed block, `size` metres, its edges worn round. */
export function Block({ size, look, round, ...rest }: Placed & { size: Vec3; look: Look; round?: number }) {
  const r = round ?? Math.min(0.05, Math.min(...size) * 0.22);
  return <Worn geometry={once(`block ${size} ${r}`, () => new RoundedBoxGeometry(...size, 2, r))} look={look} {...rest} />;
}

/** Noise from three waves: the same lumps on every screen. */
const lump = (x: number, y: number, z: number, k: number) => Math.sin(x * 2.3 + k) * Math.sin(y * 2.9 + k * 1.7) * Math.sin(z * 2.6 - k)
  + 0.45 * Math.sin(x * 5.9 - k) * Math.sin(y * 5.1 + k) * Math.sin(z * 6.3 + k * 2);

/** A rough stone about a metre across its middle; `seed` picks which of a few. */
export function rockShape(seed: number, rough = 0.16) {
  return once(`rock ${seed} ${rough}`, () => {
    const g = new THREE.IcosahedronGeometry(1, 5), p = g.getAttribute('position');
    const v = new THREE.Vector3(), cut = new THREE.Vector3();
    const planes = Array.from({ length: 9 }, (_, i) => {
      const a = i * 2.4 + seed * 1.3, y = 1 - (2 * (i + 0.5)) / 9;
      return { n: cut.set(Math.cos(a) * Math.sqrt(1 - y * y), y, Math.sin(a) * Math.sqrt(1 - y * y)).clone(), d: 0.78 + 0.12 * Math.sin(seed * 3.1 + i * 1.9) };
    });
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      // Broken faces first, then the weather on them.
      for (const { n, d } of planes) { const over = v.dot(n) - d; if (over > 0) v.addScaledVector(n, -over * 0.85); }
      v.multiplyScalar(1 + rough * 0.5 * lump(v.x, v.y, v.z, seed));
      p.setXYZ(i, v.x, v.y, v.z);
    }
    // Icosahedron corners are split: shade by a smooth normal found from the surface itself.
    const n = g.getAttribute('normal'), sum = new Map<string, THREE.Vector3>(), key = (i: number) => `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (let i = 0; i < p.count; i += 3) {
      a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1).sub(a); c.fromBufferAttribute(p, i + 2).sub(a); b.cross(c);
      for (let k = 0; k < 3; k++) { const s = sum.get(key(i + k)); if (s) s.add(b); else sum.set(key(i + k), b.clone()); }
    }
    for (let i = 0; i < p.count; i++) { const s = sum.get(key(i)) as THREE.Vector3; a.copy(s).normalize(); n.setXYZ(i, a.x, a.y, a.z); }
    return g;
  });
}
export const Rock = ({ seed = 0, look, ...rest }: Placed & { seed?: number; look: Look }) => <Worn geometry={rockShape(seed)} look={look} {...rest} />;

const CORAL: Look = { kind: 'rock', color: '#FFFFFF', tile: 1, shaded: true };
const FINGERS = [[0.3, 0.85, 0.2, 0.62], [-0.45, 0.72, 0.3, 0.5], [0.1, 0.7, -0.55, 0.46], [0.75, 0.35, -0.2, 0.42], [-0.7, 0.2, -0.3, 0.44]];
const coralShape = (seed: number) => once(`coral ${seed}`, () => {
  const root = new THREE.Color('#F2625F'), tip = new THREE.Color('#FFC08F');
  const part = (g: THREE.BufferGeometry, at: THREE.Matrix4, from: THREE.Color, to: THREE.Color) => {
    const c = g.clone().applyMatrix4(at), y = g.getAttribute('position'), out = new Float32Array(y.count * 3), mixed = new THREE.Color();
    for (let i = 0; i < y.count; i++) mixed.lerpColors(from, to, THREE.MathUtils.smoothstep(y.getY(i), -0.4, 0.8)).toArray(out, i * 3);
    return c.setAttribute('color', new THREE.BufferAttribute(out, 3));
  };
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  return mergeGeometries([
    part(rockShape(seed % 4), m.makeScale(1.05, 1.05, 1.05), root, root),
    ...FINGERS.map(([x, y, z, s], i) => part(rockShape((seed + i) % 4), m.compose(new THREE.Vector3(x, y, z), q.setFromEuler(e.set(z, seed, -x)), new THREE.Vector3(s * 0.5, s, s * 0.5)), root, tip)),
  ]);
});

/** A knuckle of coral, `scale` metres round, its fingers paler than its root: one mesh. */
export const Coral = ({ seed = 0, ...rest }: Placed & { seed?: number }) => <Worn geometry={coralShape(seed)} look={CORAL} {...rest} />;

/** Makes the shapes that take milliseconds each, one to an idle moment, so the walk up to a site does not stop for them. One that
 *  answers false has more to do and is asked again. */
export function makeShapesAhead(more: readonly (() => unknown)[] = [], whenIdle: (work: () => void) => void = (work) => ('requestIdleCallback' in globalThis ? requestIdleCallback(work, { timeout: 4000 }) : setTimeout(work, 50))) {
  const left = [0, 1, 2, 3].flatMap((seed) => [(): unknown => rockShape(seed), (): unknown => coralShape(seed)]).concat(more);
  const next = () => { if (left[0]?.() !== false) left.shift(); if (left.length) whenIdle(next); };
  whenIdle(next);
}

/** A bell's outline from lip to crown, for one a metre tall and one wide at the lip: a thick lip, two cast bands. */
const PROFILE = ([[0.44, 0.01], [0.5, 0], [0.505, 0.03], [0.47, 0.07], [0.455, 0.09], [0.462, 0.105], [0.455, 0.12], [0.41, 0.2], [0.37, 0.32], [0.345, 0.45], [0.335, 0.58], [0.342, 0.595], [0.342, 0.615], [0.33, 0.63], [0.315, 0.72], [0.27, 0.82], [0.2, 0.9], [0.11, 0.945], [0.06, 0.96], [0.055, 1], [0, 1.005]] as const)
  .map(([x, y]) => new THREE.Vector2(x, y));

export function Bell({ height, radius, look, children, ...rest }: Placed & { height: number; radius: number; look: Look }) {
  const geometry = useMemo(() => once(`bell ${height} ${radius}`, () => {
    const g = new THREE.LatheGeometry(PROFILE, 48);
    g.scale(radius * 2, height, radius * 2);
    g.computeVertexNormals();
    return g;
  }), [height, radius]);
  return <Worn geometry={geometry} look={{ ...look, hollow: true }} {...rest}>{children}</Worn>;
}

const lights = new Map<string, THREE.Material>();
/** The material of a thing that is only its own light. */
export function glowing(color: string, intensity: number) {
  const key = `${color} ${intensity}`;
  let m = lights.get(key);
  if (!m) lights.set(key, m = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: intensity, toneMapped: false }));
  return m;
}
/** A ball of light: no surface, only its glow. */
export function Glow({ position, size, color, intensity = 2 }: { position?: Vec3; size: number; color: string; intensity?: number }) {
  return <mesh position={position} geometry={once('ball', () => new THREE.SphereGeometry(0.5, 20, 14))} material={glowing(color, intensity)} scale={size} dispose={null} />;
}

const tube = (r0: number, r1: number, h: number, sides: number) => once(`tube ${r0} ${r1} ${h} ${sides}`, () => new THREE.CylinderGeometry(r0, r1, h, sides));
export const Post = ({ r, r1 = r, h, sides = 20, look, ...rest }: Placed & { r: number; r1?: number; h: number; sides?: number; look: Look }) => <Worn geometry={tube(r, r1, h, sides)} look={look} {...rest} />;
export const Ring = ({ r, thick, look, ...rest }: Placed & { r: number; thick: number; look: Look }) => <Worn geometry={once(`ring ${r} ${thick}`, () => new THREE.TorusGeometry(r, thick, 14, 56))} look={look} {...rest} />;
/** Half a barrel lying along x: a chest's lid. */
export const Lid = ({ length, r, look, ...rest }: Placed & { length: number; r: number; look: Look }) => (
  <Worn geometry={once(`lid ${length} ${r}`, () => new THREE.CylinderGeometry(r, r, length, 24, 1, false, 0, Math.PI).rotateZ(Math.PI / 2))} look={look} {...rest} />
);
