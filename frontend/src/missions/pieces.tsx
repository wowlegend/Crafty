// pieces.tsx — the shapes a mission is furnished with, each worn by a real surface (render/surface.ts): dressed blocks with
// soft edges, rough boulders, cast bells. A shape is built once a size and kept, so a room of forty blocks is a few buffers.
import { useMemo, type ReactNode } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { coralShape, rockShape } from './rocks.ts';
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
  return <mesh geometry={geometry} material={wear(look)} castShadow={castShadow} receiveShadow {...at as object} />;
}

/** A dressed block, `size` metres, its edges worn round. */
export function Block({ size, look, round, ...rest }: Placed & { size: Vec3; look: Look; round?: number }) {
  const r = round ?? Math.min(0.05, Math.min(...size) * 0.22);
  return <Worn geometry={once(`block ${size} ${r}`, () => new RoundedBoxGeometry(...size, 2, r))} look={look} {...rest} />;
}

export const Rock = ({ seed = 0, look, ...rest }: Placed & { seed?: number; look: Look }) => <Worn geometry={rockShape(seed)} look={look} {...rest} />;

const CORAL: Look = { kind: 'rock', color: '#FFFFFF', tile: 1, shaded: true };
/** A knuckle of coral, `scale` metres round, its fingers paler than its root: one mesh. */
export const Coral = ({ seed = 0, ...rest }: Placed & { seed?: number }) => <Worn geometry={coralShape(seed)} look={CORAL} {...rest} />;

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
  return <mesh position={position} geometry={once('ball', () => new THREE.SphereGeometry(0.5, 20, 14))} material={glowing(color, intensity)} scale={size} />;
}

const tube = (r0: number, r1: number, h: number, sides: number) => once(`tube ${r0} ${r1} ${h} ${sides}`, () => new THREE.CylinderGeometry(r0, r1, h, sides));
export const Post = ({ r, r1 = r, h, sides = 20, look, ...rest }: Placed & { r: number; r1?: number; h: number; sides?: number; look: Look }) => <Worn geometry={tube(r, r1, h, sides)} look={look} {...rest} />;
export const Ring = ({ r, thick, look, ...rest }: Placed & { r: number; thick: number; look: Look }) => <Worn geometry={once(`ring ${r} ${thick}`, () => new THREE.TorusGeometry(r, thick, 14, 56))} look={look} {...rest} />;
/** Half a barrel lying along x: a chest's lid. */
export const Lid = ({ length, r, look, ...rest }: Placed & { length: number; r: number; look: Look }) => (
  <Worn geometry={once(`lid ${length} ${r}`, () => new THREE.CylinderGeometry(r, r, length, 24, 1, false, 0, Math.PI).rotateZ(Math.PI / 2))} look={look} {...rest} />
);
