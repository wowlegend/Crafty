// structureColliders.js: what makes a tower, an arch or an outpost building solid.
//
// They are drawn models, not terrain, and were drawn only: a player walked through the cabin's wall and fell through the
// top of an arch. These colliders are the player's (and the hook's, a spell's, an arrow's, a sound's): they stand in their own
// Rapier group, and a query that asks about the GROUND passes LAND_ONLY and does not see them. So rain, loot, chests,
// spawns and a mob's footing keep to the land under a building, and the pick and the block in hand reach past it.
//
// A shrine's stepped plinth stays open: its steps are two metres high, which nobody walks up, and the shrine's trial is
// fought by standing in it.
import { landmarkAt } from './shrines.js';
import { archBoxes, shrineBoxes } from './landmarkShapes.js';
import { chunkOf } from './chunkLayout.js';
import { HUB_FOOT_Y } from './hubLayout.js';
import { HEARTH_BOXES } from './homeAnchor.js';

const STRUCTURE_BIT = 0x8000;
const ALL = 0xffff;
/** Collision groups, Rapier's packing: membership in the high half, what it meets in the low. */
export const STRUCTURE_GROUPS = ((STRUCTURE_BIT << 16) | ALL) >>> 0;
export const LAND_ONLY = ((ALL << 16) | (ALL & ~STRUCTURE_BIT)) >>> 0;

const PLINTH_M = 4;
/** The boxes of a landmark a body meets, [{ x, y, z, hx, hy, hz }] in the world. */
export function solidBoxes(site) {
  const boxes = site.type === 0 ? shrineBoxes(site.surfaceY) : archBoxes(site.surfaceY);
  return boxes
    .filter((b) => !b.glow && (site.type !== 0 || b.position[1] + b.size[1] / 2 > site.surfaceY + PLINTH_M + 0.01))
    .map((b) => ({ x: site.worldX + b.position[0], y: b.position[1], z: site.worldZ + b.position[2], hx: b.size[0] / 2, hy: b.size[1] / 2, hz: b.size[2] / 2 }));
}

/** What stands on the Hearth's pad over a step's height: the lodge, its roof, and the brazier's post and bowl. */
export const HEARTH_SOLIDS = HEARTH_BOXES.filter(({ at, size }) => at[1] + size[1] / 2 > 0.75)
  .map(({ at: [x, y, z], size: [w, h, d] }) => ({ x, y: HUB_FOOT_Y + y, z, hx: w / 2, hy: h / 2, hz: d / 2 }));

const REACH_CHUNKS = 5; // past the hook's reach and a second and a half of the fastest flight

const BODY_M = 1;
/** Whether a body at `p` stands in the box `b`, or nearer to it than `room`, and `over` above or below it. */
export const within = (b, p, room = BODY_M, over = 2) => Math.abs(p.x - b.x) < b.hx + room && Math.abs(p.y - b.y) < b.hy + over && Math.abs(p.z - b.z) < b.hz + room;
const boxCollider = (world, rapier, b) => world.createCollider(
  rapier.ColliderDesc.cuboid(b.hx, b.hy, b.hz).setTranslation(b.x, b.y, b.z).setCollisionGroups(STRUCTURE_GROUPS));

/** Keeps the landmarks round `p` ({ x, y, z }) solid. Cheap to call again from the same chunk. */
export function createLandmarkColliders(world, rapier) {
  const standing = new Map(); // `${cx}_${cz}` -> its colliders
  let here = null;
  const drop = (list) => { for (const c of list) if (world.getCollider(c.handle)) world.removeCollider(c, false); };
  return {
    at(p) {
      const cx = chunkOf(p.x), cz = chunkOf(p.z), key = `${cx}_${cz}`;
      if (key === here) return;
      here = key;
      const keep = new Set();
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
          standing.set(k, boxes.map((b) => boxCollider(world, rapier, b)));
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

/** A new player begins a metre from the lodge's corner: it is shut unless they stand in it. */
const LODGE_ROOM_M = 0.5;
/** Keeps the lodge and the brazier solid, and open while the player is in them: a fall rises beside its lantern, and a lantern
 *  may hang on the lodge's wall. */
export function createHearthColliders(world, rapier) {
  let shut = [];
  return {
    at(p) {
      if (shut.length && HEARTH_SOLIDS.some((b) => within(b, p, 0, 0))) this.clear();
      else if (!shut.length && !HEARTH_SOLIDS.some((b) => within(b, p, LODGE_ROOM_M))) shut = HEARTH_SOLIDS.map((b) => boxCollider(world, rapier, b));
    },
    clear() {
      for (const c of shut) if (world.getCollider(c.handle)) world.removeCollider(c, false);
      shut = [];
    },
  };
}

/** (a, b) -> how far from `a` a tower, an arch or a building stands on the way to `b`, metres, or null: what stops a spell
 *  the land does not (EnhancedMagicSystem.jsx). */
export function makeStructureProbe(world, rapier) {
  const ray = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 });
  const structure = (c) => c.collisionGroups() === STRUCTURE_GROUPS;
  return (a, b) => {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, len = Math.hypot(dx, dy, dz);
    if (!(len > 1e-6)) return null;
    Object.assign(ray.origin, { x: a.x, y: a.y, z: a.z });
    Object.assign(ray.dir, { x: dx / len, y: dy / len, z: dz / len });
    return world.castRay(ray, len, true, rapier.QueryFilterFlags.ONLY_FIXED, undefined, undefined, undefined, structure)?.timeOfImpact ?? null;
  };
}

/** A building's own model as a collider, standing at `pos` (its foot) turned by `rot` about the vertical. */
export function modelCollider(world, rapier, geometry, pos, rot) {
  const p = geometry.getAttribute('position');
  const index = geometry.index ? Uint32Array.from(geometry.index.array) : Uint32Array.from({ length: p.count }, (_, i) => i);
  return world.createCollider(rapier.ColliderDesc.trimesh(new Float32Array(p.array), index)
    .setTranslation(pos[0], pos[1], pos[2])
    .setRotation({ x: 0, y: Math.sin(rot / 2), z: 0, w: Math.cos(rot / 2) })
    .setCollisionGroups(STRUCTURE_GROUPS));
}
