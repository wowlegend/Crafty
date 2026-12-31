// transformCam.ts: the camera of a beast's form. At the roar it pulls back behind the player to show the change; while the form is worn it hangs behind the
// body; and then it comes back to the eye. player/view.ts keeps the time and moves the camera.
import type { Point, Triple } from '../types/place.ts';
import { EYE_HEIGHT_M } from '../combat/swingOrigin.ts';

/** The whole reveal: back, hold, return. */
export const TRANSFORM_CAM_SEC = 1.2;

/** The camera's height over the body's middle as it looks on, the height it looks at, and how far behind it stands, metres. */
const REVEAL_Y = 2.6;
const BODY_Y = 0.6;
const MAX_DIST = 5.6;

const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
const smooth = (t: number) => { const x = clamp01(t); return x * x * (3 - 2 * x); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** How far of the way from the eye to the view from behind the reveal is, 0 to 1, at `progress` of it. */
export function transformCamEnvelope(progress: number): number {
  const p = clamp01(progress);
  if (p < 0.30) return smooth(p / 0.30);
  if (p < 0.75) return 1;
  return 1 - smooth((p - 0.75) / 0.25);
}

/** The reveal's camera: `forward` is the way the player faced as it began, so the mouse does not shake it. At 0 it is the eye exactly. */
export function transformCamPose(playerPos: Triple, forward: Triple, progress: number): { position: Triple; lookAt: Triple } {
  const f = transformCamEnvelope(progress);
  const [px, py, pz] = playerPos;
  const fx = forward[0], fz = forward[2];
  const fpvPos = [px, py + EYE_HEIGHT_M, pz];
  const fpvLook = [px + fx, py + EYE_HEIGHT_M, pz + fz];
  const tpvPos = [px - fx * MAX_DIST, py + REVEAL_Y, pz - fz * MAX_DIST];
  const tpvLook = [px, py + BODY_Y, pz];
  return {
    position: [lerp(fpvPos[0], tpvPos[0], f), lerp(fpvPos[1], tpvPos[1], f), lerp(fpvPos[2], tpvPos[2], f)],
    lookAt: [lerp(fpvLook[0], tpvLook[0], f), lerp(fpvLook[1], tpvLook[1], f), lerp(fpvLook[2], tpvLook[2], f)],
  };
}

// Held: a boom behind the body, along the camera's own yaw and pitch, so the crosshair points where the player looks. It is as long as the reveal's own
// distance from what it looks at, so that one passes into the other.

/** The share of the reveal at which it is all the way back, and the held view takes over. */
export const REVEAL_TOP = 0.30;
export const BOOM_DIST_M = Math.hypot(MAX_DIST, REVEAL_Y - BODY_Y);
/** The aim point over the body's centre, metres: the reveal's look-at height. */
export const BOOM_AIM_Y = BODY_Y;
/** How far from rock these cameras stop, metres: the radius of the ball they sweep. The near plane's corners are about 0.15 m off. */
export const BOOM_WALL_GAP_M = 0.25;
/** From the held view back to the eye, seconds. */
export const RETURN_SEC = 0.3;

/** The transform camera: `t` seconds into its reveal, `back` seconds into its return, `fwd` the way the player faced as it
 *  began. A missing phase reads as 'reveal'. */
export interface TransformCam { active: boolean; t: number; fwd: Triple; phase?: 'reveal' | 'held' | 'return'; back?: number }

/** One frame of its phases, written on `tc`. While `holding` (a form is charging or worn) the reveal stops at its top, and the held view lasts. A charge let
 *  go early plays the reveal's own return. */
export function advanceTransformCam(tc: TransformCam, dt: number, holding: boolean): TransformCam {
  if (!tc.active) return tc;
  const phase = tc.phase || 'reveal';
  if (phase === 'held') {
    if (!holding) { tc.phase = 'return'; tc.back = 0; }
    return tc;
  }
  if (phase === 'return') {
    tc.back = (tc.back || 0) + dt;
    if (tc.back >= RETURN_SEC) { tc.active = false; tc.phase = 'reveal'; tc.back = 0; }
    return tc;
  }
  const top = REVEAL_TOP * TRANSFORM_CAM_SEC;
  const before = tc.t;
  tc.t += dt;
  if (holding && before <= top && tc.t >= top) {
    tc.t = top;
    tc.phase = 'held';
  } else if (tc.t >= TRANSFORM_CAM_SEC) {
    tc.active = false;
  }
  return tc;
}

/** How far out the held view is, 1 while held and falling to 0 on the way back; null in the reveal. */
export function heldBlend(tc: TransformCam): number | null {
  if (!tc.active) return null;
  if (tc.phase === 'held') return 1;
  if (tc.phase === 'return') return 1 - smooth((tc.back || 0) / RETURN_SEC);
  return null;
}

/** Into `out`, the held camera's place, `f` of the way from the eye to the boom's end: back along the view `dir` from `aim`, short of `wallAt`, where a ray that
 *  way met something. */
export function heldPose<P extends Point>(eye: Point, aim: Point, dir: Point, f: number, wallAt: number | null | undefined, out: P): P {
  const room = wallAt == null ? BOOM_DIST_M : Math.max(0, Math.min(BOOM_DIST_M, wallAt - BOOM_WALL_GAP_M));
  const k = clamp01(f);
  out.x = lerp(eye.x, aim.x - dir.x * room, k);
  out.y = lerp(eye.y, aim.y - dir.y * room, k);
  out.z = lerp(eye.z, aim.z - dir.z * room, k);
  return out;
}

/** Into `out`, the reveal's place, drawn in toward the eye to `room` metres: as far as a ball swept from there gets. In a tunnel the place itself is inside
 *  the rock. */
export function revealPullIn<P extends Point>(eye: Point, pose: Triple, room: number | null | undefined, out: P): P {
  const dx = pose[0] - eye.x, dy = pose[1] - eye.y, dz = pose[2] - eye.z;
  const len = Math.hypot(dx, dy, dz);
  const k = room == null || len === 0 ? 1 : clamp01(Math.max(0, room) / len);
  out.x = eye.x + dx * k;
  out.y = eye.y + dy * k;
  out.z = eye.z + dz * k;
  return out;
}

/** Into `out`, where the camera's ball starts its sweep: `from`, lowered so that the ball is inside the body, which is clear of rock. Started over a low
 *  form's head it would be in the ceiling, and the camera would fall into the body. `top`: how far the body reaches over its middle. */
export function sweepStart<P extends Point>(from: Point, centreY: number, top: number, out: P): P {
  out.x = from.x;
  out.y = Math.min(from.y, centreY + top - BOOM_WALL_GAP_M);
  out.z = from.z;
  return out;
}
