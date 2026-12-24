// windupChevrons.ts: which windups the player cannot see, and where at the screen's edge their marks go (ui/WindupChevrons.tsx). A windup is seen when its
// mob is on the screen, not when it is ahead: one that is ahead of a player who looks up is below the picture. Where the mark goes is by its bearing.
import { hitDirection } from './damageDirection.ts';
import type { Mob } from '../ecs/entity.ts';
import type { Point } from '../types/place.ts';
import { windupRamp, WINDUP_MS } from './attackTelegraph.ts';
import { isStaggered } from './perfectDodge.ts';
import { isHostile } from '../combat/targeting.ts';
import { ENGAGE_RADIUS_M } from './combatStance.ts';
import { MOB_TYPES } from './mobTypes.ts';

/** At most this many at once. */
export const CHEVRON_MAX = 4;
/** A windup further off than this gets none, metres. */
export const CHEVRON_RANGE_M = ENGAGE_RADIUS_M;
/** This near the edge of the picture counts as off it. */
export const ON_SCREEN_MARGIN = 0.06;
/** How far from the edges the marks keep, px: under the compass and over the bar. */
export const TOP_INSET_PX = 120;
export const SIDE_INSET_PX = 96;
export const BOTTOM_INSET_DESKTOP_PX = 140;
/** On touch, over the stick and the buttons, which grow with the screen's height. */
export function touchBottomInsetPx(h: number): number {
  return Math.round(0.11 * h) + 170;
}
/** Every edge keeps this far from the crosshair, px. On a phone held sideways the bottom inset is more than half the height, and a windup behind the player
 *  would have its mark on the crosshair. */
export const CENTRE_CLEAR_PX = 60;

const offScreen = (ndc: Point) => ndc.z > 1 || Math.abs(ndc.x) > 1 - ON_SCREEN_MARGIN || Math.abs(ndc.y) > 1 - ON_SCREEN_MARGIN;

// A mob's position is the foot of its body, so its middle is asked for: one whose torso is in the picture is seen.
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

/** The windups the player cannot see, the soonest first, into `out`'s CHEVRON_MAX slots; how many it filled. `project` gives a place in the picture, -1 to 1
 *  each way, with z over 1 behind the eye. */
export function offscreenWindups(mobs: Iterable<Mob>, player: Point, yaw: number, project: (at: Point) => Point, worldNowMs: number, out: Chevron[]): number {
  let count = 0;
  const r2 = CHEVRON_RANGE_M * CHEVRON_RANGE_M;
  for (const m of mobs) {
    if (!isHostile(m) || !m.windupUntil || !(m.windupUntil > worldNowMs) || isStaggered(m, worldNowMs)) continue;
    const p = m.position;
    const dx = p.x - player.x, dy = p.y - player.y, dz = p.z - player.z;
    if (dx * dx + dy * dy + dz * dz > r2) continue;
    if (!offScreen(project(bodyCentre(m)))) continue;
    const until = m.windupUntil;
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

/** Where the mark for `angle` goes: where a line that way from the middle meets the frame, in px, turned to point outward. */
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
