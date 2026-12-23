/**
 * transformCam.ts — S2-B1-M7a: the WILDHEART third-person TRANSFORM-CAM (pure).
 *
 * The hybrid beachhead (Kevin 2026-06-07): on roar, a ~1.2s third-person camera pulls back behind the
 * player to SHOW the beast morph (the clip-worthy reveal), then returns to first-person. This module is
 * the PURE geometry+timing of that move — player/view.ts owns the ref-timer + applies the pose to the live
 * camera (Game-Loop-Isolation). It BLENDS the FPV pose (f=0 identity — head, looking forward) toward a
 * third-person pose (f=1 — behind+above, looking at mid-body) by an envelope, so f=0 is byte-identical
 * to the existing first-person camera and there is no degenerate camera==lookAt frame.
 *
 * All numbers are Kevin-tunable (the in-world dial is M7d). FPV combat aim/hit-reg is untouched — this
 * is a transient camera OVERRIDE during the roar window only.
 */
import type { Point, Triple } from '../types/place.ts';
import { EYE_HEIGHT_M } from '../combat/swingOrigin.ts';

export const TRANSFORM_CAM_SEC = 1.2;  // total window: anticipation pull-back -> reveal hold -> return

// The f=0 pose is the first-person follow's own eye (player/view.ts: body + EYE_HEIGHT_M), so the window opens and
// closes where the view already is.
const REVEAL_Y = 2.6;   // third-person camera height over the rigidbody translation at the reveal hold
const BODY_Y = 0.6;     // third-person look-at height (mid-body)
const MAX_DIST = 5.6;   // how far behind the player the third-person camera sits

const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
const smooth = (t: number) => { const x = clamp01(t); return x * x * (3 - 2 * x); }; // smoothstep
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * The blend factor f in [0,1] over the window:
 *   pull BACK (0 -> 1) during [0, 0.30], HOLD the reveal (=1) during [0.30, 0.75], RETURN (1 -> 0)
 *   during [0.75, 1]. f=0 means full FPV, f=1 means full third-person.
 */
export function transformCamEnvelope(progress: number): number {
  const p = clamp01(progress);
  if (p < 0.30) return smooth(p / 0.30);
  if (p < 0.75) return 1;
  return 1 - smooth((p - 0.75) / 0.25);
}

/**
 * `playerPos` = the rigidbody translation [x,y,z]; `forward` = a horizontal facing unit vector [fx, fy, fz]
 * (fy ignored — captured at roar-start so the reveal is a stable behind-shot, not mouse-jittered).
 * Blends FPV (f=0) -> third-person (f=1) by the envelope. f=0 returns EXACTLY the FPV head pose.
 */
export function transformCamPose(playerPos: Triple, forward: Triple, progress: number): { position: Triple; lookAt: Triple } {
  const f = transformCamEnvelope(progress);
  const [px, py, pz] = playerPos;
  const fx = forward[0], fz = forward[2];
  // FPV pose (f=0): at the eye, looking forward.
  const fpvPos = [px, py + EYE_HEIGHT_M, pz];
  const fpvLook = [px + fx, py + EYE_HEIGHT_M, pz + fz];
  // Third-person pose (f=1): behind (-forward * MAX_DIST) and above, looking at mid-body.
  const tpvPos = [px - fx * MAX_DIST, py + REVEAL_Y, pz - fz * MAX_DIST];
  const tpvLook = [px, py + BODY_Y, pz];
  return {
    position: [lerp(fpvPos[0], tpvPos[0], f), lerp(fpvPos[1], tpvPos[1], f), lerp(fpvPos[2], tpvPos[2], f)],
    lookAt: [lerp(fpvLook[0], tpvLook[0], f), lerp(fpvLook[1], tpvLook[1], f), lerp(fpvLook[2], tpvLook[2], f)],
  };
}

// THE HELD VIEW (W3-A B1). A beast form is played in third person: once the reveal has pulled back (the envelope's
// top), the camera holds a boom behind the body until the form ends, then comes back to the eye in RETURN_SEC. The boom
// carries the camera's own yaw and pitch (mouse look keeps working; no lookAt), so the crosshair still points where the
// player looks, and it hangs from the anchor's interpolated world point rather than the stepped body, so the avatar
// holds still in frame. Its length is the reveal's own distance from its look-at point, so the hand-over is seamless.

/** Where the reveal hands over to the held view: the envelope's top, as a fraction of the window. */
export const REVEAL_TOP = 0.30;
/** The held view's boom, metres from the aim point: the reveal's own pose's distance from its look-at point. */
export const BOOM_DIST_M = Math.hypot(MAX_DIST, REVEAL_Y - BODY_Y);
/** The aim point over the body's centre, metres: the reveal's look-at height. */
export const BOOM_AIM_Y = BODY_Y;
/** How far from rock the third-person cameras stop, metres: the radius of the ball both sweep, so it is measured every
 *  way and not only along the line, and a glancing wall cannot slip inside the near plane's corners (0.1 m near,
 *  about 0.15 m to a corner). */
export const BOOM_WALL_GAP_M = 0.25;
/** From the held view back to the eye, seconds. */
export const RETURN_SEC = 0.3;

/** The transform camera: `t` seconds into its reveal, `back` seconds into its return, `fwd` the way the player faced as it
 *  began. A missing phase reads as 'reveal'. */
export interface TransformCam { active: boolean; t: number; fwd: Triple; phase?: 'reveal' | 'held' | 'return'; back?: number }

/**
 * One frame of the transform camera's phases, written on `tc`; `holding` is whether a form is
 * charging or worn. The reveal runs as before; reaching its top while holding, it holds; the held view lasts while
 * holding and then returns over RETURN_SEC. A reveal that is not holding at its top (a charge released early) plays its
 * own return, as before.
 */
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

/** The held view's blend toward the eye, 1 while held and falling to 0 over the return; null in the reveal. */
export function heldBlend(tc: TransformCam): number | null {
  if (!tc.active) return null;
  if (tc.phase === 'held') return 1;
  if (tc.phase === 'return') return 1 - smooth((tc.back || 0) / RETURN_SEC);
  return null;
}

/**
 * Into `out`, the camera's place in the held view, blended toward the eye by f
 * (f = 1 the boom, f = 0 exactly `eye`). The boom stands BOOM_DIST_M back along the view direction `dir` (a unit
 * vector, the camera's own facing) from `aim`, pulled in to BOOM_WALL_GAP_M short of `wallAt` (the distance a ray from
 * `aim` back along the boom met something, or null for none), and never nearer the aim than 0.
 */
export function heldPose<P extends Point>(eye: Point, aim: Point, dir: Point, f: number, wallAt: number | null | undefined, out: P): P {
  const room = wallAt == null ? BOOM_DIST_M : Math.max(0, Math.min(BOOM_DIST_M, wallAt - BOOM_WALL_GAP_M));
  const k = clamp01(f);
  out.x = lerp(eye.x, aim.x - dir.x * room, k);
  out.y = lerp(eye.y, aim.y - dir.y * room, k);
  out.z = lerp(eye.z, aim.z - dir.z * room, k);
  return out;
}

/**
 * Into `out`, the reveal's camera place `pose` ([x, y, z], transformCamPose's
 * position), moved back toward `eye` (the body's eye, which stands in open air) to at most `room` metres along the line
 * from the eye: the time of impact of a ball of BOOM_WALL_GAP_M swept from the eye to the pose (null when it meets
 * nothing). The reveal pulls 4.5 m back and 2.2 m up; in a tunnel, under an overhang or with a cliff behind, that place
 * is inside the rock, and the near plane drew the rock's inside for the whole reveal
 * (AUDIT:critic:camera-in-solid-class).
 */
export function revealPullIn<P extends Point>(eye: Point, pose: Triple, room: number | null | undefined, out: P): P {
  const dx = pose[0] - eye.x, dy = pose[1] - eye.y, dz = pose[2] - eye.z;
  const len = Math.hypot(dx, dy, dz);
  const k = room == null || len === 0 ? 1 : clamp01(Math.max(0, room) / len);
  out.x = eye.x + dx * k;
  out.y = eye.y + dy * k;
  out.z = eye.z + dz * k;
  return out;
}

/**
 * Into `out`, where the camera's ball sweep starts, `from` (the boom's aim or the eye)
 * lowered so the ball lies inside the body's capsule, whose top stands `top` metres (half-height plus radius) above its
 * centre `centreY`. The capsule stands clear of rock by the controller's offset, so a ball inside it starts clear too; a
 * ball started above the comet's short capsule (top 0.72 m) poked into a ceiling the comet fits under, and a sweep that
 * starts in rock reports a hit at once, so the boom collapsed into the body.
 */
export function sweepStart<P extends Point>(from: Point, centreY: number, top: number, out: P): P {
  out.x = from.x;
  out.y = Math.min(from.y, centreY + top - BOOM_WALL_GAP_M);
  out.z = from.z;
  return out;
}
