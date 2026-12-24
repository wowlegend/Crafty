// buildRay.ts: the build ray: the one ray a click casts, and the nearest-hit query it shares with the target outline.
//
// A ray must see a cell placed since the last step. Rapier answers world.castRay from a tree that only a step updates, so a placed cell's
// cuboid and a rebuilt chunk's mesh are missed until then (placedCellColliders.ts lists them as `unindexed`), and the second of two quick
// clicks would aim through the first one's new cell. So those colliders are asked each by itself, and the nearer hit wins.
import { grownColliders } from './chop.ts';
import { oreOnRay, type OreSpot } from './caves/strike.ts';
import { LAND_ONLY } from './structureColliders.ts';
import { movesAbout } from '../game/movingGround.ts';
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { Point } from '../types/place.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { chestHasItems } from '../game/chestState.ts';
import { mineTarget, placeTarget } from './buildTarget.ts';

const BUILD_REACH = 8.0;

/** What a ray met; `collider` when the world's query found it. */
interface RayMet { timeOfImpact: number; normal: Point; collider?: RAPIER.Collider }

/**
 * The nearest solid hit along `ray` within `maxToi`: the world's, or that of a collider made since the last step (`unindexed`).
 * `flags`, `excludeBody` and `filter` are the world query's own; `groups` LAND_ONLY reaches past buildings and towers.
 */
export function castRayNearest(
  world: RAPIER.World, ray: RAPIER.Ray, maxToi: number, flags?: RAPIER.QueryFilterFlags, excludeBody?: RAPIER.RigidBody | null,
  filter?: (collider: RAPIER.Collider) => boolean, unindexed?: Iterable<RAPIER.Collider> | null, groups?: number,
): RayMet | null {
  let best: RayMet | null = world.castRayAndGetNormal(ray, maxToi, true, flags, groups, undefined, excludeBody ?? undefined, filter);
  if (!unindexed) return best;
  for (const c of unindexed) {
    // A collider removed since it was listed (a chunk re-meshed twice between steps) has no shape left to cast against.
    if (!c.isValid() || (filter && !filter(c))) continue;
    const h = c.castRayAndGetNormal(ray, best ? best.timeOfImpact : maxToi, true);
    if (h && (!best || h.timeOfImpact < best.timeOfImpact)) best = h;
  }
  return best;
}

/** The ore a ray that meets the ground at `toi` meets first: it stands out of the wall, and has no collider of its own. */
export const oreAhead = (from: Point, way: Point, toi: number) => oreOnRay(from, way, Math.min(BUILD_REACH, toi + 0.35));

/** The player's own body is never in the way of their ray. */
function excludingPlayer(playerHandle: number | undefined) {
  return (collider: RAPIER.Collider) => {
    if (playerHandle === undefined) return true;
    const parent = collider.parent();
    return !parent || parent.handle !== playerHandle;
  };
}

/** What the build ray met: what the router asks (toi, chestTargeted) and what the executors do. */
export interface BuildRayHit {
  toi: number;
  normal: Point | null;
  /** Scaled by `toi`: see castBuildRay. */
  direction: THREE.Vector3;
  hitPoint: THREE.Vector3;
  /** The cell a left click mines, and its `x_y_z`. */
  targetedX: number;
  targetedY: number;
  targetedZ: number;
  targetCoords: string;
  /** It met what grows (world/chop.ts), not the ground or a build. */
  onGrown: boolean;
  /** The ore it met, which stands out of the wall behind it (world/caves/strike.ts). */
  ore: OreSpot | null;
  /** The cell a right click fills. */
  placeCell: Point;
  chestTargeted: boolean;
  /** Whether that chest still holds anything. The router refuses a left-click MINE on a loaded chest (mine() deletes the
   *  chest and drops nothing), but lets you remove an empty one you placed: so the guard needs the contents. */
  chestHasItems: boolean;
}

/** The one ray a click casts from the camera, or null on no hit. It scales `direction` by the hit's distance, and the mining and placing
 *  fallbacks use that scaled vector. */
export function castBuildRay(world: RAPIER.World, rapier: typeof RAPIER, camera: THREE.Camera, unindexed?: Iterable<RAPIER.Collider> | null): BuildRayHit | null {
  const playerRigidBody = useGameStore.getState().playerRigidBodyRef?.current;

  const direction = new THREE.Vector3();
  camera.getWorldDirection(direction);
  const rayStart = camera.position.clone();

  const ray = new rapier.Ray(
    { x: rayStart.x, y: rayStart.y, z: rayStart.z },
    { x: direction.x, y: direction.y, z: direction.z }
  );

  const hit = castRayNearest(world, ray, BUILD_REACH, rapier.QueryFilterFlags.EXCLUDE_DYNAMIC, playerRigidBody, excludingPlayer(playerRigidBody?.handle), unindexed, LAND_ONLY);
  if (!hit || movesAbout(hit.collider)) return null; // no cell stands in a ship's deck or a giant's shell: it moves on
  const met = oreAhead(rayStart, direction, hit.timeOfImpact);

  // This rapier build exposes `timeOfImpact`; the legacy `hit.toi` is undefined at runtime and gave NaN coordinates.
  const toi = met?.toi ?? hit.timeOfImpact;
  const hitPoint = rayStart.clone().add(direction.multiplyScalar(toi));

  const store = useGameStore.getState();
  const { x: targetedX, y: targetedY, z: targetedZ } = met?.ore.cell ?? mineTarget(hitPoint, direction, store, hit.normal);
  const targetCoords = `${targetedX}_${targetedY}_${targetedZ}`;
  const placeCell = placeTarget(hitPoint, hit.normal, direction, store.worldBlocks);

  return {
    toi,
    normal: hit.normal ? { x: hit.normal.x, y: hit.normal.y, z: hit.normal.z } : null,
    direction,
    hitPoint,
    targetedX,
    targetedY,
    targetedZ,
    targetCoords,
    onGrown: !met && !!hit.collider && grownColliders.has(hit.collider.handle),
    ore: met?.ore ?? null,
    placeCell,
    chestTargeted: !!(store.chests && store.chests.has(targetCoords)),
    chestHasItems: chestHasItems(store.chests && store.chests.get(targetCoords)),
  };
}
