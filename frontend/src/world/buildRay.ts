// buildRay.ts — the build ray: the one per-click ray the verb router and the executors read (Terrain.jsx hands it to
// GameMethods.castBuildRay), and the nearest-hit query it and the target outline share.
//
// A RAY MUST SEE A CELL PLACED SINCE THE LAST STEP. Rapier answers world.castRay from a broad-phase BVH that only a world
// step updates (rapier3d-compat 0.19.2), so a placed cell's cuboid and a rebuilt chunk's trimesh are missed by every ray
// until the next step (world/placedCellColliders.ts lists them as `unindexed`). Two clicks between one pair of frames
// aimed the second through the first click's new cell, at the ground behind it. So the query also casts against each of
// those colliders by itself (Collider.castRayAndGetNormal reads the shape, not the BVH) and takes the nearer hit.
// Lives here, not in Terrain.jsx, so a unit drives it with no terrain worker (tests/gates/build-ray-unindexed-gates.test.js).
// Terrain.jsx's own wiring, the click's ray and the target outline each handing it placedCells.unindexed(), is driven in
// the mounted world with the worker stood in for (tests/gates/verb-ledger-gates.test.jsx).
//
// Cost: one pairwise ray cast per unindexed collider, on a frame that has any (a placement or a chunk landing makes one);
// none otherwise.
import { grownColliders, saplingOnRay, type Standing } from './chop.ts';
import { oreBeside, oreOnRay, type OreSpot } from './caves/strike.ts';
import { LAND_ONLY } from './structureColliders.ts';
import { movesAbout } from '../game/movingGround.ts';
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { Point } from '../types/place.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { chestHasItems } from '../game/chestState.ts';
import { mineTarget, placeTarget } from './buildTarget.ts';

const BUILD_REACH = 8.0;
const _look = new THREE.Vector3();

/** What a ray met; `collider` when the world's query found it. */
interface RayMet { timeOfImpact: number; normal: Point; collider?: RAPIER.Collider }

/**
 * The nearest solid hit along `ray` within `maxToi`: the world's query (the BVH), or a collider made since the last step,
 * whichever is nearer.
 *   flags, excludeBody, filter  the world query's filterFlags, filterExcludeRigidBody and filterPredicate
 *   unindexed                   the colliders made since the last world step (world/placedCellColliders.ts), or undefined
 *   groups                      the query's collision groups: LAND_ONLY reaches past buildings and towers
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

/** The ore an arm's length from `at`, where a look along `way` met bare rock: what a blow on `cell` lands on. A block that somebody set down, or what grows, is what they mean. */
export const oreMeant = (cell: Point, at: Point, way: Point, met?: RAPIER.Collider) =>
  (met && !grownColliders.has(met.handle) && !((useGameStore.getState().worldBlocks.get(`${cell.x}_${cell.y}_${cell.z}`) ?? 0) > 0) ? oreBeside(at, way) : null);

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
  /** The sapling it met, which is no obstacle to a body (world/chop.ts saplingOnRay). */
  sapling: Standing | null;
  /** The cell a right click fills. */
  placeCell: Point;
  chestTargeted: boolean;
  /** Whether that chest still holds anything. The router refuses a left-click MINE on a loaded chest (mine() deletes the
   *  chest and drops nothing), but lets you remove an empty one you placed: so the guard needs the contents. */
  chestHasItems: boolean;
}

/**
 * The single per-click build ray from the camera, or null on no hit.
 * NOTE (preserved quirk): multiplyScalar MUTATES `direction` to dir * toi, and the delete and place fallback offsets use
 * that scaled vector.
 *   unindexed  the colliders made since the last world step (world/placedCellColliders.ts unindexed())
 */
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
  const far = hit?.timeOfImpact ?? BUILD_REACH, young = saplingOnRay(rayStart, direction, far);
  // Along the wall of a wide hall there is ore on the way and no rock behind it in reach.
  const met = oreAhead(rayStart, direction, far);
  if (!young && (hit ? movesAbout(hit.collider) : !met)) return null; // no cell stands in a ship's deck or a giant's shell: it moves on
  const ore = met && !(young && young.toi < met.toi) ? met : null, sapling = ore ? null : young;

  // This rapier build exposes `timeOfImpact`; the legacy `hit.toi` is undefined at runtime and gave NaN coordinates.
  const toi = ore?.toi ?? sapling?.toi ?? far, flat = Math.hypot(direction.x, direction.z) || 1;
  const normal: Point | null = sapling ? { x: -direction.x / flat, y: 0, z: -direction.z / flat } : hit ? hit.normal ?? null : { x: ore!.ore.nx, y: ore!.ore.ny, z: ore!.ore.nz };
  const hitPoint = rayStart.clone().add(direction.multiplyScalar(toi));

  const store = useGameStore.getState();
  const dug = ore || sapling ? null : mineTarget(hitPoint, direction, store, normal);
  const beside = dug && oreMeant(dug, hitPoint, camera.getWorldDirection(_look), hit?.collider);
  const { x: targetedX, y: targetedY, z: targetedZ } = ore?.ore.cell ?? beside?.cell ?? dug ?? mineTarget(hitPoint, direction, store, normal);
  const targetCoords = `${targetedX}_${targetedY}_${targetedZ}`;
  const placeCell = placeTarget(hitPoint, normal, direction, store.worldBlocks);

  return {
    toi,
    normal: normal && { x: normal.x, y: normal.y, z: normal.z },
    direction,
    hitPoint,
    targetedX,
    targetedY,
    targetedZ,
    targetCoords,
    onGrown: !ore && !sapling && !!hit?.collider && grownColliders.has(hit.collider.handle),
    ore: ore?.ore ?? beside,
    sapling: sapling?.tree ?? null,
    placeCell,
    chestTargeted: !!(store.chests && store.chests.has(targetCoords)),
    chestHasItems: chestHasItems(store.chests && store.chests.get(targetCoords)),
  };
}
