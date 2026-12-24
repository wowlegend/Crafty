// probe.ts: what the player's frame asks of the physics world.
import type Rapier from '@dimforge/rapier3d-compat';
import { BOOM_WALL_GAP_M } from '../game/transformCam.ts';
import { GameMethods } from '../GameMethods.ts';
import { WEBGPU } from '../render/rendererBackend.ts';
import { grownColliders } from '../world/chop.ts';
import { openWaterFace } from '../world/openWater.ts';
import { opensForLens } from '../world/structureColliders.ts';
import type { Point } from '../types/place.ts';
import type { Self } from './self.ts';

export type Sees = (collider: Rapier.Collider) => boolean;

const UPRIGHT = { x: 0, y: 0, z: 0, w: 1 };
const STILL = { x: 0, y: 0, z: 0 };
export const UP: Readonly<Point> = Object.freeze({ x: 0, y: 1, z: 0 });
/** The ball the third-person cameras sweep for rock, made on first use (Rapier's classes exist once its module loads). */
let camBall: Rapier.Ball | null = null;

/** Colliders made since the last world step (a placed cell, a rebuilt chunk), which no query of the world finds yet. */
export const unindexed = () => GameMethods.placedCells?.unindexed();

/**
 * How far a ball of BOOM_WALL_GAP_M goes from `from` along the unit `dir`, up to `len` metres, before it meets rock,
 * or null for none: a camera placed there stands that far from rock every way, so a glancing wall cannot slip inside the
 * near plane as a ray's hit could. Dynamic bodies and the player's own are not rock. stopAtPenetration false: a start
 * already within the clearance of a wall the sweep moves away from does not stop it.
 */
export function sweepCamera({ world, rapier, body, others }: Self, from: Point, dir: Point, len: number, met = others): number | null {
  const ball = camBall ??= new rapier.Ball(BOOM_WALL_GAP_M);
  const hit = world.castShape(from, UPRIGHT, dir, ball, 0, len, false, rapier.QueryFilterFlags.EXCLUDE_DYNAMIC,
    undefined, undefined, body.current ?? undefined, met);
  let toi = hit ? hit.time_of_impact : null;
  for (const other of unindexed() ?? []) {
    if (!other.isValid()) continue;
    const u = other.castShape(STILL, ball, from, UPRIGHT, dir, 0, len, false);
    if (u && (toi === null || u.time_of_impact < toi)) toi = u.time_of_impact;
  }
  return toi;
}

/** What is built in the village, the old stones, and what grows or lies on the land: these stop a body, and open before the lens behind the hero (render/seeThroughNode.ts). WebGL's own do not open, so its lens stays out of them. */
const opens: Sees = (c) => WEBGPU && (opensForLens(c) || grownColliders.has(c.handle));
/** And what that lens keeps out of: the land, what players build, a mission's rooms. */
export const lensStops: Sees = (c) => !opens(c);
/** Whether something that opens before the lens stands within `r` metres of the way from `from` along `dir`. */
export function veiled({ world, rapier }: Self, from: Point, dir: Point, len: number, r: number): boolean {
  veilBall ??= new rapier.Ball(1);
  veilBall.radius = r;
  return !!world.castShape(from, UPRIGHT, dir, veilBall, 0, len, true, rapier.QueryFilterFlags.EXCLUDE_DYNAMIC, undefined, undefined, undefined, opens);
}
let veilBall: Rapier.Ball | null = null;

/** Whether rock stands over `p` within `up` metres. A hull overhead (the ship's, a kinematic body) is no roof: the sea is under it. */
const roofed = ({ world, rapier, body, others }: Self, p: Point, up: number) =>
  !!world.castRay(new rapier.Ray(p, UP), up, true, rapier.QueryFilterFlags.ONLY_FIXED, undefined, undefined, body.current ?? undefined, others);
/** The height of the sea's or a river's face in the column at `at`, where no rock roofs it; null for none. */
export const openWaterAt = (p: Self, at: Point) => openWaterFace(at.x, at.y, at.z, (up) => roofed(p, at, up));
/** The height of any water there: a mission room's, or else the open water's. */
export const waterAt = (p: Self, at: Point) => GameMethods.mission?.waterFace(at.x, at.y, at.z) ?? openWaterAt(p, at);

/** How far something thrown along `dir` flies, up to `reach`, before it meets a wall. */
export function wallAhead({ world, rapier, body: { current: body } }: Self, dir: Point, reach: number): number {
  if (!body) return reach;
  const o = body.translation();
  const hit = world.castRay(new rapier.Ray({ x: o.x, y: o.y + 0.4, z: o.z }, dir), reach, true, rapier.QueryFilterFlags.EXCLUDE_DYNAMIC, undefined, undefined, body);
  return hit ? Math.max(1, hit.timeOfImpact - 0.4) : reach;
}
