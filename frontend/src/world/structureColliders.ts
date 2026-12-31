// structureColliders.ts: what makes a landmark or a house of the village solid. They are drawn models, not terrain, and stand in a Rapier group of their own:
// the player, the hook, spells, arrows and sound meet them, and a query that asks about the ground passes LAND_ONLY and does not. So rain, loot, chests,
// spawns and a mob's footing keep to the land under a building, and the pick and the block in hand reach past it.
import type RAPIER from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3, type BufferGeometry } from 'three';
import type { Point, Triple } from '../types/place.ts';
import { shells, structures } from '../game/kinematicMove.ts';

const STRUCTURE_BIT = 0x8000;
const ALL = 0xffff;
/** Collision groups, Rapier's packing: membership in the high half, what it meets in the low. */
const STRUCTURE_GROUPS = ((STRUCTURE_BIT << 16) | ALL) >>> 0;
/** A creature's body to walk on: no pick or block is for it, and a spell asks the creature, not makeStructureProbe. */
export const CREATURE_GROUPS = ((STRUCTURE_BIT << 16) | (ALL - 1)) >>> 0;
export const LAND_ONLY = ((ALL << 16) | (ALL & ~STRUCTURE_BIT)) >>> 0;
/** What is made of timber, and who is flesh: a blade that meets them strikes no spark (fight/scrape.ts). A body says so in its userData. */
export const TIMBER = { made: 'wood' } as const, FLESH = { made: 'flesh' } as const;
const timbered = new WeakSet<RAPIER.Collider>();
/** The village and the old stones: what is drawn of them opens before the lens behind the hero (render/seeThroughNode.ts opens), so the lens may go through. */
export const opensForLens = (c: RAPIER.Collider) => structures.has(c) && !hills.has(c);
/** Whether it is one of those, opening or not. */
export const isBuilt = (c: RAPIER.Collider) => structures.has(c);
/** What is as thick as a hill and hollow within, a warm spring's terraces: the lens keeps out of it, as out of the land. */
const hills = new WeakSet<RAPIER.Collider>();
export const madeOf = (c: RAPIER.Collider) => (timbered.has(c) ? 'wood' : (c.parent()?.userData as { made?: 'wood' | 'flesh' } | undefined)?.made ?? null);

const turned = (rot: number) => ({ x: 0, y: Math.sin(rot / 2), z: 0, w: Math.cos(rot / 2) });

/** A model's own shape as a collider, standing at `pos` (its foot) turned by `rot` about the vertical. `made`: 'hill', what the lens stays out of. */
export function modelCollider(world: RAPIER.World, rapier: typeof RAPIER, geometry: BufferGeometry, pos: Triple, rot: number, made: 'stone' | 'wood' | 'hill' = 'stone') {
  const p = geometry.getAttribute('position');
  const index = geometry.index ? Uint32Array.from(geometry.index.array) : Uint32Array.from({ length: p.count }, (_, i) => i);
  const c = world.createCollider(rapier.ColliderDesc.trimesh(new Float32Array(p.array), index)
    .setTranslation(pos[0], pos[1], pos[2]).setRotation(turned(rot)).setCollisionGroups(STRUCTURE_GROUPS));
  structures.add(c);
  if (made === 'wood') timbered.add(c);
  if (made === 'hill') hills.add(c);
  return c;
}

/** The village's roofs (render/villageGeometry.ts villageRoofs), in the world's own metres. */
export function roofCollider(world: RAPIER.World, rapier: typeof RAPIER, geometry: BufferGeometry) {
  const c = modelCollider(world, rapier, geometry, [0, 0, 0], 0, 'wood');
  geometry.computeBoundingBox();
  shells.set(c, geometry.boundingBox!.min.y);
  return c;
}

/** A wall as a box (render/villageGeometry.ts villageWalls): its middle, how it is turned and its half sizes. */
export interface Wall { p: Point; q: Quaternion; half: Triple }
export function wallCollider(world: RAPIER.World, rapier: typeof RAPIER, w: Wall) {
  const c = world.createCollider(rapier.ColliderDesc.cuboid(...w.half).setTranslation(w.p.x, w.p.y, w.p.z).setRotation(w.q).setCollisionGroups(STRUCTURE_GROUPS));
  structures.add(c);
  timbered.add(c);
  return c;
}

const UP = new Vector3(0, 1, 0), along = new Vector3(), lean = new Quaternion();
/** A round post of timber from `a` to `b`: the trunk of a tree that is drawn by itself (sea/palm.ts). */
export function postCollider(world: RAPIER.World, rapier: typeof RAPIER, a: Point, b: Point, r: number) {
  along.set(b.x - a.x, b.y - a.y, b.z - a.z);
  const len = along.length();
  const c = world.createCollider(rapier.ColliderDesc.capsule(len / 2, r).setTranslation((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2)
    .setRotation(lean.setFromUnitVectors(UP, along.normalize())).setCollisionGroups(STRUCTURE_GROUPS));
  structures.add(c);
  timbered.add(c);
  return c;
}

const BODY_M = 0.5;
/** Whether a body at `p` stands in the wall `w`: a save, or a friend's call, can stand a player there, and it closes once
 *  they are out. */
export function inWall(w: Wall, p: Point) {
  const c = 1 - 2 * w.q.y * w.q.y, s = 2 * w.q.y * w.q.w; // walls turn about the vertical alone
  const dx = p.x - w.p.x, dz = p.z - w.p.z;
  return Math.abs(dx * c - dz * s) < w.half[0] + BODY_M && Math.abs(p.y - w.p.y) < w.half[1] + 1.5 && Math.abs(dx * s + dz * c) < w.half[2] + BODY_M;
}

/** Whether a body at `p` stands inside the stone of a closed model standing at `pos`, turned by `rot`: what lies over it
 *  has been entered more often than left. */
export function inStone(geometry: BufferGeometry, pos: Triple, rot: number, p: Point) {
  const c = Math.cos(rot), s = Math.sin(rot), dx = p.x - pos[0], dz = p.z - pos[2];
  const x = dx * c - dz * s, z = dx * s + dz * c, y = p.y - pos[1];
  const a = geometry.getAttribute('position').array, ix = geometry.index?.array;
  if (!ix) return false; // every model has one
  let over = 0;
  for (let t = 0; t < ix.length; t += 3) {
    const i = ix[t] * 3, j = ix[t + 1] * 3, k = ix[t + 2] * 3;
    const ux = a[j] - a[i], uz = a[j + 2] - a[i + 2], vx = a[k] - a[i], vz = a[k + 2] - a[i + 2];
    const area = uz * vx - ux * vz; // twice the area seen from above, positive for a top
    if (Math.abs(area) < 1e-9) continue;
    const px = x - a[i], pz = z - a[i + 2];
    const u = (pz * vx - px * vz) / area, v = (uz * px - ux * pz) / area;
    if (u < 0 || v < 0 || u + v > 1) continue;
    if (a[i + 1] + (a[j + 1] - a[i + 1]) * u + (a[k + 1] - a[i + 1]) * v > y) over += Math.sign(area);
  }
  return over > 0;
}

/** What of a body is asked about, metres off its eye: its middle and its sides, from the knee up. */
const ROUND_EYE: readonly Triple[] = [0.15, -0.5, -1.15].flatMap((y) => [[0, y, 0] as const, ...Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 4) * 0.5, y, Math.sin((i * Math.PI) / 4) * 0.5] as const)]);
/** Whether any of a body whose eye is at `eye` stands in it, or against it. A stone that closed as soon as the eye was out shut the rest of the hero in. */
export const bodyInStone = (geometry: BufferGeometry, pos: Triple, rot: number, eye: Point) =>
  ROUND_EYE.some(([x, y, z]) => inStone(geometry, pos, rot, { x: eye.x + x, y: eye.y + y, z: eye.z + z }));

/** The ground columns whose middle stands inside one of `walls` between the heights `foot` and `top`, [[x, z]]: what a
 *  monster walks round (world/groundIndex.ts setWalls). */
export function wallColumns(walls: readonly Wall[], foot: number, top: number): [number, number][] {
  const out = new Map<string, [number, number]>();
  for (const { p, q, half } of walls) {
    if (p.y - half[1] > foot || p.y + half[1] < top) continue;
    const c = 1 - 2 * q.y * q.y, s = 2 * q.y * q.w, reach = Math.hypot(half[0], half[2]);
    for (let x = Math.floor(p.x - reach); x <= p.x + reach; x++) for (let z = Math.floor(p.z - reach); z <= p.z + reach; z++) {
      const dx = x + 0.5 - p.x, dz = z + 0.5 - p.z;
      if (Math.abs(dx * c - dz * s) < half[0] && Math.abs(dx * s + dz * c) < half[2]) out.set(`${x} ${z}`, [x, z]);
    }
  }
  return [...out.values()];
}

/** (a, b) -> how far from `a` a landmark or a house stands on the way to `b`, metres, or null: what stops a spell
 *  the land does not (powers/spells.ts). */
export function makeStructureProbe(world: RAPIER.World, rapier: typeof RAPIER) {
  const ray = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 });
  const structure = (c: RAPIER.Collider) => c.collisionGroups() === STRUCTURE_GROUPS;
  return (a: Point, b: Point): number | null => {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, len = Math.hypot(dx, dy, dz);
    if (!(len > 1e-6)) return null;
    Object.assign(ray.origin, { x: a.x, y: a.y, z: a.z });
    Object.assign(ray.dir, { x: dx / len, y: dy / len, z: dz / len });
    return world.castRay(ray, len, true, rapier.QueryFilterFlags.ONLY_FIXED, undefined, undefined, undefined, structure)?.timeOfImpact ?? null;
  };
}
