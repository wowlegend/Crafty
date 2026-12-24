// windupChevrons.ts — which windups the player cannot see, and where their chevrons sit (masterpiece Phase 1,
// close-quarters combat). Plan: docs/superpowers/plans/2026-10-27-crafty-combat-stance.md, Task 6.
//
// PURE. No THREE, no React, no store. The HUD layer (ui/WindupChevrons.jsx) calls it from the HUD ticker with the
// camera's projection; the tests pass a fake one.
//
// WHY THE PROJECTION AND NOT THE BEARING. A windup is "seen" when it is in the camera's view, and the view pitches:
// looking up while building, a mob horizontally dead ahead is above the frustum, invisible, and still about to hit.
// A bearing test (|angle| < half the FOV) would call it seen. So the on-screen test is the projected NDC point, and
// only the chevron's PLACEMENT uses the planar bearing (game/damageDirection.js, 0 = ahead/top, +-pi = behind), the
// same convention as the damage-direction glow.
import { hitDirection } from './damageDirection.ts';
import type { Mob } from '../ecs/entity.ts';
import type { Point } from '../types/place.ts';
import { windupRamp, WINDUP_MS } from './attackTelegraph.ts';
import { comesHere, isStaggered } from './perfectDodge.ts';
import { isHostile } from '../combat/targeting.ts';
import { ENGAGE_RADIUS_M } from './combatStance.ts';
import { MOB_TYPES } from './mobTypes.ts';

/** At most this many chevrons at once (the DOM pool's size). */
export const CHEVRON_MAX = 4;
/** A windup further than this (3D, m) gets no chevron: the stance's engage radius, so the two agree on "a fight". */
export const CHEVRON_RANGE_M = ENGAGE_RADIUS_M;
/** A projected point within this of the NDC edge counts as off screen: a mob at the very edge is not readable. */
export const ON_SCREEN_MARGIN = 0.06;
/** The edge frame the chevrons ride, inset from the safe area so it clears the HUD (px). */
export const TOP_INSET_PX = 120; // under the compass and the objective tracker
export const SIDE_INSET_PX = 96;
export const BOTTOM_INSET_DESKTOP_PX = 140; // over the hotbar
/** On touch the bottom inset clears the joystick and the action cluster, which scale with the screen's height. */
export function touchBottomInsetPx(h: number): number {
  return Math.round(0.11 * h) + 170;
}
/**
 * Every edge of the frame stays at least this far (px) from the screen centre, where the crosshair
 * sits. On touch the bottom inset exceeds half the height below about 436 px (every landscape iPhone), so without this
 * the frame's bottom edge rises above the centre and a windup behind the player draws its chevron ON the crosshair.
 * Where the insets do not fit, the frame gives way toward the HUD and the controls, never toward the centre.
 */
export const CENTRE_CLEAR_PX = 60;

const offScreen = (ndc: Point) => ndc.z > 1 || Math.abs(ndc.x) > 1 - ON_SCREEN_MARGIN || Math.abs(ndc.y) > 1 - ON_SCREEN_MARGIN;

// A mob's position is the base of its body (render/MobModel.jsx draws the body from there up), so the point judged on
// screen is the body's centre: a close mob with its feet under the frame edge and its torso in view is seen.
const _centre = { x: 0, y: 0, z: 0 };
function bodyCentre(m: Mob): Point {
  const size = m.bodySize || MOB_TYPES[m.type]?.bodySize;
  _centre.x = m.position.x;
  _centre.y = m.position.y + (size ? size[1] / 2 : 0);
  _centre.z = m.position.z;
  return _centre;
}

/** One chevron: whose windup, when it lands, where on the screen's edge, and how near it is, 0 to 1. */
export interface Chevron { id: number | null; until: number; angle: number | null; ramp: number }

/**
 * The windups the player cannot see, soonest strike first, at most CHEVRON_MAX; returns how many slots of `out` it filled.
 *   mobs       the ECS mobs (mobsQuery.entities)
 *   player     the eye the projection is taken from (the camera position)
 *   yaw        the camera's yaw (rotation.y, YXZ)
 *   project    world position -> NDC (z > 1 behind the eye or past the far plane)
 *   worldNowMs the WORLD clock (windupUntil and staggerUntil are stamped on it)
 *   out        CHEVRON_MAX preallocated slots; filled in place, never reallocated
 */
export function offscreenWindups(mobs: Iterable<Mob>, player: Point, yaw: number, project: (at: Point) => Point, worldNowMs: number, out: Chevron[]): number {
  let count = 0;
  const r2 = CHEVRON_RANGE_M * CHEVRON_RANGE_M;
  for (const m of mobs) {
    if (!isHostile(m) || !m.windupUntil || !(m.windupUntil > worldNowMs) || isStaggered(m, worldNowMs) || !comesHere(m)) continue;
    const p = m.position;
    const dx = p.x - player.x, dy = p.y - player.y, dz = p.z - player.z;
    if (dx * dx + dy * dy + dz * dz > r2) continue;
    if (!offScreen(project(bodyCentre(m)))) continue;
    const until = m.windupUntil;
    // Insert into the sorted top-CHEVRON_MAX by soonest strike. The slots are rotated, never replaced, so `out`
    // keeps the four objects it was handed.
    let i;
    if (count < CHEVRON_MAX) i = count++;
    else if (until < out[CHEVRON_MAX - 1].until) i = CHEVRON_MAX - 1;
    else continue;
    const slot = out[i];
    while (i > 0 && out[i - 1].until > until) {
      out[i] = out[i - 1];
      i--;
    }
    out[i] = slot;
    slot.id = m.id;
    slot.until = until;
    slot.angle = hitDirection(player, p, yaw);
    slot.ramp = windupRamp(worldNowMs, until, m.windupMs || WINDUP_MS);
  }
  return count;
}

/**
 * Where a chevron for screen angle `angle` sits: the ray from the container's centre meets the inset rectangle
 * [SIDE, w - SIDE] x [TOP, h - bottomInsetPx], each edge held at least CENTRE_CLEAR_PX from the centre. `rotDeg`
 * points the chevron outward, toward the mob. The answer, in px inside the safe-area container, is written into `out`.
 */
export function chevronPlacement(angle: number, w: number, h: number, bottomInsetPx: number, out = { left: 0, top: 0, rotDeg: 0 }) {
  const cx = w / 2, cy = h / 2;
  const L = Math.min(SIDE_INSET_PX, cx - CENTRE_CLEAR_PX), R = Math.max(w - SIDE_INSET_PX, cx + CENTRE_CLEAR_PX);
  const T = Math.min(TOP_INSET_PX, cy - CENTRE_CLEAR_PX), B = Math.max(h - bottomInsetPx, cy + CENTRE_CLEAR_PX);
  const dx = Math.sin(angle), dy = -Math.cos(angle); // screen y grows downward; angle 0 is up
  const tx = dx > 0 ? (R - cx) / dx : dx < 0 ? (L - cx) / dx : Infinity;
  const ty = dy > 0 ? (B - cy) / dy : dy < 0 ? (T - cy) / dy : Infinity;
  const t = Math.max(0, Math.min(tx, ty));
  out.left = cx + t * dx;
  out.top = cy + t * dy;
  out.rotDeg = (angle * 180) / Math.PI;
  return out;
}
