// structureColliders.ts: what makes a tower, an arch or an outpost building solid.
//
// They are drawn models, not terrain, and were drawn only: a player walked through the cabin's wall and fell through the
// top of an arch. These colliders are the player's (and the hook's, an arrow's, a sound's): they stand in their own
// Rapier group, and a query that asks about the GROUND passes LAND_ONLY and does not see them. So rain, loot, chests,
// spawns and a mob's footing keep to the land under a building, and the pick and the block in hand reach past it.
//
// A shrine's stepped plinth stays open: its steps are two metres high, which nobody walks up, and the shrine's trial is
// fought by standing in it.
import { landmarkAt } from './shrines.js';
import { archBoxes, shrineBoxes } from './landmarkShapes.js';
import { chunkOf } from './chunkLayout.ts';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { BufferGeometry } from 'three';
import type { LandmarkType } from './landmarks.ts';
import type { Point } from '../types/place.ts';

/** A box in the world by its middle and its half sizes. */
interface SolidBox extends Point { hx: number; hy: number; hz: number }

const STRUCTURE_BIT = 0x8000;
const ALL = 0xffff;
/** Collision groups, Rapier's packing: membership in the high half, what it meets in the low. */
export const STRUCTURE_GROUPS = ((STRUCTURE_BIT << 16) | ALL) >>> 0;
export const LAND_ONLY = ((ALL << 16) | (ALL & ~STRUCTURE_BIT)) >>> 0;

const PLINTH_M = 4;
/** The boxes of a landmark a body meets, in the world. */
export function solidBoxes(site: { type: LandmarkType; surfaceY: number; worldX: number; worldZ: number }): SolidBox[] {
  const boxes = site.type === 0 ? shrineBoxes(site.surfaceY) : archBoxes(site.surfaceY);
  return boxes
    .filter((b) => !b.glow && (site.type !== 0 || b.position[1] + b.size[1] / 2 > site.surfaceY + PLINTH_M + 0.01))
    .map((b) => ({ x: site.worldX + b.position[0], y: b.position[1], z: site.worldZ + b.position[2], hx: b.size[0] / 2, hy: b.size[1] / 2, hz: b.size[2] / 2 }));
}

const REACH_CHUNKS = 5; // past the hook's reach and a second and a half of the fastest flight

const BODY_M = 1;
const within = (b: SolidBox, p: Point) => Math.abs(p.x - b.x) < b.hx + BODY_M && Math.abs(p.y - b.y) < b.hy + 2 && Math.abs(p.z - b.z) < b.hz + BODY_M;

/** Keeps the landmarks round a player solid. Cheap to call again from the same chunk. */
export function createLandmarkColliders(world: RAPIER.World, rapier: typeof RAPIER) {
  const standing = new Map<string, RAPIER.Collider[]>(); // by `${cx}_${cz}`
  let here: string | null = null;
  const drop = (list: readonly RAPIER.Collider[]) => { for (const c of list) if (world.getCollider(c.handle)) world.removeCollider(c, false); };
  return {
    at(p: Point) {
      const cx = chunkOf(p.x), cz = chunkOf(p.z), key = `${cx}_${cz}`;
      if (key === here) return;
      here = key;
      const keep = new Set<string>();
      for (let i = cx - REACH_CHUNKS; i <= cx + REACH_CHUNKS; i++) {
        for (let j = cz - REACH_CHUNKS; j <= cz + REACH_CHUNKS; j++) {
          const site = landmarkAt(i, j);
          if (!site) continue;
          const k = `${i}_${j}`;
          keep.add(k);
          if (standing.has(k)) continue;
          const boxes = solidBoxes(site);
          // A save, or a friend's call, can stand a player inside the stone: it closes once they are out.
          if (boxes.some((b) => within(b, p))) { here = null; continue; }
          standing.set(k, boxes.map((b) => world.createCollider(
            rapier.ColliderDesc.cuboid(b.hx, b.hy, b.hz).setTranslation(b.x, b.y, b.z).setCollisionGroups(STRUCTURE_GROUPS))));
        }
      }
      for (const [k, list] of standing) if (!keep.has(k)) { drop(list); standing.delete(k); }
    },
    /** The world's seed changed, or it is going away. */
    clear() {
      for (const list of standing.values()) drop(list);
      standing.clear();
      here = null;
    },
    size: () => standing.size,
  };
}

/** A building's own model as a collider, standing at `pos` (its foot) turned by `rot` about the vertical. */
export function modelCollider(world: RAPIER.World, rapier: typeof RAPIER, geometry: BufferGeometry, pos: readonly [x: number, y: number, z: number], rot: number) {
  const p = geometry.getAttribute('position');
  const index = geometry.index ? Uint32Array.from(geometry.index.array) : Uint32Array.from({ length: p.count }, (_, i) => i);
  return world.createCollider(rapier.ColliderDesc.trimesh(new Float32Array(p.array), index)
    .setTranslation(pos[0], pos[1], pos[2])
    .setRotation({ x: 0, y: Math.sin(rot / 2), z: 0, w: Math.cos(rot / 2) })
    .setCollisionGroups(STRUCTURE_GROUPS));
}
